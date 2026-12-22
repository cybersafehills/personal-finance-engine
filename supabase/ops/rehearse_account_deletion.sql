-- Rehearse deleting ONE throwaway account. It ALWAYS rolls back: this file can never delete an account.
--
-- This is an operations script, not a migration. No workflow, cron or CI deploy job calls it. The migration
-- tests run it against their own disposable database. The checklist that goes with it, including the one real
-- deletion made through the app, is docs/policy-compliance/account-deletion-rehearsal.md.
--
--   psql "<database>" -v throwaway_email='me+throwaway1@example.com' -f supabase/ops/rehearse_account_deletion.sql
--
-- What it does, inside one transaction that ends in ROLLBACK:
--   1. refuses unless exactly one account has that email, the part before the @ contains "throwaway", nobody
--      else is in any of its Spaces, and it is not a staff account;
--   2. shows what the account owns;
--   3. runs the same function the daily deletion job runs (erase_account);
--   4. searches every table in the public and auth schemas for the account id, its Space ids and its email,
--      whatever the column is called, and lists anything left;
--   5. checks that no other account and no other Space went with it.
-- The last line is REHEARSAL PASSED or an error. Stored files are not touched: they are only queued, and
-- the queue is rolled back too.

\set ON_ERROR_STOP on
\if :{?throwaway_email}
\else
  \echo 'throwaway_email is required'
  \quit
\endif

begin;
-- A stuck lock must not hold up customers.
set local lock_timeout = '5s';
set local statement_timeout = '5min';
select set_config('rehearsal.email', lower(btrim(:'throwaway_email')), true) \g /dev/null

create temp table rehearsal_ids (id uuid primary key, what text not null) on commit drop;
create temp table rehearsal_before on commit drop as
  select (select count(*) from auth.users) as users, (select count(*) from public.workspaces) as spaces;

do $$
declare v_email text := current_setting('rehearsal.email'); v_user uuid; n integer;
begin
  if split_part(v_email, '@', 1) not like '%throwaway%' then
    raise exception 'REFUSED: the part before the @ must contain "throwaway"';
  end if;
  select count(*) into n from auth.users where lower(email) = v_email;
  if n <> 1 then raise exception 'REFUSED: % accounts have that email, expected exactly 1', n; end if;
  select id into v_user from auth.users where lower(email) = v_email;
  if exists (select 1 from public.console_staff where user_id = v_user) then
    raise exception 'REFUSED: this is a staff account';
  end if;
  if exists (select 1 from public.workspace_memberships mine join public.workspace_memberships other
               on other.workspace_id = mine.workspace_id and other.user_id <> mine.user_id
              where mine.user_id = v_user and mine.status = 'active' and other.status = 'active') then
    raise exception 'REFUSED: another person is in one of this account''s Spaces';
  end if;
  insert into rehearsal_ids values (v_user, 'account');
  insert into rehearsal_ids select distinct workspace_id, 'space' from public.workspace_memberships where user_id = v_user
    on conflict do nothing;
end $$;

-- Every column that can hold an id or an email, in every ordinary table.
create function pg_temp.rehearsal_find() returns table (place text, hits bigint) language plpgsql as $$
declare c record; ids uuid[]; needles text[]; n bigint;
begin
  select array_agg(id) into ids from rehearsal_ids;
  select array_agg('%' || replace(replace(replace(t, '\', '\\'), '_', '\_'), '%', '\%') || '%') into needles
    from (select id::text t from rehearsal_ids union select current_setting('rehearsal.email')) x;
  for c in
    select ns.nspname, cl.relname, a.attname, a.atttypid
      from pg_attribute a join pg_class cl on cl.oid = a.attrelid join pg_namespace ns on ns.oid = cl.relnamespace
     where ns.nspname in ('public', 'auth') and cl.relkind in ('r', 'p') and not cl.relispartition
       and a.attnum > 0 and not a.attisdropped
       and a.atttypid in ('uuid'::regtype, 'uuid[]'::regtype, 'text'::regtype, 'varchar'::regtype, 'text[]'::regtype, 'json'::regtype, 'jsonb'::regtype)
     order by 1, 2, a.attnum
  loop
    execute case c.atttypid
      when 'uuid'::regtype then format('select count(*) from %I.%I where %I = any ($1)', c.nspname, c.relname, c.attname)
      when 'uuid[]'::regtype then format('select count(*) from %I.%I where %I && $1', c.nspname, c.relname, c.attname)
      else format('select count(*) from %I.%I where %I::text ilike any ($2)', c.nspname, c.relname, c.attname) end
      into n using ids, needles;
    if n > 0 then place := c.nspname || '.' || c.relname || '.' || c.attname; hits := n; return next; end if;
  end loop;
end $$;

\echo '--- What the account owns now (rows naming the account, its Spaces or its email)'
select * from pg_temp.rehearsal_find() order by place collate "C";

\echo '--- Running the deletion (it will be rolled back)'
select public.erase_account((select id from rehearsal_ids where what = 'account')) \g /dev/null

-- Kept on purpose: the deletion log; files waiting to be removed; what staff did (append-only); and the
-- sign-in service's own log, which Supabase writes and clears.
\set kept '{public.account_deletion_log.deleted_user_id,public.storage_purge_queue.object_path,public.console_audit_events.target_id,public.console_audit_events.metadata,public.console_approval_requests.target_user_id,public.console_approval_requests.target_email,auth.audit_log_entries.payload,auth.flow_state.user_id}'
select set_config('rehearsal.kept', :'kept', true) \g /dev/null
create temp table rehearsal_left on commit drop as select * from pg_temp.rehearsal_find();
\echo '--- Kept on purpose'
select * from rehearsal_left where place = any (:'kept'::text[]) order by place collate "C";
\echo '--- Left behind (must be empty)'
select * from rehearsal_left where place <> all (:'kept'::text[]) order by place collate "C";

do $$
declare left_behind text; users_gone bigint; spaces_gone bigint; own_spaces bigint;
begin
  select string_agg(place || ' (' || hits || ')', ', ' order by place collate "C") into left_behind from rehearsal_left
    where place <> all (current_setting('rehearsal.kept')::text[]);
  if left_behind is not null then raise exception 'REHEARSAL FAILED: left behind: %', left_behind; end if;
  select b.users - (select count(*) from auth.users), b.spaces - (select count(*) from public.workspaces) into users_gone, spaces_gone from rehearsal_before b;
  select count(*) into own_spaces from rehearsal_ids where what = 'space';
  if users_gone <> 1 or spaces_gone <> own_spaces then
    raise exception 'REHEARSAL FAILED: % accounts and % Spaces went, expected 1 and %', users_gone, spaces_gone, own_spaces;
  end if;
end $$;

rollback;
\echo 'REHEARSAL PASSED. Nothing was deleted: everything above was rolled back.'

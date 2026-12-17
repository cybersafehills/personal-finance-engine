-- A "Transactions only" household share exposes no balance.
--
-- source_space_links has two modes, share_transactions ("the household sees
-- not the account's balance") and share_account, but nothing on the read side
-- told them apart: every balance read path went through
-- can_view_source_in_space(), which accepts both, or through plain membership.
--
-- Most of those paths are rules over whole rows and only need the stricter
-- test. The exception is transactions.balance_after_rwf: a column on a row the
-- co-member must keep seeing, which row level security cannot hide. So for
-- HOUSEHOLD rows the figure is stored in transaction_balances, which has its
-- own rule, and the column stays NULL. This replaces, for household rows only,
-- the earlier decision (20261224000000) that provider balances live solely on
-- the transaction row. Personal and organization rows are unchanged.
--
-- The column and its grants stay, so no existing query starts failing. Code
-- that reads the raw column on a household row (including SECURITY DEFINER
-- functions that return the row, and service-role jobs) now gets NULL, even
-- where the person is entitled to the figure. The offline feed, the snapshot
-- feed and both balance views add it back under the caller's own rules.
--
-- Writers do not change. transactions is in the supabase_realtime publication,
-- so the figure must never be written to a household row, even briefly: one
-- trigger takes it off BEFORE the row is written, a second stores it AFTER
-- (the side row needs the transaction to exist, and a BEFORE trigger also
-- runs for inserts that ON CONFLICT then skips).
--
-- Not covered here: stored statement snapshots keep whatever they already
-- hold, and their read rule is still plain membership.
--
-- Rollback: restore transactions.balance_after_rwf from transaction_balances,
-- drop both triggers, then restore the previous definitions of the views,
-- functions and policies below.

-- ---------------------------------------------------------------------------
-- May the caller see this source's BALANCE in this Space? The stricter twin of
-- can_view_source_in_space().
-- ---------------------------------------------------------------------------
create function public.can_view_source_balance_in_space(
  p_source_id uuid,
  p_workspace_id uuid
)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select
    public.is_workspace_member(p_workspace_id)
    and (
      coalesce((select kind from public.workspaces where id = p_workspace_id), '') <> 'household'
      or public.owns_financial_source(p_source_id)
      or exists (
        select 1 from public.source_space_links l
        where l.financial_source_id = p_source_id
          and l.workspace_id = p_workspace_id
          and l.status = 'active'
          and l.visibility_mode = 'share_account'
      )
    );
$$;

comment on function public.can_view_source_balance_in_space is
  'Authorization primitive: may the current auth.uid() see the BALANCE of financial source p_source_id within workspace p_workspace_id. Like can_view_source_in_space(), but a household co-member needs an active share_account link; share_transactions is not enough. SECURITY DEFINER + STABLE.';

revoke all on function public.can_view_source_balance_in_space(uuid, uuid) from public, anon;
grant execute on function public.can_view_source_balance_in_space(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Provider-reported balances of household transactions.
-- workspace_id and financial_source_id are copied here by the trigger and are
-- what the read rule tests, so editing the transaction cannot change who may
-- read its balance.
-- ---------------------------------------------------------------------------
create table public.transaction_balances (
  transaction_id uuid primary key references public.transactions (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  financial_source_id uuid references public.financial_sources (id) on delete set null,
  balance_after_rwf bigint not null check (balance_after_rwf >= 0)
);

create index idx_transaction_balances_workspace on public.transaction_balances (workspace_id);
create index idx_transaction_balances_source on public.transaction_balances (financial_source_id);

comment on table public.transaction_balances is
  'Provider-reported balance of a HOUSEHOLD transaction, kept off the row so a transactions-only co-member cannot read it. For these rows transactions.balance_after_rwf is NULL; for every other row the column is the source of truth and there is no row here. Written only by the store_household_transaction_balance trigger.';

alter table public.transaction_balances enable row level security;

create policy transaction_balances_select_visible on public.transaction_balances
  for select to authenticated
  using (public.can_view_source_balance_in_space(financial_source_id, workspace_id));

revoke all on public.transaction_balances from public, anon, authenticated;
grant select on public.transaction_balances to authenticated;
grant select, insert, update, delete on public.transaction_balances to service_role;

-- BEFORE: take the figure off a household row (or put it back on a row that is
-- leaving one). It is handed to the AFTER trigger in a transaction-local
-- setting named after the row, so multi-row writes do not collide. Sorts after
-- guard_transaction_evidence, which must see the caller's own values.
create function public.hold_household_transaction_balance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_held public.transaction_balances%rowtype;
begin
  if tg_op = 'UPDATE' and new.workspace_id is distinct from old.workspace_id then
    select * into v_held from public.transaction_balances where transaction_id = new.id;
    if v_held.transaction_id is not null then
      -- Moving a row changes who may read its balance, so a signed-in caller
      -- must already be allowed to read it. No auth.uid() = trusted server code.
      if auth.uid() is not null
         and not public.can_view_source_balance_in_space(v_held.financial_source_id, v_held.workspace_id) then
        raise exception 'balance_not_visible: only someone who can see this transaction''s balance can move it'
          using errcode = 'insufficient_privilege';
      end if;
      new.balance_after_rwf := coalesce(new.balance_after_rwf, v_held.balance_after_rwf);
    end if;
  end if;

  if new.balance_after_rwf is not null
     and exists (select 1 from public.workspaces where id = new.workspace_id and kind = 'household') then
    perform set_config('pfe.held_balance_' || replace(new.id::text, '-', ''),
                       new.balance_after_rwf::text, true);
    new.balance_after_rwf := null;
  end if;
  return new;
end;
$$;
revoke all on function public.hold_household_transaction_balance() from public, anon, authenticated;

create trigger hold_household_transaction_balance
  before insert or update of balance_after_rwf, workspace_id on public.transactions
  for each row execute function public.hold_household_transaction_balance();

create function public.store_household_transaction_balance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_setting text := 'pfe.held_balance_' || replace(new.id::text, '-', '');
  v_balance bigint;
  v_moved boolean := tg_op = 'UPDATE' and new.workspace_id is distinct from old.workspace_id;
begin
  if not exists (select 1 from public.workspaces where id = new.workspace_id and kind = 'household') then
    if v_moved then
      delete from public.transaction_balances where transaction_id = new.id;
    end if;
    return null;
  end if;

  v_balance := nullif(current_setting(v_setting, true), '')::bigint;
  if v_balance is not null then
    perform set_config(v_setting, '', true);
    insert into public.transaction_balances
      (transaction_id, workspace_id, financial_source_id, balance_after_rwf)
    values (new.id, new.workspace_id, new.financial_source_id, v_balance)
    on conflict (transaction_id) do update
      set workspace_id = excluded.workspace_id,
          balance_after_rwf = excluded.balance_after_rwf;
  elsif v_moved then
    update public.transaction_balances set workspace_id = new.workspace_id
    where transaction_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function public.store_household_transaction_balance() from public, anon, authenticated;

create trigger store_household_transaction_balance
  after insert or update of balance_after_rwf, workspace_id on public.transactions
  for each row execute function public.store_household_transaction_balance();

-- Move what is already stored on household rows. Writing the column to itself
-- fires the triggers, so there is one code path. updated_at advances, which
-- makes offline devices fetch these rows again.
-- backfill:start
update public.transactions t
   set balance_after_rwf = t.balance_after_rwf
  from public.workspaces w
 where w.id = t.workspace_id
   and w.kind = 'household'
   and t.balance_after_rwf is not null;
-- backfill:end

-- ---------------------------------------------------------------------------
-- Close the ways a client could make itself entitled. authenticated holds
-- table-wide UPDATE on transactions and accounts, and RLS only checks that the
-- caller may see the NEW source, which their own source always passes.
-- Re-issued from 20270130000000 with balance_after_rwf and
-- financial_source_id added.
-- ---------------------------------------------------------------------------
create or replace function public.guard_transaction_evidence()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and (
       new.momo_message_id is distinct from old.momo_message_id
    or new.external_transaction_id is distinct from old.external_transaction_id
    or new.workspace_id is distinct from old.workspace_id
    or new.financial_source_id is distinct from old.financial_source_id
    or new.source is distinct from old.source
    or new.direction is distinct from old.direction
    or new.status is distinct from old.status
    or new.currency is distinct from old.currency
    or new.amount_rwf is distinct from old.amount_rwf
    or new.balance_after_rwf is distinct from old.balance_after_rwf
    or new.counterparty_reference is distinct from old.counterparty_reference
    or new.occurred_at is distinct from old.occurred_at
  ) then
    raise exception 'permission denied: captured transaction evidence is read-only'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create function public.guard_account_source()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and (
       new.financial_source_id is distinct from old.financial_source_id
    or new.workspace_id is distinct from old.workspace_id
  ) then
    raise exception 'permission denied: a wallet''s source and Space are read-only'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_account_source() from public, anon, authenticated;

create trigger guard_account_source
  before update on public.accounts
  for each row execute function public.guard_account_source();

-- ---------------------------------------------------------------------------
-- Typed-in balances (re-issued from 20270104000000).
-- ---------------------------------------------------------------------------
drop policy balance_observations_select_visible on public.balance_observations;
create policy balance_observations_select_visible on public.balance_observations
  for select to authenticated
  using (
    public.is_workspace_member(workspace_id)
    and exists (
      select 1
      from public.accounts a
      where a.id = balance_observations.account_id
        and a.workspace_id = balance_observations.workspace_id
        and public.can_view_source_balance_in_space(a.financial_source_id, a.workspace_id)
    )
  );

create or replace function public.record_manual_balance_observation(
  p_account_id uuid,
  p_amount_minor bigint,
  p_as_of timestamptz,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ws uuid;
  v_currency char(3);
  v_source uuid;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select workspace_id, currency, financial_source_id
    into v_ws, v_currency, v_source
  from public.accounts where id = p_account_id;

  -- Same error for "no such account", "not yours" and "cannot see this
  -- balance": no existence oracle.
  if v_ws is null
     or not public.is_workspace_member(v_ws, 'member')
     or not public.can_view_source_balance_in_space(v_source, v_ws) then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;

  if p_amount_minor is null or p_as_of is null then
    raise exception 'invalid_observation' using errcode = '22023';
  end if;
  if p_as_of > now() + interval '5 minutes' then
    raise exception 'as_of_in_future' using errcode = '22023';
  end if;

  insert into public.balance_observations
    (workspace_id, account_id, amount_minor, currency, as_of, note, created_by)
  values
    (v_ws, p_account_id, p_amount_minor, v_currency, p_as_of,
     nullif(trim(p_note), ''), auth.uid())
  returning id into v_id;

  -- Household admins read the audit log whether or not they may see this
  -- balance, so a household entry carries no amount.
  perform public.record_space_audit_event(
    v_ws, 'balance.manual_observation', 'account', p_account_id,
    null,
    jsonb_build_object('observation_id', v_id, 'currency', v_currency, 'as_of', p_as_of)
      || case when exists (select 1 from public.workspaces where id = v_ws and kind = 'household')
              then '{}'::jsonb
              else jsonb_build_object('amount_minor', p_amount_minor) end
  );
  return v_id;
end;
$$;

comment on function public.record_manual_balance_observation is
  'Member+ records a user-stated balance for a wallet whose balance they may see (household: owner or share_account). Append-only, audited (space_audit_events). Never overwrites provider-reported balances.';

-- Amounts already in household audit entries come out too; the observations
-- themselves keep them.
-- audit-backfill:start
update public.space_audit_events e
   set new_value = e.new_value - 'amount_minor'
  from public.workspaces w
 where w.id = e.workspace_id
   and w.kind = 'household'
   and e.event_type = 'balance.manual_observation'
   and e.new_value ? 'amount_minor';
-- audit-backfill:end

-- ---------------------------------------------------------------------------
-- Reconciliation checkpoints carry expected and reported balances. Their
-- previous rule was workspace membership over a visible account.
-- ---------------------------------------------------------------------------
drop policy balance_reconciliations_select_member on public.balance_reconciliations;
create policy balance_reconciliations_select_member
  on public.balance_reconciliations
  for select to authenticated
  using (
    exists (
      select 1
      from public.accounts a
      where a.id = balance_reconciliations.account_id
        and public.can_view_source_balance_in_space(a.financial_source_id, a.workspace_id)
    )
  );

comment on policy balance_reconciliations_select_member
  on public.balance_reconciliations is
  'A person who may see an account''s balance may read its reconciliation checkpoints. INSERT/UPDATE/DELETE remain service-role only (the reconcile-balances edge function is the only writer).';

-- ---------------------------------------------------------------------------
-- Feeds and views: add the household figure back, under the caller's rules.
-- All are security invoker, so transaction_balances' policy applies.
-- ---------------------------------------------------------------------------

-- financial_activity_v was created from "t.*". Rebuild it from its own column
-- list so names and order stay exactly as they are.
do $do$
declare
  v_columns text;
begin
  select string_agg(
           case when a.attname = 'balance_after_rwf'
             then 'coalesce(t.balance_after_rwf, held.balance_after_rwf) as balance_after_rwf'
             else format('t.%I', a.attname)
           end, ', ' order by a.attnum)
    into v_columns
  from pg_attribute a
  where a.attrelid = 'public.financial_activity_v'::regclass
    and a.attnum > 0 and not a.attisdropped and a.attname <> 'is_own_transfer';

  execute format($view$
    create or replace view public.financial_activity_v with (security_invoker = true) as
    select %s, (
      exists(select 1 from public.transfer_links l where l.workspace_id = t.workspace_id
        and l.status = 'linked' and (l.out_transaction_id = t.id or l.in_transaction_id = t.id))
      or exists(with recursive ancestry as (
        select c.id, c.kind, c.merged_into_id, array[c.id] as path
          from public.counterparties c where c.id = t.counterparty_id
        union all
        select c.id, c.kind, c.merged_into_id, a.path || c.id
          from public.counterparties c join ancestry a on c.id = a.merged_into_id
          where not c.id = any(a.path)
      ) select 1 from ancestry where kind = 'self' and merged_into_id is null)
    ) as is_own_transfer
    from public.transactions t
    left join public.transaction_balances held on held.transaction_id = t.id
  $view$, v_columns);
end
$do$;

-- Re-issued from 20270102000000; only the balance_after_rwf expression is new.
create or replace function public.sync_transactions_changes(
  p_after_updated_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 200
)
returns table (
  id uuid,
  account_id uuid,
  workspace_id uuid,
  source text,
  transaction_type text,
  direction text,
  status text,
  currency text,
  amount_rwf bigint,
  fee_rwf bigint,
  principal_effect_rwf bigint,
  fee_effect_rwf bigint,
  settlement_state text,
  balance_after_rwf bigint,
  counterparty_name text,
  counterparty_reference text,
  occurred_at timestamptz,
  category text,
  subcategory text,
  category_decision_status text,
  suggested_category text,
  dedupe_state text,
  notes text,
  updated_at timestamptz
)
language sql
stable
security invoker
set search_path = public
as $$
  select t.id, t.account_id, t.workspace_id, t.source, t.transaction_type,
         t.direction, t.status, t.currency::text, t.amount_rwf, t.fee_rwf,
         t.principal_effect_rwf, t.fee_effect_rwf, t.settlement_state,
         coalesce(t.balance_after_rwf, held.balance_after_rwf),
         t.counterparty_name, t.counterparty_reference,
         t.occurred_at, t.category, t.subcategory, t.category_decision_status,
         t.suggested_category, t.dedupe_state, t.notes, t.updated_at
  from public.transactions t
  left join public.transaction_balances held on held.transaction_id = t.id
  where p_after_updated_at is null
     or (t.updated_at, t.id) > (p_after_updated_at, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid))
  order by t.updated_at asc, t.id asc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

-- sync_financial_snapshot_page reads financial_activity_v and needs no change.

-- Re-issued from 20261224000000; only the provider CTE changes.
-- Keeps the settled, RWF, not-future rules of 20270202100000, which this
-- view replaces: it must apply after that migration, never before it.
create or replace view public.account_balance_baselines_v
with (security_invoker = true) as
with provider as (
  select distinct on (t.account_id)
    t.account_id, t.workspace_id,
    coalesce(t.balance_after_rwf, held.balance_after_rwf) as amount_minor,
    t.occurred_at as as_of, t.created_at as tiebreak
  from public.transactions t
  left join public.transaction_balances held on held.transaction_id = t.id
  where coalesce(t.balance_after_rwf, held.balance_after_rwf) is not null
    and t.settlement_state = 'settled'
    and t.occurred_at <= now()
    and t.currency = 'RWF'
    and t.dedupe_state <> 'merged'
    and not (t.direction = 'in' and t.principal_effect_rwf is not null
             and coalesce(t.balance_after_rwf, held.balance_after_rwf) < t.principal_effect_rwf)
  order by t.account_id, t.occurred_at desc, t.created_at desc
),
manual as (
  select distinct on (o.account_id)
    o.account_id, o.workspace_id, o.amount_minor,
    o.as_of, o.created_at as tiebreak
  from public.balance_observations o
  order by o.account_id, o.as_of desc, o.created_at desc
),
baseline as (
  select distinct on (account_id)
    account_id, workspace_id, amount_minor, as_of, tiebreak, source
  from (
    select p.*, 'provider_reported'::text as source, 0 as pref from provider p
    union all
    select m.*, 'manual'::text as source, 1 as pref from manual m
  ) u
  -- newer as_of wins; on an exact tie the user's statement wins.
  order by account_id, as_of desc, pref desc
)
select
  a.id as account_id,
  a.workspace_id,
  a.currency,
  b.amount_minor as baseline_amount_minor,
  b.as_of as baseline_as_of,
  b.source as baseline_source,
  coalesce(s.txns_since_count, 0) as txns_since_count,
  coalesce(s.net_effect_since_minor, 0) as net_effect_since_minor,
  coalesce(s.unresolved_since_count, 0) as unresolved_since_count,
  coalesce(s.mismatch_since_count, 0) as mismatch_since_count,
  l.latest_txn_at
from public.accounts a
left join baseline b on b.account_id = a.id
left join lateral (
  select
    count(*) filter (where t.settlement_state = 'settled'
                     and t.affects_balance is true and t.occurred_at <= now()
                     and t.principal_effect_rwf is not null
                     and t.fee_effect_rwf is not null)            as txns_since_count,
    coalesce(sum(t.principal_effect_rwf + t.fee_effect_rwf) filter (
      where t.settlement_state = 'settled' and t.affects_balance is true and t.occurred_at <= now()
        and t.principal_effect_rwf is not null
        and t.fee_effect_rwf is not null), 0)                     as net_effect_since_minor,
    -- cannot be folded into an estimate: still pending/unknown, or missing
    -- accounting effects.
    count(*) filter (where t.occurred_at > now() or t.settlement_state in ('pending', 'unknown')
                     or (t.settlement_state = 'settled'
                         and t.affects_balance is true
                         and (t.principal_effect_rwf is null
                              or t.fee_effect_rwf is null)))      as unresolved_since_count,
    count(*) filter (where r.status = 'mismatch')                 as mismatch_since_count
  from public.transactions t
  left join public.balance_reconciliations r on r.transaction_id = t.id
  where t.account_id = a.id
    and t.dedupe_state <> 'merged'
    and b.as_of is not null
    and (t.occurred_at, t.created_at) > (b.as_of, b.tiebreak)
) s on true
left join lateral (
  select max(t.occurred_at) as latest_txn_at
  from public.transactions t
  where t.account_id = a.id and t.dedupe_state <> 'merged'
) l on true
where a.archived_at is null;

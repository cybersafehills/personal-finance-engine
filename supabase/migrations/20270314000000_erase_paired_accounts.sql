-- Account erasure failed for anyone who had paired a phone, so a scheduled
-- deletion never happened (the job reported failed = 1 every day).
--
--   1. ingestion_connections and device_credentials / connector_installations
--      point at each other with ON DELETE RESTRICT. The old order could not
--      delete either side.
--   2. A payment moved into a shared Space still references the user's account,
--      message and source, which blocked deleting those.
--   3. The erasure refused a co-owner although request_account_deletion accepts
--      one, so that request could never complete.
--
-- Re-issued from 20270131000000. The rest of the function is unchanged, and so
-- are its grants (service role only).

create or replace function public.execute_account_deletion(p_user_id uuid)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_req public.account_deletion_requests%rowtype;
  v_solo_ws uuid[];
  v_ws uuid;
  v_removed int := 0;
  v_sources uuid[];
  v_accounts uuid[];
  v_installations uuid[];
  v_connections uuid[];
  v_credentials uuid[];
  v_txns uuid[];
  v_messages uuid[];
  v_col record;
begin
  if p_user_id is null then
    raise exception 'p_user_id required' using errcode = '22004';
  end if;

  select * into v_req
  from public.account_deletion_requests
  where user_id = p_user_id;

  -- Re-check the same guards the request enforced - state may have
  -- changed during the grace window.
  if exists (
    select 1 from public.workspaces w
    where w.kind <> 'personal'
      and exists (
        select 1 from public.workspace_memberships m
        where m.workspace_id = w.id and m.user_id = p_user_id
          and m.role = 'owner' and m.status = 'active'
      )
      and (select count(*) from public.workspace_memberships m2
           where m2.workspace_id = w.id and m2.status = 'active') > 1
      -- Same rule as request_account_deletion: another owner can carry on.
      and (select count(*) from public.workspace_memberships m3
           where m3.workspace_id = w.id and m3.role = 'owner' and m3.status = 'active') = 1
  ) then
    raise exception 'account % still solely owns a populated shared Space', p_user_id
      using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.source_space_links l
    join public.financial_sources s on s.id = l.financial_source_id
    where s.owner_user_id = p_user_id
      and l.status in ('active', 'paused')
      and exists (
        select 1 from public.workspace_memberships m
        where m.workspace_id = l.workspace_id and m.status = 'active'
          and m.user_id <> p_user_id
      )
  ) then
    raise exception 'account % still shares a source into a populated Space', p_user_id
      using errcode = 'P0004';
  end if;

  -- Workspaces whose only active member is this user (their Personal
  -- Space always; any solo household / organization too).
  select coalesce(array_agg(w.id), '{}')
    into v_solo_ws
  from public.workspaces w
  where not exists (
    select 1 from public.workspace_memberships m
    where m.workspace_id = w.id
      and m.status = 'active'
      and m.user_id <> p_user_id
  )
  and exists (
    select 1 from public.workspace_memberships m
    where m.workspace_id = w.id and m.user_id = p_user_id
  );

  -- Everything that has to go, wherever it lives. A payment the user moved
  -- into a shared Space still belongs to their own account, and nobody else
  -- can see it once sharing has stopped (required before a deletion).
  select coalesce(array_agg(id), '{}') into v_sources
    from public.financial_sources where owner_user_id = p_user_id;
  select coalesce(array_agg(id), '{}') into v_accounts
    from public.accounts where workspace_id = any (v_solo_ws);
  select coalesce(array_agg(id), '{}') into v_installations
    from public.connector_installations
   where home_workspace_id = any (v_solo_ws) or owner_user_id = p_user_id;
  select coalesce(array_agg(id), '{}') into v_connections
    from public.ingestion_connections
   where workspace_id = any (v_solo_ws) or account_id = any (v_accounts)
      or connector_installation_id = any (v_installations);
  select coalesce(array_agg(id), '{}') into v_credentials
    from public.device_credentials
   where connector_installation_id = any (v_installations)
      or account_id = any (v_accounts)
      or legacy_ingestion_connection_id = any (v_connections);
  select coalesce(array_agg(id), '{}'),
         coalesce(array_agg(momo_message_id) filter (where momo_message_id is not null), '{}')
    into v_txns, v_messages
    from public.transactions
   where workspace_id = any (v_solo_ws) or account_id = any (v_accounts)
      or financial_source_id = any (v_sources)
      or ingestion_connection_id = any (v_connections);

  -- Order matters: RESTRICT edges are checked immediately, so the chain is
  -- dismantled bottom-up before the Spaces, whose delete cascades the rest.
  delete from public.raw_financial_events
   where ingestion_connection_id = any (v_connections)
      or connector_installation_id = any (v_installations)
      or device_credential_id = any (v_credentials)
      or financial_source_id = any (v_sources)
      or canonical_transaction_id = any (v_txns);

  delete from public.transaction_category_history
   where workspace_id = any (v_solo_ws) or transaction_id = any (v_txns);
  delete from public.transfer_links
   where workspace_id = any (v_solo_ws)
      or out_transaction_id = any (v_txns) or in_transaction_id = any (v_txns);
  update public.goal_contributions set transaction_id = null
   where transaction_id = any (v_txns);
  -- Someone else's record that was merged into one of these stands alone again.
  update public.transactions set dedupe_state = 'unique', merged_into_transaction_id = null
   where merged_into_transaction_id = any (v_txns) and id <> all (v_txns);
  -- Before the transactions: a verified intent may not lose its link
  -- (payment_intents_verified_needs_link).
  delete from public.payment_intents
   where workspace_id = any (v_solo_ws) or linked_transaction_id = any (v_txns);

  delete from public.transactions where id = any (v_txns);
  delete from public.momo_messages m
   where (m.ingestion_connection_id = any (v_connections) or m.id = any (v_messages))
     and not exists (select 1 from public.transactions t where t.momo_message_id = m.id);

  -- A paired phone and its connection point at each other, both RESTRICT
  -- (20260719000000). Break that loop first, or neither can be deleted.
  update public.device_credentials
     set legacy_ingestion_connection_id = null, rotated_from_id = null
   where id = any (v_credentials);
  update public.connector_installations set legacy_ingestion_connection_id = null
   where id = any (v_installations) or legacy_ingestion_connection_id = any (v_connections);
  delete from public.ingestion_connections where id = any (v_connections);

  delete from public.pairing_sessions
   where home_workspace_id = any (v_solo_ws) or owner_user_id = p_user_id
      or intended_account_id = any (v_accounts)
      or connector_installation_id = any (v_installations);
  delete from public.device_credentials where id = any (v_credentials);
  update public.financial_sources set connector_installation_id = null
   where connector_installation_id = any (v_installations);
  delete from public.connector_installations where id = any (v_installations);

  -- Shared-Space rows that only point at the user's account or source.
  update public.financial_goals set linked_account_id = null
   where linked_account_id = any (v_accounts) and workspace_id <> all (v_solo_ws);
  delete from public.categorization_policies where scope_source_id = any (v_sources);

  foreach v_ws in array v_solo_ws loop
    delete from public.workspaces where id = v_ws;  -- cascades the rest
    v_removed := v_removed + 1;
  end loop;

  update public.accounts set financial_source_id = null where financial_source_id = any (v_sources);
  delete from public.financial_sources where id = any (v_sources);

  -- Neutralise every remaining NO ACTION / RESTRICT auth.users reference
  -- (the "who did this" attribution columns in Spaces the user only
  -- participated in, plus operator/canary tooling). Discovered from the
  -- catalogue so a column added later is handled automatically: a
  -- nullable column is nulled (the row - a shared-ledger fact - stays,
  -- the actor becomes "a former member"); a NOT NULL column means the row
  -- has no meaning without its user, so the row is deleted.
  for v_col in
    select c.conrelid::regclass::text as tbl,
           (select a.attname from pg_attribute a
            where a.attrelid = c.conrelid and a.attnum = c.conkey[1]) as col,
           (select a.attnotnull from pg_attribute a
            where a.attrelid = c.conrelid and a.attnum = c.conkey[1]) as notnull
    from pg_constraint c
    where c.contype = 'f'
      and c.confrelid = 'auth.users'::regclass
      and c.confdeltype in ('a', 'r')
      and array_length(c.conkey, 1) = 1
  loop
    if v_col.notnull then
      execute format(
        'delete from public.%I where %I = $1', v_col.tbl, v_col.col
      ) using p_user_id;
    else
      execute format(
        'update public.%I set %I = null where %I = $1',
        v_col.tbl, v_col.col, v_col.col
      ) using p_user_id;
    end if;
  end loop;

  insert into public.account_deletion_log
    (deleted_user_id, requested_at, scheduled_for, reason, workspaces_removed)
  values
    (p_user_id, v_req.requested_at, v_req.scheduled_for, v_req.reason, v_removed);

  -- Cascades profiles, memberships in others' Spaces, notifications,
  -- ui_preferences, report_*, attributions, capability grants, goal
  -- participation, directory / service rows.
  delete from auth.users where id = p_user_id;
end;
$$;

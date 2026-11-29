-- A verified payment intent must keep its linked transaction
-- (payment_intents_verified_needs_link, 20260907000000). The link is also
-- ON DELETE SET NULL, so deleting a transaction that verifies an intent
-- fails with a check violation. Two functions delete transactions:
--
--  1. execute_account_deletion aborted for any user with an SMS-verified (or
--     manually linked) payment. It now removes the Space's payment intents
--     first - the workspace delete was going to cascade them anyway.
--  2. rollback_import_batch only caught foreign_key_violation, so one imported
--     row that verified an intent aborted the whole undo. It now retains that
--     row as 'referenced' and rolls back the rest.
--
-- The constraint and the foreign key are unchanged: a live verified intent
-- still cannot lose its transaction. Both functions are re-issued from their
-- only previous definitions (20261203000000, 20261029000000); CREATE OR
-- REPLACE keeps their grants and comments.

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

  foreach v_ws in array v_solo_ws loop
    -- The teardown order matters: RESTRICT edges are checked immediately
    -- (not at statement end), so a plain `delete from workspaces` cannot
    -- unwind the transaction / momo_messages / ingestion / connector
    -- chain on its own. Dismantle it bottom-up, then let the workspace
    -- delete cascade the ~46 remaining CASCADE children.

    -- Raw evidence tied to this Space's connections / sources / txns.
    delete from public.raw_financial_events
    where ingestion_connection_id in (
            select id from public.ingestion_connections where workspace_id = v_ws)
       or connector_installation_id in (
            select id from public.connector_installations where home_workspace_id = v_ws)
       or financial_source_id in (
            select id from public.financial_sources where owner_user_id = p_user_id)
       or canonical_transaction_id in (
            select id from public.transactions where workspace_id = v_ws)
       or device_credential_id in (
            select dc.id from public.device_credentials dc
            where dc.connector_installation_id in (
                    select id from public.connector_installations where home_workspace_id = v_ws)
               or dc.account_id in (
                    select id from public.accounts where workspace_id = v_ws));

    -- Transaction-graph rows that are NO ACTION (no CASCADE sibling) and
    -- would block deleting the transactions themselves.
    delete from public.transaction_category_history where workspace_id = v_ws;
    delete from public.transfer_links where workspace_id = v_ws;
    update public.goal_contributions set transaction_id = null
    where transaction_id in (select id from public.transactions where workspace_id = v_ws);

    -- Payment intents go before the transactions: deleting a linked
    -- transaction would null payment_intents.linked_transaction_id, which
    -- payment_intents_verified_needs_link refuses for a verified intent.
    -- The workspace delete below would remove them anyway (cascade, with
    -- their attempts / events / reconciliations).
    delete from public.payment_intents where workspace_id = v_ws;

    -- Transactions. The single-column *_transaction_id_fkey CASCADEs pick
    -- up splits / attributions / bill links / reconciliations.
    delete from public.transactions where workspace_id = v_ws;

    -- momo_messages was RESTRICT-referenced by those transactions; now free.
    delete from public.momo_messages
    where ingestion_connection_id in (
      select id from public.ingestion_connections where workspace_id = v_ws);

    -- Connector / device chain (all RESTRICT), self-ref first.
    update public.device_credentials set rotated_from_id = null
    where connector_installation_id in (
            select id from public.connector_installations where home_workspace_id = v_ws)
       or account_id in (select id from public.accounts where workspace_id = v_ws);

    delete from public.pairing_sessions
    where home_workspace_id = v_ws
       or intended_account_id in (select id from public.accounts where workspace_id = v_ws)
       or connector_installation_id in (
            select id from public.connector_installations where home_workspace_id = v_ws);

    delete from public.device_credentials
    where connector_installation_id in (
            select id from public.connector_installations where home_workspace_id = v_ws)
       or account_id in (select id from public.accounts where workspace_id = v_ws)
       or legacy_ingestion_connection_id in (
            select id from public.ingestion_connections where workspace_id = v_ws);

    update public.financial_sources set connector_installation_id = null
    where connector_installation_id in (
      select id from public.connector_installations where home_workspace_id = v_ws);

    delete from public.ingestion_connections where workspace_id = v_ws;
    delete from public.connector_installations where home_workspace_id = v_ws;

    delete from public.workspaces where id = v_ws;  -- cascades the rest
    v_removed := v_removed + 1;
  end loop;

  -- The user's own sources / connectors (now unblocked: every account,
  -- transaction, rule and raw event that referenced them lived in a solo
  -- workspace just deleted).
  delete from public.financial_sources where owner_user_id = p_user_id;
  delete from public.pairing_sessions where owner_user_id = p_user_id;
  delete from public.connector_installations where owner_user_id = p_user_id;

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

create or replace function public.rollback_import_batch(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_batch public.import_batches;
  v_txn record;
  v_removed int := 0;
  v_retained int := 0;
  v_reasons text[] := array[]::text[];
  v_constraint text;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  select * into v_batch from public.import_batches where id = p_batch_id;
  if not found then
    raise exception 'Import not found.';
  end if;

  if not public.has_space_capability(v_batch.workspace_id, 'integration.import_approve') then
    raise exception 'You do not have permission to undo imports in this Space.';
  end if;
  if v_batch.status <> 'imported' then
    raise exception 'This import has not been committed.';
  end if;

  for v_txn in
    select id, dedupe_state, category_source
    from public.transactions
    where import_batch_id = p_batch_id
  loop
    if v_txn.dedupe_state = 'merged' then
      v_retained := v_retained + 1;
      v_reasons := array_append(v_reasons, 'merged');
      continue;
    end if;
    if exists (
      select 1 from public.transactions m where m.merged_into_transaction_id = v_txn.id
    ) then
      v_retained := v_retained + 1;
      v_reasons := array_append(v_reasons, 'merge_target');
      continue;
    end if;
    if v_txn.category_source = 'manual' then
      v_retained := v_retained + 1;
      v_reasons := array_append(v_reasons, 'edited');
      continue;
    end if;

    -- Any other reference (split, transfer link, budget link, category
    -- history, reconciliation, attribution...) raises a FK violation on
    -- delete - catch it per row so the rest of the batch still rolls back.
    begin
      delete from public.raw_financial_events where canonical_transaction_id = v_txn.id;
      delete from public.transactions where id = v_txn.id;
      v_removed := v_removed + 1;
    exception
      when foreign_key_violation then
        v_retained := v_retained + 1;
        v_reasons := array_append(v_reasons, 'referenced');
      -- A transaction that verifies a payment intent is referenced too, but
      -- surfaces as a check violation (ON DELETE SET NULL on the intent's
      -- link). Only that one is expected; anything else still aborts.
      when check_violation then
        get stacked diagnostics v_constraint = constraint_name;
        if v_constraint is distinct from 'payment_intents_verified_needs_link' then
          raise;
        end if;
        v_retained := v_retained + 1;
        v_reasons := array_append(v_reasons, 'referenced');
    end;
  end loop;

  -- Re-open staging rows whose transaction is gone so they can be re-committed.
  update public.import_records
    set status = 'approved', canonical_transaction_id = null
  where import_batch_id = p_batch_id
    and canonical_transaction_id is not null
    and not exists (
      select 1 from public.transactions t where t.id = import_records.canonical_transaction_id
    );

  update public.import_batches
    set status = case when v_retained = 0 then 'rolled_back' else 'imported' end,
        rolled_back_at = case when v_retained = 0 then now() else null end
  where id = p_batch_id;

  perform public.record_space_audit_event(
    v_batch.workspace_id, 'import.rolled_back', 'import_batch', p_batch_id, null,
    jsonb_build_object(
      'removed', v_removed,
      'retained', v_retained,
      'reasons', to_jsonb(v_reasons)));

  return jsonb_build_object(
    'removed', v_removed,
    'retained', v_retained,
    'reasons', to_jsonb(v_reasons),
    'complete', v_retained = 0);
end;
$$;

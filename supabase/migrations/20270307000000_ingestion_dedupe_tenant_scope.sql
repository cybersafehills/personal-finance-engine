-- Financial-integrity hardening (audit follow-up, handoff invariant 8:
-- "deduplication is source/tenant scoped").
--
-- 1. transaction_duplicate_candidates() is called by the service-role
--    ingestion paths (ingest-momo, process-raw-events). With no auth.uid()
--    it deliberately returned same-fingerprint rows from EVERY workspace, so
--    customer B's incoming SMS could be stamped `possible_duplicate` because
--    customer A had an identical-looking transaction (same masked id,
--    amount, counterparty and minute - trivially true when the source has no
--    masked identifier). That pollutes B's review queue and turns another
--    tenant's ledger into an oracle. The function now takes the workspace the
--    caller is ingesting into. A service-role call WITHOUT a workspace
--    matches nothing (fail closed: a missed advisory flag is harmless, a
--    cross-tenant read is not). Signed-in callers keep the old behaviour
--    (every row they may see through can_view_source_in_space), optionally
--    narrowed to one workspace. Existing 2-argument calls keep working: the
--    new parameter has a default.
--
-- 2. _import_statement_rows() de-duplicated lines by (source, second, amount,
--    direction, counterparty, ref). Statements usually carry only a date, so
--    two genuine identical purchases on one day (same shop, same amount, no
--    reference) collapsed to one row and a real expense silently vanished.
--    Identical lines inside one batch now get an occurrence number; the first
--    occurrence keeps the exact hash it always had (so every already-imported
--    statement still de-duplicates against itself), later occurrences hash
--    with a "|#n" suffix. Re-importing the same file is still a no-op, and
--    the extra identical rows are still flagged possible_duplicate for human
--    review - they are never merged automatically.

drop function if exists public.transaction_duplicate_candidates(text, uuid);

create function public.transaction_duplicate_candidates(
  p_fingerprint text,
  p_exclude_id uuid default null,
  p_workspace_id uuid default null
)
returns setof uuid
language sql
security definer
set search_path = public
stable
as $$
  select t.id
  from public.transactions t
  where t.dedupe_fingerprint is not null
    and t.dedupe_fingerprint = p_fingerprint
    and t.dedupe_state <> 'merged'
    and (p_exclude_id is null or t.id <> p_exclude_id)
    and (p_workspace_id is null or t.workspace_id = p_workspace_id)
    and (
      case
        when auth.uid() is null then p_workspace_id is not null
        else public.can_view_source_in_space(t.financial_source_id, t.workspace_id)
      end
    );
$$;

comment on function public.transaction_duplicate_candidates(text, uuid, uuid) is
  'Same-fingerprint, non-merged transactions. Signed-in callers: those they can see (optionally within p_workspace_id). Service role: only within the given p_workspace_id; with no workspace it returns nothing.';

revoke all on function public.transaction_duplicate_candidates(text, uuid, uuid) from public;
grant execute on function public.transaction_duplicate_candidates(text, uuid, uuid) to authenticated, service_role;

create or replace function public._import_statement_rows(
  p_financial_source_id uuid,
  p_rows jsonb,
  p_actor_user_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provider text;
  v_currency text;
  v_masked text;
  v_account_id uuid;
  v_workspace_id uuid;
  v_row jsonb;
  v_occurred_at timestamptz;
  v_amount bigint;
  v_direction text;
  v_counterparty text;
  v_external_ref text;
  v_fp text;
  v_base_hash text;
  v_occurrence int;
  v_seen jsonb := '{}'::jsonb;
  v_payload_hash text;
  v_is_dup boolean;
  v_txn_id uuid;
  v_event_id uuid;
  v_created int := 0;
  v_flagged int := 0;
  v_skipped int := 0;
begin
  select fs.provider, fs.currency, fs.masked_identifier
    into v_provider, v_currency, v_masked
  from public.financial_sources fs
  where fs.id = p_financial_source_id;
  if not found then
    raise exception 'Financial source not found.';
  end if;

  select a.id, a.workspace_id
    into v_account_id, v_workspace_id
  from public.accounts a
  where a.financial_source_id = p_financial_source_id
  order by a.created_at
  limit 1;
  if v_account_id is null then
    raise exception 'This source is not linked to an account yet.';
  end if;

  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Rows must be a JSON array.';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    v_occurred_at := (v_row->>'occurred_at')::timestamptz;
    v_amount := (v_row->>'amount_minor')::bigint;
    v_direction := lower(coalesce(v_row->>'direction', ''));
    v_counterparty := nullif(btrim(coalesce(v_row->>'counterparty', '')), '');
    v_external_ref := nullif(btrim(coalesce(v_row->>'external_ref', '')), '');

    if v_occurred_at is null or v_amount is null or v_amount < 0
       or v_direction not in ('in', 'out', 'neutral') then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v_fp := public.compute_transaction_fingerprint(
      v_provider, v_masked, v_amount, v_currency,
      v_direction, v_counterparty, v_occurred_at);

    v_base_hash :=
      'statement|' || p_financial_source_id::text || '|'
      || to_char(v_occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') || '|'
      || v_amount::text || '|' || v_direction || '|'
      || coalesce(v_counterparty, '') || '|' || coalesce(v_external_ref, '');

    -- Nth identical line of this batch (see header). Occurrence 1 hashes
    -- exactly as before.
    v_occurrence := coalesce((v_seen ->> v_base_hash)::int, 0) + 1;
    v_seen := jsonb_set(v_seen, array[v_base_hash], to_jsonb(v_occurrence), true);
    v_payload_hash := md5(
      case when v_occurrence > 1
        then v_base_hash || '|#' || v_occurrence::text
        else v_base_hash
      end);

    if exists (
      select 1 from public.raw_financial_events where payload_hash = v_payload_hash
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v_is_dup := exists (
      select 1 from public.transactions t
      where t.workspace_id = v_workspace_id
        and t.dedupe_fingerprint = v_fp
        and t.dedupe_state <> 'merged');

    insert into public.raw_financial_events (
      financial_source_id, channel, received_at, payload_hash,
      raw_payload, parse_status, parser_version
    ) values (
      p_financial_source_id, 'statement', v_occurred_at, v_payload_hash,
      v_row, 'normalized', 'statement-import-v1'
    )
    returning id into v_event_id;

    insert into public.transactions (
      account_id, workspace_id, financial_source_id, source, transaction_type,
      direction, status, currency, amount_rwf, fee_rwf,
      counterparty_name, counterparty_reference, occurred_at, parser_version,
      principal_effect_rwf, fee_effect_rwf, settlement_state, affects_balance, effect_reason,
      dedupe_fingerprint, dedupe_state, record_created_by_user_id
    ) values (
      v_account_id, v_workspace_id, p_financial_source_id, 'statement', 'other',
      v_direction, 'success', v_currency, v_amount, 0,
      v_counterparty, v_external_ref, v_occurred_at, 'statement-import-v1',
      case v_direction when 'out' then -v_amount when 'in' then v_amount else 0 end,
      0, 'settled', true, 'statement_import',
      v_fp,
      case when v_is_dup then 'possible_duplicate' else 'unique' end,
      p_actor_user_id
    )
    returning id into v_txn_id;

    update public.raw_financial_events
      set canonical_transaction_id = v_txn_id
    where id = v_event_id;

    v_created := v_created + 1;
    if v_is_dup then
      v_flagged := v_flagged + 1;
    end if;
  end loop;

  perform public.record_space_audit_event(
    v_workspace_id, 'statement.imported', 'financial_source', p_financial_source_id,
    null,
    jsonb_build_object(
      'created', v_created,
      'flagged_possible_duplicate', v_flagged,
      'skipped', v_skipped));

  return jsonb_build_object(
    'created', v_created,
    'flagged_possible_duplicate', v_flagged,
    'skipped', v_skipped);
end;
$$;

comment on function public._import_statement_rows is
  'Service-role core of statement import: writes source=''statement'' transactions + raw_financial_events for pre-normalized rows, no auth check (the caller has already established the right to write this source). Idempotent per line via raw_financial_events.payload_hash; identical lines inside one batch are numbered so genuine repeat purchases are kept (and flagged possible_duplicate).';

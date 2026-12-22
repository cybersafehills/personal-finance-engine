-- Importing a statement over captured messages (OL-IOS-029).
--
-- 1. A line carrying the transaction number of a message already recorded on
--    the same account, for the same direction and amount, is that payment: it
--    is skipped and counted as skipped, like a line already imported.
-- 2. A weaker match is still saved, and flag_similar_transaction
--    (20270410000000) offers it for review. The flagged count includes those.
--
-- Everything else is unchanged from 20270221000000. Needs 20270410000000.
--
-- Rollback: re-run the _import_statement_rows definition from 20270221000000.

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
  v_payload_hash text;
  v_is_dup boolean;
  v_txn_id uuid;
  v_event_id uuid;
  v_created int := 0;
  v_flagged int := 0;
  v_skipped int := 0;
  v_local boolean;
  v_base text;
  v_nth int;
  v_seen jsonb := '{}'::jsonb;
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

  -- Every parser sends whole units, which is right only for francs.
  if v_currency <> 'RWF' then
    raise exception 'Statement import supports franc accounts only.';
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

    -- local_time: the file gave a Kigali wall-clock time.
    v_local := coalesce((v_row->>'local_time')::boolean, false);
    v_base :=
      'statement|' || p_financial_source_id::text || '|'
      || to_char(v_occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') || '|'
      || v_amount::text || '|' || v_direction || '|'
      || coalesce(v_counterparty, '') || '|' || coalesce(v_external_ref, '');
    -- The same line twice in one file is two transactions. The first keeps
    -- the hash it always had, so earlier imports are still recognised.
    v_nth := coalesce((v_seen->>md5(v_base))::int, 0) + 1;
    v_seen := jsonb_set(v_seen, array[md5(v_base)], to_jsonb(v_nth));
    v_payload_hash := md5(
      v_base || case when v_nth > 1 then '|#' || v_nth::text else '' end);

    if exists (
      select 1 from public.raw_financial_events where payload_hash = v_payload_hash
    ) or (
      -- Before Kigali times were converted, 14:30 was stored as 14:30 UTC.
      v_local and exists (
        select 1 from public.raw_financial_events
        where parser_version = 'statement-import-v1'
          and payload_hash = md5(
            'statement|' || p_financial_source_id::text || '|'
            || to_char((v_occurred_at + interval '2 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') || '|'
            || v_amount::text || '|' || v_direction || '|'
            || coalesce(v_counterparty, '') || '|' || coalesce(v_external_ref, '')
            || case when v_nth > 1 then '|#' || v_nth::text else '' end)
      )
    ) or (
      -- And the reverse: an app from before the change sends 14:30 as 14:30 UTC
      -- for a line already saved at 12:30 UTC.
      not v_local and exists (
        select 1 from public.raw_financial_events
        where parser_version = 'statement-import-v2'
          and payload_hash = md5(
            'statement|' || p_financial_source_id::text || '|'
            || to_char((v_occurred_at - interval '2 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') || '|'
            || v_amount::text || '|' || v_direction || '|'
            || coalesce(v_counterparty, '') || '|' || coalesce(v_external_ref, '')
            || case when v_nth > 1 then '|#' || v_nth::text else '' end)
      )
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    -- The provider's own transaction number on this account: the message
    -- already recorded this payment, and its fee. Some files list the fee
    -- inside the amount or on a line of its own, under the same number.
    if v_external_ref is not null and exists (
      select 1 from public.transactions t
      where t.workspace_id = v_workspace_id
        and t.external_transaction_id in (
          v_external_ref, regexp_replace(v_external_ref, '[^A-Za-z0-9]', '', 'g'))
        and t.account_id = v_account_id
        and t.source not in ('manual', 'statement', 'import')
        and t.direction = v_direction
        and t.currency = v_currency
        -- A payment the person removed stays removed, as it does when its
        -- message is sent again: the statement must not bring it back.
        and (t.status = 'success' or t.voided_at is not null)
        and (v_amount in (t.amount_rwf, t.amount_rwf + t.fee_rwf)
             or (t.fee_rwf > 0 and v_amount = t.fee_rwf))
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
      v_row, 'normalized',
      case when v_local then 'statement-import-v2' else 'statement-import-v1' end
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

    -- flag_similar_transaction may have matched it to a message or typed entry.
    select v_is_dup or t.dedupe_state = 'possible_duplicate' into v_is_dup
    from public.transactions t where t.id = v_txn_id;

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


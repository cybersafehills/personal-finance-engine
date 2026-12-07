-- Serialize request creation without changing existing state/ledger semantics.
create or replace function public.create_payment_request(
  p_workspace_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_destination_type text,
  p_destination_value text,
  p_recipient_display text,
  p_reference text,
  p_expires_at timestamptz,
  p_token_hash text,
  p_idempotency_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dest text;
  v_id uuid;
  v_display text := trim(p_recipient_display);
  v_ref text := nullif(trim(p_reference), '');
begin
  perform public.require_sensitive_assurance();
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_workspace_member(p_workspace_id, 'member') then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;

  -- Serialize per-user creation limits across Spaces and per-workspace open
  -- limits/idempotency across users. Lock order is always user then workspace.
  perform pg_advisory_xact_lock(hashtextextended('request-user:' || auth.uid()::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('request-space:' || p_workspace_id::text, 0));

  -- Idempotent retry (same workspace + key) returns the original request.
  if p_idempotency_key is not null then
    select id into v_id from public.payment_requests
    where workspace_id = p_workspace_id and idempotency_key = p_idempotency_key;
    if found then return v_id; end if;
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 1000000000000
     or p_currency not in ('RWF', 'USD', 'EUR')
     or v_display is null or length(v_display) not between 1 and 80 or v_display ~ '[[:cntrl:]]'
     or (v_ref is not null and (length(v_ref) > 64 or v_ref ~ '[[:cntrl:]]'))
     or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_payment_request' using errcode = '22023';
  end if;
  if p_expires_at is null or p_expires_at <= now() + interval '1 minute'
     or p_expires_at > now() + interval '90 days' then
    raise exception 'invalid_expiry' using errcode = '22023';
  end if;

  if p_destination_type = 'momo_phone' then
    v_dest := public.normalize_msisdn(p_destination_value);
  elsif p_destination_type = 'merchant_code' and p_destination_value ~ '^[0-9]{4,8}$' then
    v_dest := p_destination_value;
  end if;
  if v_dest is null then
    raise exception 'invalid_destination' using errcode = '22023';
  end if;

  if (select count(*) from public.payment_requests
        where created_by = auth.uid() and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;
  if (select count(*) from public.payment_requests
        where workspace_id = p_workspace_id and status = 'open' and expires_at > now()) >= 200 then
    raise exception 'too_many_open_requests' using errcode = '54000';
  end if;

  insert into public.payment_requests
    (workspace_id, created_by, amount_minor, currency, destination_type, destination_value,
     recipient_display, reference, expires_at, token_hash, idempotency_key)
  values
    (p_workspace_id, auth.uid(), p_amount_minor, p_currency, p_destination_type, v_dest,
     v_display, v_ref, p_expires_at, p_token_hash, p_idempotency_key)
  returning id into v_id;

  insert into public.payment_request_events (workspace_id, payment_request_id, event_type, actor_user_id, metadata)
  values (p_workspace_id, v_id, 'created', auth.uid(),
          jsonb_build_object('amount_minor', p_amount_minor, 'currency', p_currency, 'expires_at', p_expires_at));
  perform public.record_space_audit_event(p_workspace_id, 'payment_request.created', 'payment_request', v_id, null,
          jsonb_build_object('amount_minor', p_amount_minor, 'currency', p_currency));
  return v_id;
end;
$$;
revoke all on function public.create_payment_request(uuid, bigint, text, text, text, text, text, timestamptz, text, text) from public;
grant execute on function public.create_payment_request(uuid, bigint, text, text, text, text, text, timestamptz, text, text) to authenticated, service_role;


-- A failed, pending or future transaction is not a balance observation.
create or replace view public.account_balance_baselines_v
with (security_invoker = true) as
with provider as (
  select distinct on (t.account_id)
    t.account_id, t.workspace_id,
    t.balance_after_rwf as amount_minor,
    t.occurred_at as as_of, t.created_at as tiebreak
  from public.transactions t
  where t.balance_after_rwf is not null
    and t.settlement_state = 'settled'
    and t.occurred_at <= now()
    and t.currency = 'RWF'
    and t.dedupe_state <> 'merged'
    and not (t.direction = 'in' and t.principal_effect_rwf is not null
             and t.balance_after_rwf < t.principal_effect_rwf)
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

comment on view public.account_balance_baselines_v is
  'Ingredients for the balance status label (web/lib/balance-status.ts): newest baseline (provider_reported or manual) per active account plus settled balance-affecting effect, unresolved and reconciliation-mismatch counts since it. security_invoker: RLS of the caller applies.';

grant select on public.account_balance_baselines_v to authenticated, service_role;

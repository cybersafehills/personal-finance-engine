-- Expand the existing non-custodial request model: NULL means payer chooses.
-- Existing fixed-amount requests, RPC signatures, states and token privacy stay intact.
-- This is a one-time request, not a contribution pool or provider settlement API.
alter table public.payment_requests alter column amount_minor drop not null;
comment on column public.payment_requests.amount_minor is
  'Positive fixed amount in minor units; NULL for an open-amount request. Never a paid amount.';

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

  if (p_amount_minor is not null and (p_amount_minor <= 0 or p_amount_minor > 1000000000000))
     or p_currency is null or p_currency not in ('RWF', 'USD', 'EUR')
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


create or replace function public.link_payment_request_transaction(p_id uuid, p_transaction_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.payment_requests%rowtype;
  t public.transactions%rowtype;
begin
  perform public.require_sensitive_assurance();
  r := public._payment_request_for_update(p_id, false);
  select * into t from public.transactions where id = p_transaction_id and workspace_id = r.workspace_id
    and public.can_view_source_in_space(financial_source_id, workspace_id) for update;
  if not found then
    raise exception 'transaction_not_found' using errcode = 'P0002';
  end if;
  if t.direction <> 'in' or t.settlement_state is distinct from 'settled' or t.dedupe_state = 'merged'
     or t.currency <> r.currency or (r.amount_minor is not null and t.principal_effect_rwf is distinct from r.amount_minor)
     or (r.amount_minor is null and (t.principal_effect_rwf is null or t.principal_effect_rwf <= 0 or t.principal_effect_rwf > 1000000000000)) then
    raise exception 'transaction_does_not_match' using errcode = '22023';
  end if;
  if exists (select 1 from public.payment_requests where matched_transaction_id = p_transaction_id) then
    raise exception 'transaction_already_linked' using errcode = '23505';
  end if;
  update public.payment_requests set status = 'matched', matched_transaction_id = p_transaction_id where id = p_id;
  insert into public.payment_request_events (workspace_id, payment_request_id, event_type, actor_user_id, metadata)
  values (r.workspace_id, p_id, 'matched', auth.uid(), jsonb_build_object('transaction_id', p_transaction_id));
  perform public.record_space_audit_event(r.workspace_id, 'payment_request.matched', 'payment_request', p_id, null,
          jsonb_build_object('transaction_id', p_transaction_id));
end; $$;


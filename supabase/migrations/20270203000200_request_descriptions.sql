-- Requester-authored public descriptions, separate from the short reference.
-- Existing create/resolve RPC signatures remain available to old clients.
alter table public.payment_requests add column description text
  check (description is null or (length(description) <= 280 and description !~ '[[:cntrl:]]'));

create or replace view public.payment_requests_v with (security_invoker = true) as
select r.id, r.workspace_id, r.created_by, r.amount_minor, r.currency, r.destination_type,
  r.destination_value, r.recipient_display, r.reference, r.expires_at,
  case when r.status = 'open' and r.expires_at <= now() then 'expired' else r.status end as status,
  r.matched_transaction_id, r.cancelled_at, r.paid_marked_at, r.created_at, r.description
from public.payment_requests r;

create function public.create_payment_request_with_details(
  p_workspace_id uuid, p_amount_minor bigint, p_currency text,
  p_destination_type text, p_destination_value text, p_recipient_display text,
  p_reference text, p_expires_at timestamptz, p_token_hash text,
  p_idempotency_key text default null, p_description text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_existing uuid; v_id uuid; v_description text := nullif(trim(p_description), '');
begin
  perform public.require_sensitive_assurance();
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not public.is_workspace_member(p_workspace_id, 'member') then
    raise exception 'workspace_not_found' using errcode = 'P0002';
  end if;
  if v_description is not null and (length(v_description) > 280 or v_description ~ '[[:cntrl:]]') then
    raise exception 'invalid_payment_request' using errcode = '22023';
  end if;
  -- Same lock order as the core RPC, so old and new clients serialize together.
  perform pg_advisory_xact_lock(hashtextextended('request-user:' || auth.uid()::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('request-space:' || p_workspace_id::text, 0));
  if p_idempotency_key is not null then
    select id into v_existing from public.payment_requests where workspace_id = p_workspace_id and idempotency_key = p_idempotency_key;
  end if;
  v_id := public.create_payment_request(p_workspace_id, p_amount_minor, p_currency,
    p_destination_type, p_destination_value, p_recipient_display, p_reference,
    p_expires_at, p_token_hash, p_idempotency_key);
  if v_existing is null then
    update public.payment_requests set description = v_description
      where id = v_id and created_by = auth.uid() and token_hash = p_token_hash;
  end if;
  return v_id;
end; $$;
revoke all on function public.create_payment_request_with_details(uuid,bigint,text,text,text,text,text,timestamptz,text,text,text) from public, anon;
grant execute on function public.create_payment_request_with_details(uuid,bigint,text,text,text,text,text,timestamptz,text,text,text) to authenticated, service_role;

create function public.resolve_payment_request_with_details(p_token_hash text)
returns table(status text, amount_minor bigint, currency text, recipient_display text,
  reference text, expires_at timestamptz, destination_type text, destination_value text, description text)
language sql stable security definer set search_path = public as $$
  select v.*, r.description
  from public.resolve_payment_request(p_token_hash) v
  join public.payment_requests r on r.token_hash = p_token_hash
  where p_token_hash ~ '^[0-9a-f]{64}$';
$$;
revoke all on function public.resolve_payment_request_with_details(text) from public;
grant execute on function public.resolve_payment_request_with_details(text) to anon, authenticated, service_role;

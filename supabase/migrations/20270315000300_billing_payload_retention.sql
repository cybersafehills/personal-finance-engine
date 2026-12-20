-- Billing payload retention. Two kinds of record are kept differently on purpose:
--   * IMMUTABLE FINANCIAL RECORD: billing_transactions (ledger) and billing_audit_log. Append-only,
--     contain ids, product, period and outcome, never the signed payload. Kept for the life of the books.
--   * RAW PROVIDER PAYLOAD: billing_parked_events.signed_payload (a signed JWS carrying the transaction
--     id, appAccountToken, storefront and price fields). Needed ONLY to recover an unapplied event, so it
--     is retained while the event is open and scrubbed a fixed time after it is resolved.
-- Open events are never scrubbed automatically: a valid paid transaction must stay recoverable. Their
-- age is visible in the console queue so an operator/owner can decide.

alter table public.billing_parked_events alter column signed_payload drop not null;
alter table public.billing_parked_events add column payload_scrubbed_at timestamptz;
alter table public.billing_parked_events add constraint open_events_keep_payload
  check (status <> 'open' or signed_payload is not null);

create function public.billing_scrub_parked_payloads(p_resolved_older_than interval default interval '30 days')
  returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer;
begin
  if p_resolved_older_than < interval '7 days' then raise exception 'retention_too_short' using errcode = '22023'; end if;
  with s as (
    update public.billing_parked_events
       set signed_payload = null, payload_scrubbed_at = now()
     where status = 'resolved' and signed_payload is not null and resolved_at < now() - p_resolved_older_than
    returning 1)
  select count(*) into n from s;
  if n > 0 then
    insert into public.billing_audit_log(provider, original_transaction_id, action, detail)
    values ('apple', null, 'retention:payloads_scrubbed', jsonb_build_object('count', n, 'older_than', p_resolved_older_than::text));
  end if;
  return n;
end $$;
revoke all on function public.billing_scrub_parked_payloads(interval) from public, anon, authenticated;
grant execute on function public.billing_scrub_parked_payloads(interval) to service_role;

-- Review queue: show how old each open event is and whether its payload is still held. Still masked, no payloads.
create or replace function public.console_billing_review_queue(p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
declare n integer := least(greatest(coalesce(p_limit,50),1),200);
begin
  perform public.console_assert('view_billing');
  return jsonb_build_object(
    'parked', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select id,provider,kind,reason,attempts,last_reason,created_at,
             extract(day from now()-created_at)::int as age_days,
             case when original_transaction_id is null then null else '...'||right(original_transaction_id,4) end as subscription_ref
      from public.billing_parked_events where status='open' order by id desc limit n) x),
    'flagged', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select at,provider,action,detail->>'trial_conflict' as trial_conflict,
             case when original_transaction_id is null then null else '...'||right(original_transaction_id,4) end as subscription_ref
      from public.billing_audit_log where detail->>'needs_review'='true' order by id desc limit n) x));
end $$;

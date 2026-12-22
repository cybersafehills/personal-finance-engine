-- Only the server can give a credit hold back (audit finding 045).
--
-- A paid service holds credits, runs, then charges. credit_release (20270325000000) could be called by
-- any signed-in member, so a person could give their own hold back while the service was still running.
-- The charge that followed was then refused as "not open" and the result had already been delivered free.
--
-- Now a signed-in person can hold and be charged, but only the server, which knows whether the service
-- was delivered, can give a hold back. The website calls credit_release_for with the person it verified.
--
-- Older website versions still call credit_release. They are refused, write one log line, and
-- credit_release_stale gives the hold back after an hour, so nobody loses credits.

create function public.credit_release_for(p_user uuid, p_reservation uuid, p_reason text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.pricing_credit_operations;
begin
  -- Same scope as credit_finish_internal, and only the person who opened the hold.
  select * into o from public.pricing_credit_operations where id = p_reservation and spender = p_user
    and (starts_with(operation_key, 'ai_assessment:') or starts_with(operation_key, 'specialized_report:'));
  if not found then raise exception 'reservation_not_found' using errcode = '22023'; end if;
  perform 1 from public.workspace_plans where workspace_id = o.workspace_id for update;
  select * into o from public.pricing_credit_operations where id = p_reservation;
  if o.status = 'released' then return 'released'; end if;
  if o.status <> 'reserved' then raise exception 'reservation_not_open' using errcode = '22023'; end if;
  perform public.pricing_finish_credit(o.workspace_id, o.kind, o.operation_key, false);
  return 'released';
end $$;
comment on function public.credit_release_for(uuid, uuid, text) is
  'Gives back a credit hold for a service that was not delivered. Service role only: p_user must be the person the server has verified.';

revoke all on function public.credit_release_for(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.credit_release_for(uuid, uuid, text) to service_role;
revoke execute on function public.credit_release(uuid, text) from authenticated;

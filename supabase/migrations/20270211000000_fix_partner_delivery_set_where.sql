-- Fix: "Turn delivery ON" failed with the generic "Something went wrong" error.
-- console_partner_delivery_set updated the single-row partner_delivery table with
-- no WHERE clause. Supabase enables pg_safeupdate for API roles, which rejects
-- any UPDATE without a WHERE ("UPDATE requires a WHERE clause"), so the RPC
-- always errored in hosted environments (local test runs as a superuser and
-- passed). Same body, with `where singleton`.
create or replace function public.console_partner_delivery_set(p_enabled boolean)
  returns boolean
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
begin
  v_role := public.console_assert('manage_partner_delivery');
  if p_enabled is null then raise exception 'invalid_setting' using errcode = '22023'; end if;
  update public.partner_delivery
     set enabled = p_enabled, updated_by = auth.uid(), updated_at = now()
   where singleton;
  perform public.console_audit_internal(v_role,
    case when p_enabled then 'partners.delivery_enabled' else 'partners.delivery_disabled' end,
    'partner_delivery', 'global');
  return p_enabled;
end;
$$;

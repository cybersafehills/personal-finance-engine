-- Real Supabase service_role cannot SELECT auth.users. These two explicitly
-- service-role-only operations must read the trusted email address while they
-- queue the security notice in the same transaction as the number change.
-- Their bodies use a fixed empty search_path and schema-qualified relations.
-- Keep client roles revoked and expose no auth.users privileges directly.
alter function public.confirm_phone_sms(uuid,uuid,boolean,boolean,text,text,text) security definer;
alter function public.change_verified_phone(uuid,uuid,text,boolean) security definer;
revoke all on function public.confirm_phone_sms(uuid,uuid,boolean,boolean,text,text,text),
  public.change_verified_phone(uuid,uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.confirm_phone_sms(uuid,uuid,boolean,boolean,text,text,text),
  public.change_verified_phone(uuid,uuid,text,boolean) to service_role;

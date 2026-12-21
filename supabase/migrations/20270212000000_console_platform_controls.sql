-- Read-only registry behind the console's Feature Management and Configuration pages.
-- Reads the switches and settings that already exist; it creates no table and changes no
-- value. Toggles keep going through their own audited RPCs (e.g. console_notification_set_control).
-- Every read is audited, as for the other directories.

insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'view_configuration'),
  ('platform_admin', 'view_configuration'),
  ('security_admin', 'view_configuration')
on conflict do nothing;

create function public.console_platform_controls()
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_result jsonb;
begin
  v_role := public.console_assert('view_configuration');
  v_result := jsonb_build_object(
    'generated_at', now(),
    'notification_controls', coalesce((
      select jsonb_agg(jsonb_build_object('key', key, 'enabled', enabled, 'limit', limit_value,
                                          'note', note, 'updated_at', updated_at) order by key)
      from public.notification_controls), '[]'::jsonb),
    'partner_delivery', (select enabled from public.partner_delivery limit 1),
    'plan_enforcement', (select enforce from public.plan_enforcement_controls limit 1),
    'provider_controls', coalesce((
      select jsonb_agg(jsonb_build_object('provider', provider, 'enabled', enabled,
                                          'reconcile_entitlements', reconcile_entitlements) order by provider)
      from public.subscription_provider_controls), '[]'::jsonb),
    'referral_campaigns', jsonb_build_object(
      'total', (select count(*) from public.referral_campaigns),
      'enabled', (select count(*) from public.referral_campaigns where enabled
                    and starts_at <= now() and (ends_at is null or ends_at > now()))),
    'growth_presentations', coalesce((
      select jsonb_object_agg(status, n)
      from (select status, count(*) as n from public.growth_presentations group by status) g), '{}'::jsonb),
    'plan_limit_rules', coalesce((
      select jsonb_agg(jsonb_build_object('plan', plan, 'kind', kind, 'max_count', max_count) order by plan, kind)
      from public.plan_limit_rules), '[]'::jsonb),
    'plan_assignments', coalesce((
      select jsonb_agg(jsonb_build_object('plan', plan, 'workspaces', n) order by plan)
      from (select plan, count(*) as n from public.workspace_plans group by plan) p), '[]'::jsonb)
  );
  insert into public.console_audit_events (actor_user_id, actor_role, action, target_type, outcome, metadata)
  values (auth.uid(), v_role, 'platform_controls.viewed', 'platform_controls', 'success', '{}'::jsonb);
  return v_result;
end;
$$;

revoke all on function public.console_platform_controls() from public, anon;
grant execute on function public.console_platform_controls() to authenticated;

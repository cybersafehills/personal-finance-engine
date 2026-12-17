-- Fix: console_notification_campaigns() failed on every call with
-- 42803 "aggregate function calls cannot be nested" (count() inside
-- jsonb_agg() over a grouped join), which took down the whole console
-- Notifications page. Template counts now come from a lateral subquery.
-- Same signature, permission and payload shape; grants are preserved.

create or replace function public.console_notification_campaigns()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.console_assert('view_notification_analytics');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'campaign_key', c.campaign_key, 'series', c.series, 'name', c.name,
      'objective', c.objective, 'status', c.status,
      'requires_capability', c.requires_capability,
      'capability_ready', case when c.requires_capability is null then true
                               else public.notification_control_enabled(c.requires_capability) end,
      'locales', c.locales, 'weekly_cap', c.weekly_cap, 'cooldown_hours', c.cooldown_hours,
      'min_account_age_days', c.min_account_age_days, 'audience', c.audience,
      'created_by_me', coalesce(c.created_by = auth.uid(), false),
      'templates', t.counts
    ) order by c.campaign_key)
    from public.notification_campaigns c
    cross join lateral (
      select jsonb_build_object(
        'draft', count(*) filter (where nt.status = 'draft'),
        'pending_approval', count(*) filter (where nt.status = 'pending_approval'),
        'approved', count(*) filter (where nt.status = 'approved')) as counts
      from public.notification_templates nt
      where nt.campaign_key = c.campaign_key
    ) t), '[]'::jsonb);
end;
$$;

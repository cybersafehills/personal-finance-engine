-- Owner Console: Notification Management (read model + governed writes).
--
-- Rides on the existing console foundations: console_assert (staff + MFA +
-- permission, server-side), console_audit_internal (append-only audit), and
-- the role/permission matrix. No new role is created.
--
--   view_notification_analytics       platform_owner, platform_admin, read_only_analyst
--   manage_notification_campaigns     platform_owner, platform_admin   (author)
--   approve_notification_campaigns    platform_owner                   (second person)
--   manage_notification_controls      platform_owner                   (kill switch)
--
-- Separation of duties: the approver of a template or campaign can never be
-- its author (also enforced by a CHECK on the tables). Responses carry
-- aggregate counts and authored copy only: never a recipient, a financial
-- amount or a per-user list.

insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'view_notification_analytics'),
  ('platform_admin', 'view_notification_analytics'),
  ('read_only_analyst', 'view_notification_analytics'),
  ('platform_owner', 'manage_notification_campaigns'),
  ('platform_admin', 'manage_notification_campaigns'),
  ('platform_owner', 'approve_notification_campaigns'),
  ('platform_owner', 'manage_notification_controls')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Overview: real counts only. Metric denominators are stated in the payload.
-- ---------------------------------------------------------------------------
create function public.console_notification_overview(p_days integer default 14)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 14), 90));
  v_since timestamptz;
begin
  perform public.console_assert('view_notification_analytics');
  v_since := now() - make_interval(days => v_days);
  return jsonb_build_object(
    'generated_at', now(),
    'window_days', v_days,
    'definitions', jsonb_build_object(
      'created', 'in-app notification rows created in the window',
      'read_rate', 'read / created. A read is observed (the user opened it in the app); it is not a measure of causation.',
      'push_handed_off', 'rows whose push was accepted by the push service. Provider acceptance is NOT confirmed device delivery.',
      'suppressed', 'optional notifications deliberately not created, by reason'),
    'controls', coalesce((
      select jsonb_agg(jsonb_build_object('key', key, 'enabled', enabled, 'limit', limit_value) order by key)
      from public.notification_controls), '[]'::jsonb),
    'campaigns_by_status', coalesce((
      select jsonb_object_agg(status, n)
      from (select status, count(*) as n from public.notification_campaigns group by status) s), '{}'::jsonb),
    'by_campaign', coalesce((
      select jsonb_agg(jsonb_build_object(
        'campaign_key', c.campaign_key, 'name', c.name, 'status', c.status,
        'created', coalesce(m.created, 0), 'read', coalesce(m.read, 0),
        'push_handed_off', coalesce(m.pushed, 0)) order by c.campaign_key)
      from public.notification_campaigns c
      left join (
        select campaign_key, count(*) as created, count(read_at) as read, count(push_sent_at) as pushed
        from public.notifications
        where campaign_key is not null and channel = 'in_app' and created_at >= v_since
        group by campaign_key) m on m.campaign_key = c.campaign_key), '[]'::jsonb),
    'suppressed_by_reason', coalesce((
      select jsonb_object_agg(reason, n)
      from (select reason, count(*) as n from public.notification_suppressions
            where created_at >= v_since group by reason) s), '{}'::jsonb),
    'users_opted_out_of_engagement', (
      select count(*) from public.user_notification_settings where not engagement_enabled),
    'push_devices', jsonb_build_object(
      'active', (select count(*) from public.push_devices where disabled_at is null),
      'disabled_invalid', (select count(*) from public.push_devices where disabled_at is not null)),
    'push_backlog', (
      select count(*) from public.notifications
      where channel = 'in_app' and push_sent_at is null and read_at is null
        and created_at > now() - interval '24 hours' and push_attempts < 5)
  );
end;
$$;

create function public.console_notification_campaigns()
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
      'min_account_age_days', c.min_account_age_days,
      'created_by_me', c.created_by = auth.uid(),
      'templates', jsonb_build_object(
        'draft', count(t.*) filter (where t.status = 'draft'),
        'pending_approval', count(t.*) filter (where t.status = 'pending_approval'),
        'approved', count(t.*) filter (where t.status = 'approved'))
    ) order by c.campaign_key)
    from public.notification_campaigns c
    left join public.notification_templates t on t.campaign_key = c.campaign_key
    group by c.campaign_key), '[]'::jsonb);
end;
$$;

create function public.console_notification_templates(p_campaign_key text default null)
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
      'id', t.id, 'template_key', t.template_key, 'version', t.version, 'locale', t.locale,
      'campaign_key', t.campaign_key, 'title', t.title, 'body', t.body,
      'destination', t.destination, 'style', t.style, 'fold_voiced', t.fold_voiced,
      'priority', t.priority, 'status', t.status,
      'translation_reviewed', t.translation_reviewed,
      'problems', to_jsonb(public.notification_template_problems(t.title, t.body, t.destination)),
      'created_by_me', t.created_by = auth.uid()
    ) order by t.campaign_key, t.template_key, t.locale, t.version desc)
    from public.notification_templates t
    where p_campaign_key is null or t.campaign_key = p_campaign_key), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Governed writes
-- ---------------------------------------------------------------------------
create function public.console_notification_template_save(
  p_template_key text,
  p_locale text,
  p_campaign_key text,
  p_title text,
  p_body text,
  p_destination text default 'overview',
  p_style text default 'informative',
  p_fold_voiced boolean default false,
  p_priority text default 'low'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_version integer;
  v_id uuid;
begin
  v_role := public.console_assert('manage_notification_campaigns');
  select coalesce(max(version), 0) + 1 into v_version
  from public.notification_templates where template_key = p_template_key and locale = p_locale;
  insert into public.notification_templates
    (template_key, version, locale, campaign_key, title, body, destination, style,
     fold_voiced, priority, created_by)
  values
    (p_template_key, v_version, p_locale, p_campaign_key, p_title, p_body,
     coalesce(p_destination, 'overview'), p_style, coalesce(p_fold_voiced, false),
     coalesce(p_priority, 'low'), auth.uid())
  returning id into v_id;
  perform public.console_audit_internal(v_role, 'notification.template.saved', 'notification_template',
    v_id::text, 'success', jsonb_build_object('template_key', p_template_key, 'version', v_version, 'locale', p_locale));
  return v_id;
end;
$$;

create function public.console_notification_template_submit(p_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  t public.notification_templates;
begin
  v_role := public.console_assert('manage_notification_campaigns');
  select * into t from public.notification_templates where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if t.status <> 'draft' then raise exception 'invalid_transition' using errcode = '22023'; end if;
  update public.notification_templates set status = 'pending_approval' where id = p_id;
  perform public.console_audit_internal(v_role, 'notification.template.submitted', 'notification_template', p_id::text);
  return 'pending_approval';
end;
$$;

create function public.console_notification_template_decide(
  p_id uuid,
  p_decision text,
  p_translation_reviewed boolean default false
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  t public.notification_templates;
begin
  v_role := public.console_assert('approve_notification_campaigns');
  if p_decision not in ('approve', 'reject') then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;
  select * into t from public.notification_templates where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if t.status <> 'pending_approval' then raise exception 'invalid_transition' using errcode = '22023'; end if;
  if t.created_by = auth.uid() then raise exception 'separation_of_duties' using errcode = '42501'; end if;
  if p_decision = 'approve' then
    if t.locale <> 'en' and not coalesce(p_translation_reviewed, false) then
      raise exception 'translation_review_required' using errcode = '22023';
    end if;
    update public.notification_templates
      set status = 'approved', approved_by = auth.uid(), approved_at = now(),
          translation_reviewed = t.locale = 'en' or coalesce(p_translation_reviewed, false)
      where id = p_id;
  else
    update public.notification_templates set status = 'rejected' where id = p_id;
  end if;
  perform public.console_audit_internal(v_role, 'notification.template.' || p_decision, 'notification_template', p_id::text);
  return case p_decision when 'approve' then 'approved' else 'rejected' end;
end;
$$;

create function public.console_notification_campaign_save(
  p_campaign_key text,
  p_series text,
  p_name text,
  p_objective text default null,
  p_min_account_age_days integer default 0,
  p_locales text[] default array['en']::text[],
  p_requires_capability text default null,
  p_weekly_cap integer default 1,
  p_cooldown_hours integer default 72
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  c public.notification_campaigns;
begin
  v_role := public.console_assert('manage_notification_campaigns');
  select * into c from public.notification_campaigns where campaign_key = p_campaign_key for update;
  if found then
    if c.status <> 'draft' then raise exception 'only_draft_is_editable' using errcode = '22023'; end if;
    update public.notification_campaigns set
      series = p_series, name = p_name, objective = p_objective,
      min_account_age_days = p_min_account_age_days, locales = p_locales,
      requires_capability = p_requires_capability, weekly_cap = p_weekly_cap,
      cooldown_hours = p_cooldown_hours, updated_at = now()
    where campaign_key = p_campaign_key;
  else
    insert into public.notification_campaigns
      (campaign_key, series, name, objective, min_account_age_days, locales,
       requires_capability, weekly_cap, cooldown_hours, created_by)
    values
      (p_campaign_key, p_series, p_name, p_objective, p_min_account_age_days, p_locales,
       p_requires_capability, p_weekly_cap, p_cooldown_hours, auth.uid());
  end if;
  perform public.console_audit_internal(v_role, 'notification.campaign.saved', 'notification_campaign', p_campaign_key);
  return 'draft';
end;
$$;

create function public.console_notification_campaign_submit(p_campaign_key text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  c public.notification_campaigns;
begin
  v_role := public.console_assert('manage_notification_campaigns');
  select * into c from public.notification_campaigns where campaign_key = p_campaign_key for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if c.status <> 'draft' then raise exception 'invalid_transition' using errcode = '22023'; end if;
  update public.notification_campaigns set status = 'pending_approval', updated_at = now()
  where campaign_key = p_campaign_key;
  perform public.console_audit_internal(v_role, 'notification.campaign.submitted', 'notification_campaign', p_campaign_key);
  return 'pending_approval';
end;
$$;

create function public.console_notification_campaign_decide(p_campaign_key text, p_decision text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  c public.notification_campaigns;
begin
  v_role := public.console_assert('approve_notification_campaigns');
  if p_decision not in ('approve', 'reject') then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;
  select * into c from public.notification_campaigns where campaign_key = p_campaign_key for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if c.status <> 'pending_approval' then raise exception 'invalid_transition' using errcode = '22023'; end if;
  if c.created_by = auth.uid() then raise exception 'separation_of_duties' using errcode = '42501'; end if;
  if p_decision = 'approve' then
    update public.notification_campaigns
      set status = 'approved', approved_by = auth.uid(), approved_at = now(), updated_at = now()
      where campaign_key = p_campaign_key;
  else
    update public.notification_campaigns set status = 'rejected', updated_at = now()
      where campaign_key = p_campaign_key;
  end if;
  perform public.console_audit_internal(v_role, 'notification.campaign.' || p_decision, 'notification_campaign', p_campaign_key);
  return case p_decision when 'approve' then 'approved' else 'rejected' end;
end;
$$;

-- approved -> active, active <-> paused, any live state -> cancelled,
-- completed/cancelled -> archived. Pausing/cancelling takes effect at the
-- next create AND at push dispatch; a push already handed to the provider
-- cannot be recalled.
create function public.console_notification_campaign_set_status(p_campaign_key text, p_status text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  c public.notification_campaigns;
  v_ok boolean;
begin
  v_role := public.console_assert('manage_notification_campaigns');
  select * into c from public.notification_campaigns where campaign_key = p_campaign_key for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  v_ok := case
    when c.status = 'approved'  and p_status in ('active', 'cancelled') then true
    when c.status = 'active'    and p_status in ('paused', 'completed', 'cancelled') then true
    when c.status = 'paused'    and p_status in ('active', 'cancelled', 'completed') then true
    when c.status in ('completed', 'cancelled', 'rejected') and p_status = 'archived' then true
    else false end;
  if not v_ok then raise exception 'invalid_transition' using errcode = '22023'; end if;
  if p_status = 'active' and not exists (
      select 1 from public.notification_templates t
      where t.campaign_key = p_campaign_key and t.status = 'approved') then
    raise exception 'no_approved_template' using errcode = '22023';
  end if;
  update public.notification_campaigns set status = p_status, updated_at = now()
  where campaign_key = p_campaign_key;
  perform public.console_audit_internal(v_role, 'notification.campaign.' || p_status, 'notification_campaign', p_campaign_key,
    'success', jsonb_build_object('from', c.status));
  return p_status;
end;
$$;

create function public.console_notification_set_control(
  p_key text,
  p_enabled boolean,
  p_limit integer default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  v_role := public.console_assert('manage_notification_controls');
  update public.notification_controls
    set enabled = p_enabled,
        limit_value = coalesce(p_limit, limit_value),
        updated_by = auth.uid(), updated_at = now()
  where key = p_key;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.console_audit_internal(v_role, 'notification.control.set', 'notification_control', p_key,
    'success', jsonb_build_object('enabled', p_enabled, 'limit', p_limit));
  return case when p_enabled then 'enabled' else 'disabled' end;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'console_notification_overview(integer)',
    'console_notification_campaigns()',
    'console_notification_templates(text)',
    'console_notification_template_save(text,text,text,text,text,text,text,boolean,text)',
    'console_notification_template_submit(uuid)',
    'console_notification_template_decide(uuid,text,boolean)',
    'console_notification_campaign_save(text,text,text,text,integer,text[],text,integer,integer)',
    'console_notification_campaign_submit(text)',
    'console_notification_campaign_decide(text,text)',
    'console_notification_campaign_set_status(text,text)',
    'console_notification_set_control(text,boolean,integer)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

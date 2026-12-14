-- Notification approvals: close the second-person gap.
--
-- Approval only refused the recorded author. Seeded campaigns and templates
-- have no author, so one Owner could submit and approve them alone. Now the
-- submitter of a template, and everyone who edited or submitted a campaign,
-- is refused as well. Signatures, permissions and grants are unchanged.

alter table public.notification_templates
  add column submitted_by uuid references auth.users (id) on delete set null;
alter table public.notification_campaigns
  add column contributors uuid[] not null default '{}'::uuid[];

-- Anything submitted before this change has no recorded submitter, so it
-- goes back to draft and is submitted again.
update public.notification_templates set status = 'draft' where status = 'pending_approval';
update public.notification_campaigns set status = 'draft', updated_at = now() where status = 'pending_approval';

-- Backstop for any path that does not go through the console functions.
alter table public.notification_templates add constraint notification_templates_approver_not_submitter
  check (approved_by is null or submitted_by is null or approved_by <> submitted_by);
alter table public.notification_campaigns add constraint notification_campaigns_approver_not_contributor
  check (approved_by is null or not (approved_by = any (contributors)));

create or replace function public.console_notification_template_submit(p_id uuid)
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
  update public.notification_templates set status = 'pending_approval', submitted_by = auth.uid() where id = p_id;
  perform public.console_audit_internal(v_role, 'notification.template.submitted', 'notification_template', p_id::text);
  return 'pending_approval';
end;
$$;

create or replace function public.console_notification_template_decide(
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
  if t.created_by = auth.uid() or t.submitted_by = auth.uid() then raise exception 'separation_of_duties' using errcode = '42501'; end if;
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

create or replace function public.console_notification_campaign_save(
  p_campaign_key text,
  p_series text,
  p_name text,
  p_objective text default null,
  p_min_account_age_days integer default 0,
  p_locales text[] default array['en']::text[],
  p_requires_capability text default null,
  p_weekly_cap integer default 1,
  p_cooldown_hours integer default 72,
  p_audience text default 'everyone'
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
      cooldown_hours = p_cooldown_hours, audience = coalesce(p_audience, 'everyone'), updated_at = now(),
      contributors = array_append(array_remove(contributors, auth.uid()), auth.uid())
    where campaign_key = p_campaign_key;
  else
    insert into public.notification_campaigns
      (campaign_key, series, name, objective, min_account_age_days, locales,
       requires_capability, weekly_cap, cooldown_hours, audience, created_by)
    values
      (p_campaign_key, p_series, p_name, p_objective, p_min_account_age_days, p_locales,
       p_requires_capability, p_weekly_cap, p_cooldown_hours, coalesce(p_audience, 'everyone'), auth.uid());
  end if;
  perform public.console_audit_internal(v_role, 'notification.campaign.saved', 'notification_campaign', p_campaign_key);
  return 'draft';
end;
$$;

create or replace function public.console_notification_campaign_submit(p_campaign_key text)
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
  update public.notification_campaigns set status = 'pending_approval', updated_at = now(),
      contributors = array_append(array_remove(contributors, auth.uid()), auth.uid())
  where campaign_key = p_campaign_key;
  perform public.console_audit_internal(v_role, 'notification.campaign.submitted', 'notification_campaign', p_campaign_key);
  return 'pending_approval';
end;
$$;

create or replace function public.console_notification_campaign_decide(p_campaign_key text, p_decision text)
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
  if c.created_by = auth.uid() or auth.uid() = any (c.contributors) then raise exception 'separation_of_duties' using errcode = '42501'; end if;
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

create or replace function public.console_notification_templates(p_campaign_key text default null)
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
      -- true when this person may not decide on it: author or submitter
      'created_by_me', coalesce(t.created_by = auth.uid(), false) or coalesce(t.submitted_by = auth.uid(), false)
    ) order by t.campaign_key, t.template_key, t.locale, t.version desc)
    from public.notification_templates t
    where p_campaign_key is null or t.campaign_key = p_campaign_key), '[]'::jsonb);
end;
$$;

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
      -- true when this person may not decide on it: author, editor or submitter
      'created_by_me', coalesce(c.created_by = auth.uid(), false) or auth.uid() = any (c.contributors),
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

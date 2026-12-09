-- OneLedger notifications, phase 3: spending-change insight + editable audience.
--
-- DECISION (recorded here and in docs/notifications/architecture.md): a
-- "spending is up" nudge is sent only when ALL of these hold for the person's own
-- personal Space, using successful outgoing transactions:
--   * the last 7 days total at least 30% above the average of the previous four
--     7-day windows (days 8-35), AND at least RWF 10,000 above it;
--   * at least 3 of those 4 earlier windows had spending, and at least 10
--     transactions exist in the 35 days (no alerts off thin data);
--   * the usual campaign gate passes (opt-in, quiet hours, window, caps, cooldown).
-- It is an optional, supportive insight: no judgement, no amounts in the copy,
-- never Fold. It only runs as a campaign an owner has approved and turned on.
-- Decreases are not announced. Thresholds are constants in this function.

alter table public.notification_campaigns drop constraint notification_campaigns_audience_check;
alter table public.notification_campaigns add constraint notification_campaigns_audience_check
  check (audience in ('everyone', 'not_activated', 'inactive_14d', 'inactive_30d', 'spending_up'));

create or replace function public.notification_user_in_audience(
  p_user_id uuid,
  p_audience text,
  p_now timestamptz default now()
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_last timestamptz;
  v_ws uuid;
  v_recent numeric;
  v_prior numeric;
  v_weeks_with_spend integer;
  v_count integer;
begin
  if p_audience is null or p_audience = 'everyone' then
    return true;
  end if;
  if p_audience = 'not_activated' then
    return not exists (
      select 1
      from public.workspaces w
      join public.transactions t on t.workspace_id = w.id
      where w.kind = 'personal' and w.created_by = p_user_id);
  end if;
  if p_audience in ('inactive_14d', 'inactive_30d') then
    select coalesce(u.last_sign_in_at, u.created_at) into v_last from auth.users u where u.id = p_user_id;
    if v_last is null then
      return false;
    end if;
    return v_last <= p_now - make_interval(days => case p_audience when 'inactive_14d' then 14 else 30 end);
  end if;
  if p_audience = 'spending_up' then
    select w.id into v_ws from public.workspaces w
    where w.kind = 'personal' and w.created_by = p_user_id limit 1;
    if v_ws is null then
      return false;
    end if;
    select
      coalesce(sum(t.amount_rwf) filter (where t.occurred_at > p_now - interval '7 days'), 0),
      coalesce(sum(t.amount_rwf) filter (where t.occurred_at <= p_now - interval '7 days'), 0),
      count(distinct ((extract(epoch from (p_now - t.occurred_at)) / 604800)::integer))
        filter (where t.occurred_at <= p_now - interval '7 days'),
      count(*)
    into v_recent, v_prior, v_weeks_with_spend, v_count
    from public.transactions t
    where t.workspace_id = v_ws and t.direction = 'out' and t.status = 'success'
      and t.occurred_at > p_now - interval '35 days' and t.occurred_at <= p_now;
    if v_count < 10 or v_weeks_with_spend < 3 then
      return false;
    end if;
    return v_recent >= (v_prior / 4.0) * 1.3 and v_recent - (v_prior / 4.0) >= 10000;
  end if;
  return false;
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


drop function public.console_notification_campaign_save(text, text, text, text, integer, text[], text, integer, integer);
create function public.console_notification_campaign_save(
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
      cooldown_hours = p_cooldown_hours, audience = coalesce(p_audience, 'everyone'), updated_at = now()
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


do $$
declare f text;
begin
  foreach f in array array[
    'console_notification_campaigns()',
    'console_notification_campaign_save(text,text,text,text,integer,text[],text,integer,integer,text)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Draft campaign. Calm, supportive, no amounts, no Fold.
insert into public.notification_campaigns
  (campaign_key, series, name, objective, audience, min_account_age_days, locales, weekly_cap, cooldown_hours)
values
  ('spending_changes', 'financial_awareness', 'Spending check-in',
   'Quietly point out when this week''s spending is clearly above the recent norm, so the person can look at where it went.',
   'spending_up', 30, array['en'], 1, 336);

insert into public.notification_templates
  (template_key, locale, campaign_key, title, body, destination, style, fold_voiced, translation_reviewed)
values
  ('sc_higher_week', 'en', 'spending_changes', 'A higher week than usual', 'Your spending this week is above your recent weeks. Want to see where it went?', 'insights', 'supportive', false, false),
  ('sc_take_a_look', 'en', 'spending_changes', 'Take a quick look?', 'This week''s spending looks higher than usual. Your insights show the details.', 'insights', 'informative', false, false);

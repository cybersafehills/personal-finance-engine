-- OneLedger notifications, phase 2: audience targeting and a report-ready producer.
--
--  1. notification_campaigns.audience: a CLOSED set (no free-form query).
--       everyone | not_activated | inactive_14d | inactive_30d
--  2. notification_user_in_audience(): evaluates the audience from facts the
--     user already gave OneLedger (their own workspace's data, their own
--     sign-in time). No device permissions, no USSD/SMS observation.
--  3. run_engagement_campaign re-issued (same signature) with the audience filter.
--  4. report.ready event + notify_statement_ready (generating -> ready only).
--  5. Seed DRAFT campaigns: first_steps (activation), we_miss_you (reengagement).
--     Nothing here is approved or active; it ships dark.

alter table public.notification_campaigns
  add column audience text not null default 'everyone'
    check (audience in ('everyone', 'not_activated', 'inactive_14d', 'inactive_30d'));

create function public.notification_user_in_audience(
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
begin
  if p_audience is null or p_audience = 'everyone' then
    return true;
  end if;
  if p_audience = 'not_activated' then
    -- No transaction yet in the user's own personal workspace.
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
  return false;
end;
$$;
revoke all on function public.notification_user_in_audience(uuid, text, timestamptz) from public;
grant execute on function public.notification_user_in_audience(uuid, text, timestamptz) to service_role;

create or replace function public.run_engagement_campaign(
  p_campaign_key text,
  p_limit integer default 200,
  p_after_user uuid default null,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.notification_campaigns;
  e public.notification_experiments;
  v_user uuid;
  v_locale text;
  v_template text;
  v_variant text;
  v_result text;
  v_sent integer := 0;
  v_seen integer := 0;
  v_reasons jsonb := '{}'::jsonb;
  v_last uuid := null;
begin
  select * into c from public.notification_campaigns where campaign_key = p_campaign_key;
  if not found or c.status <> 'active' then
    return jsonb_build_object('sent', 0, 'seen', 0, 'reasons', jsonb_build_object('campaign_inactive', 1), 'last_user_id', null);
  end if;
  select * into e from public.notification_experiments
  where campaign_key = p_campaign_key and status = 'running' limit 1;

  for v_user in
    select p.id
    from public.profiles p
    left join public.user_notification_settings s on s.user_id = p.id
    where p.created_at <= p_now - make_interval(days => c.min_account_age_days)
      and coalesce(s.engagement_enabled, true)
      and (p_after_user is null or p.id > p_after_user)
      and public.notification_user_in_audience(p.id, c.audience, p_now)
    order by p.id
    limit greatest(1, least(coalesce(p_limit, 200), 1000))
  loop
    v_seen := v_seen + 1;
    v_last := v_user;
    v_template := null;

    if e.experiment_key is not null then
      v_variant := public.notification_assign_variant(e.experiment_key, v_user);
      if v_variant = 'control' then
        insert into public.notification_suppressions (user_id, campaign_key, reason)
        values (v_user, p_campaign_key, 'experiment_control');
        v_reasons := jsonb_set(v_reasons, '{experiment_control}',
          to_jsonb(coalesce((v_reasons ->> 'experiment_control')::int, 0) + 1));
        continue;
      end if;
      v_template := v_variant;
    else
      select coalesce(locale, 'en') into v_locale from public.profiles where id = v_user;
      if not (coalesce(v_locale, 'en') = any (c.locales)) then v_locale := 'en'; end if;
      -- Rotation: the approved template this user has not had this quarter,
      -- in a stable per-user order.
      select t.template_key into v_template
      from (select distinct template_key from public.notification_templates
            where campaign_key = p_campaign_key and status = 'approved'
              and locale in (coalesce(v_locale, 'en'), 'en')) t
      where not exists (
        select 1 from public.notifications n
        where n.user_id = v_user and n.channel = 'in_app'
          and n.dedupe_key = 'eng:' || p_campaign_key || ':' || t.template_key || ':' ||
              to_char(date_trunc('quarter', p_now), 'YYYY"Q"Q'))
      order by hashtextextended(v_user::text || t.template_key, 0)
      limit 1;
    end if;

    if v_template is null then
      v_reasons := jsonb_set(v_reasons, '{no_template}',
        to_jsonb(coalesce((v_reasons ->> 'no_template')::int, 0) + 1));
      continue;
    end if;

    v_result := public.send_engagement_notification(v_user, p_campaign_key, v_template, '{}'::jsonb, p_now);
    if v_result = 'sent' then
      v_sent := v_sent + 1;
    else
      v_reasons := jsonb_set(v_reasons, array[v_result],
        to_jsonb(coalesce((v_reasons ->> v_result)::int, 0) + 1));
    end if;
  end loop;

  return jsonb_build_object(
    'sent', v_sent, 'seen', v_seen, 'reasons', v_reasons,
    'last_user_id', case when v_seen >= greatest(1, least(coalesce(p_limit, 200), 1000)) then v_last else null end);
end;
$$;
revoke all on function public.run_engagement_campaign(text, integer, uuid, timestamptz) from public;
grant execute on function public.run_engagement_campaign(text, integer, uuid, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- report.ready: a statement finishes generating. Transactional (not an
-- engagement campaign): recipient is the person who asked for it.
-- ---------------------------------------------------------------------------
create or replace function public.notification_event_catalog()
returns table (
  event_key text,
  label text,
  default_in_app boolean,
  default_email boolean,
  security_notable boolean
)
language sql
stable
as $$
  select *
  from (
    values
      ('transaction.large',       'Large transactions',           true,  false, false),
      ('budget.threshold_75',     'A budget reaches 75%',         false, false, false),
      ('budget.threshold_90',     'A budget reaches 90%',         true,  false, false),
      ('budget.exceeded',         'A budget is exceeded',         true,  true,  false),
      ('goal.contribution',       'A goal contribution is added', true,  false, false),
      ('goal.milestone',          'A savings goal reaches a milestone', true, false, false),
      ('member.joined',           'A member joins',               true,  true,  true),
      ('member.removed',          'A member is removed',          true,  true,  true),
      ('owner.transferred',       'Ownership is transferred',     true,  true,  true),
      ('source.sharing_changed',  'An account''s sharing changes', true, true,  true),
      ('report.weekly',           'Weekly summary',               false, true,  false),
      ('report.monthly',          'Monthly report',               false, true,  false),
      ('report.daily',            'Daily summary',                false, false, false),
      ('report.ready',            'A requested statement is ready', true, false, false),
      ('insight.forecast_update', 'Forecast & spending insights', true,  false, false),
      ('payment_request.activity', 'Payment request updates', true, false, false),
      ('referral.activity', 'Referral review updates', true, false, false)
  ) as c(event_key, label, default_in_app, default_email, security_notable);
$$;

create or replace function public.notification_default_enabled(
  p_event_key text,
  p_channel text
)
returns boolean
language sql
immutable
as $$
  select case
    when public.notification_event_is_security_notable(p_event_key) then true
    when p_channel = 'in_app' then p_event_key in (
      'transaction.large', 'budget.threshold_90', 'budget.exceeded',
      'goal.contribution', 'goal.milestone', 'report.ready', 'insight.forecast_update',
      'payment_request.activity', 'referral.activity'
    )
    when p_channel = 'email' then p_event_key in (
      'budget.exceeded', 'report.weekly', 'report.monthly'
    )
    else false
  end;
$$;

create function public.notify_statement_ready()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.created_by is null then
    return null;
  end if;
  perform public.enqueue_notification_once(
    new.workspace_id, array[new.created_by], 'report.ready',
    'Your statement is ready',
    'The statement you requested has finished generating.',
    'statement', new.id, 'statement:' || new.id::text || ':ready',
    '{}'::jsonb, 'reports');
  return null;
end;
$$;
revoke all on function public.notify_statement_ready() from public, anon, authenticated;

create trigger notify_statement_ready
  after update of status on public.statements
  for each row
  when (old.status in ('preparing', 'generating') and new.status = 'ready')
  execute function public.notify_statement_ready();

-- ---------------------------------------------------------------------------
-- Draft campaigns. Calm tone: no Fold voice, no urgency, no guilt.
-- ---------------------------------------------------------------------------
insert into public.notification_campaigns
  (campaign_key, series, name, objective, audience, min_account_age_days, locales, weekly_cap, cooldown_hours)
values
  ('first_steps', 'activation', 'First steps',
   'Help new people get their first transaction into OneLedger.', 'not_activated', 2, array['en'], 1, 168),
  ('we_miss_you', 'reengagement', 'A gentle check-in',
   'Invite people who have not opened OneLedger for a while to take a quick look. Never guilt-based.', 'inactive_14d', 14, array['en'], 1, 336);

insert into public.notification_templates
  (template_key, locale, campaign_key, title, body, destination, style, fold_voiced, translation_reviewed)
values
  ('fs_connect', 'en', 'first_steps', 'Ready to see your money clearly?', 'Add your first transaction and OneLedger starts organising it for you.', 'transactions', 'supportive', false, false),
  ('fs_goal', 'en', 'first_steps', 'Start with one small goal', 'A savings goal takes a minute to set up and makes progress easy to see.', 'goals', 'supportive', false, false),
  ('wm_quick_look', 'en', 'we_miss_you', 'A quick look at your money', 'Your overview is up to date whenever you want it.', 'overview', 'informative', false, false),
  ('wm_whats_new', 'en', 'we_miss_you', 'Anything new this week?', 'Open OneLedger to see how things stand.', 'overview', 'informative', false, false);


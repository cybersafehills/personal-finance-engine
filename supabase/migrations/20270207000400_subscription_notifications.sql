-- OneLedger notifications, phase 3: trial and subscription notifications.
--
-- The billing STRUCTURE is known (plans, prices, ADR 0015, workspace_plans with
-- trial_ends_at) even though no billing provider is connected. So:
--
--   * Trial notices are driven by a FACT that already exists
--     (workspace_plans.trial_ends_at): 7 / 3 / 1 days before, and once after.
--   * Everything else (renewal, payment failure, cancellation, price change) is
--     produced by notify_subscription_event(), a service_role function a future
--     billing integration calls. Nothing here charges, renews or grants access.
--
-- Rules (the content guide's, enforced in code):
--   * Transactional, never a campaign: no Fold, no playful tone, no urgency or
--     guilt, no amounts. Text is fixed in this file, not editable in the console.
--   * Recipients are the Space's active OWNERS (the billing contact, ADR 0015).
--   * Idempotent per (user, dedupe key, channel).
--   * Ships dark: the 'subscription_notifications' control is OFF.
--   * A plan never gates a user's data, export, deletion or security; the copy
--     says so for a trial ending.

insert into public.notification_controls (key, enabled, limit_value, note) values
  ('subscription_notifications', false, null, 'Allows trial and subscription notices (trial ending/ended, plan changed, and billing events pushed by a future billing integration). Off = none are created.');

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
      ('subscription.trial',      'Your trial is ending or has ended', true, false, false),
      ('subscription.billing',    'Your plan, renewal or payment', true, true, false),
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
      'goal.contribution', 'goal.milestone', 'report.ready', 'subscription.trial', 'subscription.billing',
      'insight.forecast_update',
      'payment_request.activity', 'referral.activity'
    )
    when p_channel = 'email' then p_event_key in (
      'budget.exceeded', 'report.weekly', 'report.monthly', 'subscription.billing'
    )
    else false
  end;
$$;


create function public.subscription_plan_label(p_plan text)
returns text
language sql
immutable
as $$
  select case p_plan
    when 'free' then 'Free'
    when 'personal_plus' then 'Personal Plus'
    when 'household' then 'Household'
    when 'business' then 'Business'
    else null end;
$$;

-- Billing events a billing integration may report. params: {"plan_label": "...", "date": "YYYY-MM-DD"}.
create function public.notify_subscription_event(
  p_workspace_id uuid,
  p_kind text,
  p_reference text,
  p_params jsonb default '{}'::jsonb
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owners uuid[];
  v_label text := nullif(btrim(regexp_replace(coalesce(p_params ->> 'plan_label', ''), '[<>{}\x01-\x1f]', '', 'g')), '');
  v_date text := p_params ->> 'date';
  v_event text := 'subscription.billing';
  v_title text;
  v_body text;
  v_plan text;
begin
  if not public.notification_control_enabled('subscription_notifications') then
    return 0;
  end if;
  if p_reference is null or btrim(p_reference) = '' then
    raise exception 'reference_required' using errcode = '22023';
  end if;
  if v_date is not null and v_date !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'invalid_date' using errcode = '22023';
  end if;
  v_label := left(coalesce(v_label, 'plan'), 40);

  select coalesce(array_agg(m.user_id), array[]::uuid[]) into v_owners
  from public.workspace_memberships m
  where m.workspace_id = p_workspace_id and m.status = 'active' and m.role = 'owner';
  if cardinality(v_owners) = 0 then
    return 0;
  end if;

  case p_kind
    when 'trial_ending_7', 'trial_ending_3', 'trial_ending_1' then
      v_event := 'subscription.trial';
      v_title := case p_kind
        when 'trial_ending_1' then 'Your trial ends tomorrow'
        when 'trial_ending_3' then 'Your trial ends in 3 days'
        else 'Your trial ends in 7 days' end;
      v_body := 'Your ' || v_label || ' trial ends' || coalesce(' on ' || v_date, '')
        || '. Your data, exports and security settings are not affected. You can choose a plan any time in Billing & Plan.';
    when 'trial_ended' then
      v_event := 'subscription.trial';
      v_title := 'Your trial has ended';
      v_body := 'Your data, exports and security settings are unchanged. You can choose a plan any time in Billing & Plan.';
    when 'renewal_upcoming' then
      v_title := 'Your plan renews soon';
      v_body := 'Your ' || v_label || ' plan renews' || coalesce(' on ' || v_date, ' soon') || '. You can review it in Billing & Plan.';
    when 'renewal_succeeded' then
      v_title := 'Your plan was renewed';
      v_body := 'Your ' || v_label || ' plan is active' || coalesce(' until ' || v_date, '') || '.';
    when 'payment_failed' then
      v_title := 'We couldn''t process your payment';
      v_body := 'Your ' || v_label || ' plan payment didn''t go through. Please check your payment details in Billing & Plan.';
    when 'subscription_cancelled' then
      v_title := 'Your plan was cancelled';
      v_body := 'Your ' || v_label || ' plan was cancelled' || coalesce('. It stays active until ' || v_date, '') || '. Your data is unchanged.';
    when 'plan_changed' then
      v_title := 'Your plan changed';
      v_body := 'Your Space is now on the ' || v_label || ' plan.';
    when 'price_change' then
      v_title := 'A price change for your plan';
      v_body := 'The price of your ' || v_label || ' plan changes' || coalesce(' on ' || v_date, '') || '. Details are in Billing & Plan.';
    else
      raise exception 'unknown_subscription_event' using errcode = '22023';
  end case;

  return public.enqueue_notification_once(
    p_workspace_id, v_owners, v_event, v_title, v_body, 'workspace_plan', p_workspace_id,
    'sub:' || p_workspace_id::text || ':' || p_kind || ':' || left(btrim(p_reference), 60),
    jsonb_build_object('kind', p_kind), 'subscription');
end;
$$;
revoke all on function public.notify_subscription_event(uuid, text, text, jsonb) from public;
grant execute on function public.notify_subscription_event(uuid, text, text, jsonb) to service_role;

-- Daily scan of the existing trial fact. Safe to run repeatedly.
create function public.run_trial_notifications(p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_days integer;
  v_kind text;
  v_ending integer := 0;
  v_ended integer := 0;
begin
  if not public.notification_control_enabled('subscription_notifications') then
    return jsonb_build_object('skipped', 'subscription_notifications_disabled');
  end if;
  for r in
    select workspace_id, plan, trial_ends_at
    from public.workspace_plans
    where trial_ends_at is not null
      and trial_ends_at > p_now - interval '3 days'
      and trial_ends_at <= p_now + interval '7 days'
  loop
    if r.trial_ends_at > p_now then
      v_days := ceil(extract(epoch from (r.trial_ends_at - p_now)) / 86400.0)::integer;
      v_kind := case when v_days <= 1 then 'trial_ending_1' when v_days <= 3 then 'trial_ending_3' else 'trial_ending_7' end;
      v_ending := v_ending + public.notify_subscription_event(r.workspace_id, v_kind, to_char(r.trial_ends_at, 'YYYY-MM-DD'),
        jsonb_build_object('plan_label', public.subscription_plan_label(r.plan), 'date', to_char(r.trial_ends_at, 'YYYY-MM-DD')));
    else
      v_ended := v_ended + public.notify_subscription_event(r.workspace_id, 'trial_ended', to_char(r.trial_ends_at, 'YYYY-MM-DD'), '{}'::jsonb);
    end if;
  end loop;
  return jsonb_build_object('ending', v_ending, 'ended', v_ended);
end;
$$;
revoke all on function public.run_trial_notifications(timestamptz) from public;
grant execute on function public.run_trial_notifications(timestamptz) to service_role;

-- A plan change made by an admin/system/billing tells the owner. (The insert that
-- creates the default 'free' row does not fire this.)
create function public.notify_plan_changed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.notify_subscription_event(
    new.workspace_id, 'plan_changed', to_char(now(), 'YYYYMMDDHH24MISS') || ':' || new.plan,
    jsonb_build_object('plan_label', public.subscription_plan_label(new.plan)));
  return null;
end;
$$;
revoke all on function public.notify_plan_changed() from public, anon, authenticated;

create trigger notify_plan_changed
  after update of plan on public.workspace_plans
  for each row
  when (old.plan is distinct from new.plan)
  execute function public.notify_plan_changed();

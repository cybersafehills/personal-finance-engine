-- Recurring payment reminders (follows 20270320000000_recurring_payments.sql).
--
-- A recurring payment that is coming up, or due today, puts one alert in the
-- inbox of the person who set it up: "Rent is due tomorrow", then "Rent is due
-- today". It rides the existing alert pipeline (enqueue_notification_once and
-- should_notify), so it shows on the web bell and the phone's inbox today, and
-- reaches the lock screen through push the day push is switched on, with no
-- further change here. OneLedger still never pays: the alert opens the
-- Recurring page, where "Pay now" prepares the payment and the person sends it.
--
-- WHO GETS IT: the person who created the payment, if they are still an
-- active member who can act on it (owner/admin/member); otherwise the Space's
-- active owners. Never every member: a household's viewers are not nagged
-- about bills that are not theirs.
--
-- DARK: the producer below runs only when called. The web cron route
-- /api/cron/recurring-reminders calls it only while RECURRING_PAYMENTS_ENABLED
-- is "true", passing RECURRING_PAYMENTS_WORKSPACE_ALLOWLIST, and the schedule
-- itself is a separate, hand-run step (supabase/scheduling/activate_recurring_reminders.sql).
--
-- NO AMOUNTS in an alert's title or body, and `recurring.` joins the topics a
-- "standard" lock screen keeps generic (notification_push_text below), since
-- the name a person gives a payment ("Rent", "Loan to Eric") can be private.
--
-- ROLLBACK: drop function public.run_recurring_payment_reminders(timestamptz, uuid[]);
--           re-issue notification_event_catalog / notification_default_enabled
--           from 20270306000000 and notification_push_text from 20270207000000;
--           update public.recurring_payments set reminder_days_before = 1 where reminder_days_before is null;
--           alter table public.recurring_payments alter column reminder_days_before set not null;

-- "Don't remind me": a payment can be kept for planning without alerts.
alter table public.recurring_payments alter column reminder_days_before drop not null;
comment on column public.recurring_payments.reminder_days_before is
  'Days before the due date to send the first reminder (0 = on the day only); null = no reminders.';

-- ---------------------------------------------------------------------------
-- Register the event (both functions re-issued from 20270306000000 with every
-- existing key kept; an unregistered key writes nothing).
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
      ('subscription.trial',      'Your trial is ending or has ended', true, false, false),
      ('subscription.billing',    'Your plan, renewal or payment', true, true, false),
      ('insight.forecast_update', 'Forecast & spending insights', true,  false, false),
      ('payment_request.activity', 'Payment request updates', true, false, false),
      ('referral.activity', 'Referral review updates', true, false, false),
      ('support.update', 'Support replies and request updates', true, false, false),
      ('recurring.due', 'Recurring payments coming up or due', true, false, false)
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
      'payment_request.activity', 'referral.activity', 'support.update',
      'recurring.due'
    )
    when p_channel = 'email' then p_event_key in (
      'budget.exceeded', 'report.weekly', 'report.monthly', 'subscription.billing'
    )
    else false
  end;
$$;

-- Re-issued from 20270207000000 with `recurring` added to the financial topics.
create or replace function public.notification_push_text(
  p_mode text,
  p_event_key text,
  p_push_safe boolean,
  p_title text,
  p_body text
)
returns table (title text, body text)
language plpgsql
immutable
as $$
declare
  v_financial boolean := p_event_key ~ '^(transaction|payment_request|insight|budget|goal|report|referral|recurring)\.';
begin
  if p_mode = 'detailed' or p_push_safe
     or (p_mode = 'standard' and not v_financial) then
    return query select p_title, p_body;
  elsif public.notification_event_is_security_notable(p_event_key) then
    return query select 'OneLedger'::text, 'You have a security update. Open OneLedger to review it.'::text;
  else
    return query select 'OneLedger'::text, 'You have a new notification.'::text;
  end if;
end;
$$;
revoke all on function public.notification_push_text(text, text, boolean, text, text) from public;

-- ---------------------------------------------------------------------------
-- The producer
-- ---------------------------------------------------------------------------
-- Two alerts per occurrence at most, each sent once (the dedupe key is the
-- payment, its due date and the stage):
--   ahead - from `reminder_days_before` days before the due date until the day before
--           (skipped when reminders are "on the day");
--   due   - on the due date, or up to two days late if a tick was missed.
-- Anything older is left alone: a missed week of ticks never sends a pile of
-- stale alerts. Paused, ended and "don't remind me" payments get nothing.
-- "Today" is Kigali's date. p_now is a parameter so the tests can pin it.
create function public.run_recurring_payment_reminders(
  p_now timestamptz default now(),
  p_workspaces uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (p_now at time zone 'Africa/Kigali')::date;
  r record;
  v_days integer;
  v_stage text;
  v_title text;
  v_body text;
  v_users uuid[];
  v_sent integer := 0;
  v_checked integer := 0;
begin
  for r in
    select rp.id, rp.workspace_id, rp.name, rp.direction, rp.next_due_date,
           rp.reminder_days_before, rp.created_by
    from public.recurring_payments rp
    where rp.status = 'active'
      and rp.reminder_days_before is not null
      and rp.next_due_date between v_today - 2 and v_today + rp.reminder_days_before
      and (p_workspaces is null or rp.workspace_id = any(p_workspaces))
  loop
    v_checked := v_checked + 1;
    v_days := r.next_due_date - v_today;
    v_stage := case when v_days > 0 then 'ahead' else 'due' end;

    if r.direction = 'in' then
      v_title := case
        when v_days > 1 then format('%s is expected in %s days', r.name, v_days)
        when v_days = 1 then format('%s is expected tomorrow', r.name)
        when v_days = 0 then format('%s is expected today', r.name)
        else format('%s was expected %s', r.name, case when v_days = -1 then 'yesterday' else -v_days || ' days ago' end)
      end;
      v_body := 'Mark it received in OneLedger once it arrives.';
    else
      v_title := case
        when v_days > 1 then format('%s is due in %s days', r.name, v_days)
        when v_days = 1 then format('%s is due tomorrow', r.name)
        when v_days = 0 then format('%s is due today', r.name)
        else format('%s was due %s', r.name, case when v_days = -1 then 'yesterday' else -v_days || ' days ago' end)
      end;
      v_body := 'Open OneLedger to pay it now, or mark it paid.';
    end if;

    select array[m.user_id] into v_users
    from public.workspace_memberships m
    where m.workspace_id = r.workspace_id and m.user_id = r.created_by
      and m.status = 'active' and m.role in ('owner', 'admin', 'member');
    if v_users is null then
      select array_agg(m.user_id) into v_users
      from public.workspace_memberships m
      where m.workspace_id = r.workspace_id and m.status = 'active' and m.role = 'owner';
    end if;
    continue when v_users is null;

    v_sent := v_sent + public.enqueue_notification_once(
      r.workspace_id, v_users, 'recurring.due', v_title, v_body,
      'recurring_payment', r.id,
      'recurring:' || r.id || ':' || r.next_due_date || ':' || v_stage,
      jsonb_build_object('stage', v_stage, 'due_date', r.next_due_date),
      null
    );
  end loop;
  return jsonb_build_object('today', v_today, 'checked', v_checked, 'sent', v_sent);
end;
$$;

comment on function public.run_recurring_payment_reminders(timestamptz, uuid[]) is
  'Daily tick: inbox alerts for recurring payments coming up or due (recurring.due). Idempotent; service_role only; called by /api/cron/recurring-reminders while RECURRING_PAYMENTS_ENABLED is on.';

revoke all on function public.run_recurring_payment_reminders(timestamptz, uuid[]) from public, anon, authenticated;
grant execute on function public.run_recurring_payment_reminders(timestamptz, uuid[]) to service_role;

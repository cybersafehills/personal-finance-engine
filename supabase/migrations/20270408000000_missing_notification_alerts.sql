-- Alerts the catalog has always listed but nothing created:
--   transaction.large, goal.contribution, owner.transferred,
--   source.sharing_changed, report.daily, report.weekly, report.monthly.
--
-- Triggers, not edited RPCs, so every writer is covered (phone messages, the
-- raw-event worker, the app, the console). None of them may ever block the
-- change it reports on: each body swallows its own errors with a warning.
--
-- Wording carries no names, account labels or, for single payments, amounts.
-- owner.transferred and source.sharing_changed are security-notable, so their
-- text can appear on a lock screen in "Standard" mode.

-- ---------------------------------------------------------------------------
-- 1. Large payments
-- ---------------------------------------------------------------------------
-- The limit is each person's own "large transaction" report threshold
-- (report_preferences.alert_large_transaction_rwf), RWF 100,000 by default.
-- Skipped: imports and statements, anything older than a day (a new phone
-- sends its message history), suspected duplicates, and payments the recipient
-- typed in themselves.
create or replace function public.notify_large_transaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_users uuid[];
begin
  begin
    select kind into v_kind from public.workspaces where id = new.workspace_id;
    select array_agg(m.user_id) into v_users
    from public.workspace_memberships m
    left join public.report_preferences rp
      on rp.workspace_id = m.workspace_id and rp.user_id = m.user_id
    where m.workspace_id = new.workspace_id
      and m.status = 'active'
      and new.amount_rwf >= coalesce(rp.alert_large_transaction_rwf, 100000)
      and not (new.source = 'manual' and m.user_id is not distinct from new.record_created_by_user_id)
      -- In a household a member hears only about accounts they can see: their
      -- own and those shared with it. Same rule as can_view_source_in_space,
      -- which cannot be used here because there is no signed-in user.
      and (
        v_kind is distinct from 'household'
        or new.financial_source_id in (
          select public.visible_source_ids_for_user(m.workspace_id, m.user_id))
      );
    if v_users is null then
      return null;
    end if;
    perform public.enqueue_notification_once(
      new.workspace_id, v_users, 'transaction.large',
      case when new.direction = 'in' then 'Large payment received' else 'Large payment sent' end,
      'It is at or above your large payment limit. Open it to see the details.',
      'transaction', new.id, 'txn:' || new.id::text || ':large');
  exception when others then
    raise warning 'notify_large_transaction skipped for %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.notify_large_transaction() from public, anon, authenticated;

create trigger notify_large_transaction_insert
  after insert on public.transactions
  for each row
  when (new.status = 'success' and new.settlement_state = 'settled'
    and new.dedupe_state = 'unique' and new.currency = 'RWF'
    and new.direction in ('in', 'out') and new.workspace_id is not null
    and new.import_batch_id is null and new.source not in ('statement', 'import')
    and new.occurred_at > now() - interval '24 hours')
  execute function public.notify_large_transaction();

create trigger notify_large_transaction_settled
  after update of status, settlement_state on public.transactions
  for each row
  when ((old.status, old.settlement_state) is distinct from (new.status, new.settlement_state)
    and new.status = 'success' and new.settlement_state = 'settled'
    and new.dedupe_state = 'unique' and new.currency = 'RWF'
    and new.direction in ('in', 'out') and new.workspace_id is not null
    and new.import_batch_id is null and new.source not in ('statement', 'import')
    and new.occurred_at > now() - interval '24 hours')
  execute function public.notify_large_transaction();

-- ---------------------------------------------------------------------------
-- 2. Someone else adds money to a goal you share
-- ---------------------------------------------------------------------------
-- The person who added it is never told, so a personal goal is silent. The
-- trigger name sorts after refresh_goal_current_amount_on_change, which raises
-- goal.milestone: whoever just got that alert does not also get this one.
create or replace function public.notify_goal_contribution()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_users uuid[];
begin
  begin
    select left(btrim(g.name), 60) into v_name
    from public.financial_goals g where g.id = new.goal_id and g.status <> 'archived';
    if not found then
      return null;
    end if;
    select array_agg(distinct r.u) into v_users
    from (
      select gp.user_id as u from public.goal_participants gp where gp.goal_id = new.goal_id
      union
      select g.created_by from public.financial_goals g where g.id = new.goal_id
    ) r
    where r.u is not null
      and r.u is distinct from new.created_by
      and not exists (
        select 1 from public.notifications n
        where n.user_id = r.u and n.event_key = 'goal.milestone'
          and n.resource_id = new.goal_id and n.created_at = now()
      );
    if v_users is null then
      return null;
    end if;
    perform public.enqueue_notification_once(
      new.workspace_id, v_users, 'goal.contribution', 'Goal contribution added',
      'Someone added money towards “' || v_name || '”.',
      'goal', new.goal_id, 'goal_contribution:' || new.id::text, '{}'::jsonb, 'goals');
  exception when others then
    raise warning 'notify_goal_contribution skipped for %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.notify_goal_contribution() from public, anon, authenticated;

create trigger zz_notify_goal_contribution
  after insert on public.goal_contributions
  for each row execute function public.notify_goal_contribution();

-- ---------------------------------------------------------------------------
-- 3. An Owner is added or removed (set_member_role is the only path today)
-- ---------------------------------------------------------------------------
create or replace function public.notify_owner_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    -- The person whose role changed, unless they did it themselves.
    perform public.enqueue_notification(
      new.workspace_id, array[new.user_id], auth.uid(), 'owner.transferred',
      case when new.role = 'owner' then 'You are now an Owner' else 'You are no longer an Owner' end,
      'Your role in a shared Space changed. Open OneLedger to review its members.',
      'workspace', new.workspace_id);
    -- Everyone else, except whoever made the change.
    perform public.enqueue_notification(
      new.workspace_id,
      coalesce((select array_agg(m.user_id) from public.workspace_memberships m
        where m.workspace_id = new.workspace_id and m.status = 'active' and m.user_id <> new.user_id),
        array[]::uuid[]),
      auth.uid(), 'owner.transferred', 'The Owners of a Space changed',
      case when new.role = 'owner' then 'A member was made an Owner of a Space you share.'
        else 'Someone is no longer an Owner of a Space you share.' end,
      'workspace', new.workspace_id);
  exception when others then
    raise warning 'notify_owner_change skipped for %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.notify_owner_change() from public, anon, authenticated;

create trigger notify_owner_change
  after update of role on public.workspace_memberships
  for each row
  when (new.status = 'active' and old.role is distinct from new.role
    and (old.role = 'owner' or new.role = 'owner'))
  execute function public.notify_owner_change();

-- ---------------------------------------------------------------------------
-- 4. What an account shares with a household changes
-- ---------------------------------------------------------------------------
create or replace function public.notify_source_sharing_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_owner uuid;
begin
  begin
    if tg_op = 'INSERT' then
      if new.status = 'active' then v_title := 'An account was shared with you'; end if;
    elsif new.status is distinct from old.status then
      v_title := case new.status
        when 'active' then case when old.status = 'paused'
          then 'Sharing of an account was turned back on' else 'An account was shared with you' end
        when 'paused' then 'Sharing of an account was paused'
        when 'revoked' then 'An account is no longer shared with you'
      end;
    elsif new.status = 'active' and new.visibility_mode is distinct from old.visibility_mode then
      v_title := 'What a shared account shows has changed';
    end if;
    if v_title is null then
      return null;
    end if;
    -- Only an account's owner can change its sharing, so they already know.
    select owner_user_id into v_owner from public.financial_sources where id = new.financial_source_id;
    perform public.enqueue_notification(
      new.workspace_id, null, v_owner, 'source.sharing_changed', v_title,
      'This is about a household Space you are in. Open OneLedger to review it.',
      'workspace', new.workspace_id);
  exception when others then
    raise warning 'notify_source_sharing_change skipped for %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.notify_source_sharing_change() from public, anon, authenticated;

create trigger notify_source_sharing_change
  after insert or update of status, visibility_mode on public.source_space_links
  for each row execute function public.notify_source_sharing_change();

-- ---------------------------------------------------------------------------
-- 5. A scheduled daily report is ready (only people who turned them on)
-- ---------------------------------------------------------------------------
create or replace function public.notify_daily_report_ready()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    if exists (
      select 1 from public.report_preferences rp
      where rp.workspace_id = new.workspace_id and rp.user_id = new.user_id and rp.daily_report_enabled
    ) then
      perform public.enqueue_notification_once(
        new.workspace_id, array[new.user_id], 'report.daily', 'Your daily report is ready',
        'See what came in and went out yesterday.',
        'report', new.id, 'report:' || new.id::text || ':ready', '{}'::jsonb, 'reports');
    end if;
  exception when others then
    raise warning 'notify_daily_report_ready skipped for %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.notify_daily_report_ready() from public, anon, authenticated;

create trigger notify_daily_report_ready
  after insert or update of status on public.report_runs
  for each row
  when (new.status = 'generated' and new.report_type = 'daily'
    and new.period_end > now() - interval '36 hours')
  execute function public.notify_daily_report_ready();

-- ---------------------------------------------------------------------------
-- 6. Weekly and monthly summaries
-- ---------------------------------------------------------------------------
-- /api/cron/period-summaries works out the totals with the same code as the
-- daily report and hands each person's own here. One per person, Space and period.
-- In the app only: the text has totals, and emailing those is opt-in.
create or replace function public.notify_period_summary(
  p_workspace_id uuid,
  p_user_id uuid,
  p_kind text,
  p_period_start date,
  p_title text,
  p_body text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows integer;
begin
  if p_kind is null or p_kind not in ('weekly', 'monthly') or p_user_id is null or p_period_start is null then
    raise exception 'invalid_summary' using errcode = '22023';
  end if;
  if not public.should_notify(p_workspace_id, p_user_id, 'report.' || p_kind, 'in_app') then
    return 0;
  end if;
  insert into public.notifications
    (workspace_id, user_id, event_key, channel, title, body, resource_type, metadata, dedupe_key, destination)
  values
    (p_workspace_id, p_user_id, 'report.' || p_kind, 'in_app', p_title, p_body, 'report', '{}'::jsonb,
     'summary:' || p_kind || ':' || p_workspace_id::text || ':' || p_period_start::text, 'reports')
  on conflict (user_id, dedupe_key, channel) where dedupe_key is not null do nothing;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
revoke all on function public.notify_period_summary(uuid, uuid, text, date, text, text) from public, anon, authenticated;
grant execute on function public.notify_period_summary(uuid, uuid, text, date, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Report alerts are on in the app by default (were email-only or off)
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
      ('report.weekly',           'Weekly summary',               true, true,  false),
      ('report.monthly',          'Monthly report',               true, true,  false),
      ('report.daily',            'Daily summary',                true, false, false),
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
      'goal.contribution', 'goal.milestone', 'report.ready',
      'report.daily', 'report.weekly', 'report.monthly', 'subscription.trial', 'subscription.billing',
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

-- ---------------------------------------------------------------------------
-- 8. Email rows queue even while email sending is off. Give them a shelf life,
--    so turning email on never sends weeks of old alerts at once.
-- ---------------------------------------------------------------------------
create or replace function public.claim_notification_emails(
  p_claim_token uuid,
  p_limit integer default 50,
  p_lease_seconds integer default 300
)
returns table (id uuid, email text, title text, body text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_claim_token is null then
    raise exception 'A claim token is required.';
  end if;

  return query
  with candidates as (
    select n.id
    from public.notifications n
    join auth.users u on u.id = n.user_id
    where n.channel = 'email'
      and n.delivered_at is null
      -- Never send old news: rows queued while email was off stay unsent.
      and n.created_at > now() - interval '3 days'
      and u.email is not null
      and (
        n.delivery_claim_token is null
        or n.delivery_claimed_at < now() - make_interval(
          secs => greatest(30, least(coalesce(p_lease_seconds, 300), 3600))
        )
      )
    order by n.created_at
    for update of n skip locked
    limit greatest(1, least(coalesce(p_limit, 50), 200))
  ), claimed as (
    update public.notifications n
    set delivery_claim_token = p_claim_token,
        delivery_claimed_at = now(),
        delivery_attempts = n.delivery_attempts + 1,
        last_delivery_error = null
    from candidates c
    where n.id = c.id
    returning n.id, n.user_id, n.title, n.body
  )
  select c.id, u.email::text, c.title, c.body
  from claimed c
  join auth.users u on u.id = c.user_id;
end;
$$;

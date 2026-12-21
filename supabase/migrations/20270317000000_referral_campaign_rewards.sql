-- Referral campaigns that count friends and award free premium time.
--
-- Builds on 20270202100100 (codes and attributions), which could never reward anyone.
--
-- HOW A REWARD IS PAID. Rewards are days of a paid plan for the person's own personal Space.
-- They live in public.referral_rewards, apart from billing AND apart from the Platform Owner's
-- platform_access_grants (20270316000000), because that table holds one active grant per Space and
-- each would otherwise overwrite the other. workspace_free_access() combines the two; the plan
-- resolver reads it. workspace_plans is never written, so rewards are never counted as revenue.
--
-- A reward is 'saved' until the Space has nothing equal or better, then gets a fixed window
-- (starts_at, ends_at). Windows follow one another, so two rewards never run at the same time.
-- Expiry is decided when the plan is read.
--
-- WHAT COUNTS. A friend counts once they have really used OneLedger: a number of transactions
-- recorded on a number of different days, inside a time limit set on the campaign. Checked when
-- either person opens the invite page, by staff, and by sweep_referrals() when that is scheduled
-- (supabase/scheduling/activate_referral_rewards.sql). Nothing is added to the transaction write path.
--
-- LOCK ORDER, everywhere: referral_campaigns, referral_attributions, workspace_plans.
--
-- ROLLBACK: restore workspace_effective_plan, workspace_plan_limit, get_space_plan and
--   refuse_purchase_of_granted_access from 20270316000000 and notify_financial_activity from
--   20270203000300 BEFORE dropping public.referral_rewards. Pausing the campaign in the console
--   stops new invitations without any rollback.

-- ---------------------------------------------------------------------------
-- 1. Campaign terms
-- ---------------------------------------------------------------------------
alter table public.referral_campaigns
  drop constraint referral_campaigns_reward_mode_check,
  add constraint referral_campaigns_reward_mode_check check (reward_mode in ('disabled', 'premium_days')),
  add column headline text check (headline is null or char_length(headline) between 1 and 60),
  add column message text check (message is null or char_length(message) between 1 and 200),
  add column reward_plan text check (reward_plan in ('personal_plus', 'household')),
  add column referrer_days integer not null default 0 check (referrer_days between 0 and 365),
  add column friend_days integer not null default 0 check (friend_days between 0 and 365),
  -- [{"friends": 3, "days": 30}], smallest first; validated in console_referral_campaign_save.
  add column milestones jsonb not null default '[]'::jsonb check (jsonb_typeof(milestones) = 'array'),
  add column qualify_transactions integer not null default 5 check (qualify_transactions between 1 and 100),
  add column qualify_active_days integer not null default 3 check (qualify_active_days between 1 and 30),
  add column qualify_within_days integer not null default 30 check (qualify_within_days between 1 and 180),
  add column claim_window_days integer not null default 14 check (claim_window_days between 1 and 90),
  add column max_rewards_per_referrer integer not null default 10 check (max_rewards_per_referrer between 1 and 1000),
  add column review_mode text not null default 'automatic' check (review_mode in ('automatic', 'manual')),
  -- Counts every friend who ever joined, so deleting an account never frees a place.
  add column joined_count integer not null default 0 check (joined_count >= 0),
  add column launched_at timestamptz,
  add column ended_at timestamptz,
  add constraint referral_campaign_reward_complete check (
    reward_mode = 'disabled' or (reward_plan is not null and referrer_days + friend_days > 0)),
  add constraint referral_campaign_days_fit check (qualify_active_days <= qualify_within_days),
  add constraint referral_campaign_ended_is_off check (ended_at is null or not enabled);

update public.referral_campaigns c set
  joined_count = (select count(*) from public.referral_attributions a where a.campaign_id = c.id),
  launched_at = case when enabled then c.starts_at end;
-- One campaign runs at a time, so a friend is never in doubt about which terms apply.
update public.referral_campaigns set enabled = false
  where enabled and id <> (select id from public.referral_campaigns where enabled order by starts_at desc, id limit 1);
create unique index uq_referral_campaign_running on public.referral_campaigns (enabled) where enabled;

alter table public.referral_attributions
  drop constraint referral_attributions_status_check,
  add constraint referral_attributions_status_check
    check (status in ('attributed', 'review', 'qualified', 'rejected', 'revoked', 'expired')),
  drop constraint referral_attributions_reward_status_check,
  add constraint referral_attributions_reward_status_check
    check (reward_status in ('disabled', 'pending', 'issued', 'none', 'revoked')),
  add column qualified_at timestamptz,
  add column review_reason text check (review_reason in ('manual', 'many_joins')),
  add column staff_note text check (staff_note is null or char_length(staff_note) <= 500),
  add column checked_at timestamptz;
-- People read their own invitation's progress, never a staff note, why it was held, or who handled it.
revoke select on public.referral_attributions, public.referral_events from authenticated;
grant select (id, campaign_id, invitee_id, status, reward_status, created_at, updated_at, qualified_at) on public.referral_attributions to authenticated;
grant select (id, attribution_id, event_type, created_at) on public.referral_events to authenticated;
create index referral_attributions_waiting on public.referral_attributions (checked_at nulls first)
  where status = 'attributed';

alter table public.referral_events
  drop constraint referral_events_event_type_check,
  add constraint referral_events_event_type_check
    check (event_type in ('attributed', 'review', 'qualified', 'rejected', 'revoked', 'expired'));

-- Short codes a person can read out and type: no I, O, 0 or 1. Existing long codes keep working.
create function public.new_referral_code() returns text
language sql volatile set search_path = public, extensions, pg_temp as $$
  select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', (get_byte(b, i) & 31) + 1, 1), '' order by i)
  from (select extensions.gen_random_bytes(8) as b) r, generate_series(0, 7) i;
$$;
revoke all on function public.new_referral_code() from public, anon, authenticated;
alter table public.referral_codes
  drop constraint referral_codes_code_check,
  add constraint referral_codes_code_check check (code ~ '^([0-9a-f]{32}|[2-9A-HJ-NP-Z]{8})$'),
  alter column code set default public.new_referral_code();

-- ---------------------------------------------------------------------------
-- 2. The reward ledger
-- ---------------------------------------------------------------------------
create table public.referral_rewards (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.referral_campaigns (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Null once the other person deletes their account: what was earned is kept.
  attribution_id uuid references public.referral_attributions (id) on delete set null,
  kind text not null check (kind in ('referrer', 'friend', 'milestone')),
  milestone_friends integer,
  plan text not null check (plan in ('personal_plus', 'household')),
  days integer not null check (days between 1 and 365),
  status text not null default 'saved' check (status in ('saved', 'active', 'revoked')),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint referral_reward_milestone check ((kind = 'milestone') = (milestone_friends is not null)),
  constraint referral_reward_window check (
    (starts_at is null) = (ends_at is null) and (ends_at is null or ends_at >= starts_at)
    and (status <> 'active' or (starts_at is not null and workspace_id is not null))
    and (status <> 'saved' or starts_at is null)),
  constraint referral_reward_revoked check ((status = 'revoked') = (revoked_at is not null))
);
comment on table public.referral_rewards is
  'Free premium days earned through referral campaigns. Separate from billing and from platform_access_grants. Written only by the referral functions. A row past ends_at is used up even while status is active.';
-- The guarantee against paying twice, whatever races or replays happen.
create unique index uq_referral_reward_once on public.referral_rewards (attribution_id, kind) where kind <> 'milestone';
create unique index uq_referral_milestone_once on public.referral_rewards (campaign_id, user_id, milestone_friends) where kind = 'milestone';
create index idx_referral_rewards_user on public.referral_rewards (user_id, created_at desc);
create index idx_referral_rewards_space on public.referral_rewards (workspace_id, ends_at) where status = 'active';
create index idx_referral_rewards_saved on public.referral_rewards (created_at) where status = 'saved';
alter table public.referral_rewards enable row level security;
create policy referral_rewards_own on public.referral_rewards for select to authenticated using (user_id = (select auth.uid()));
select public.enforce_session_assurance_on('public.referral_rewards');
revoke all on public.referral_rewards from anon, authenticated, service_role;
grant select on public.referral_rewards to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Free access from both sources, and the plan functions that read it
-- ---------------------------------------------------------------------------
-- Every free plan in force now. A run of rewards for the same plan reads as one period.
create function public.workspace_free_access(p_workspace uuid)
returns table (plan text, expires_at timestamptz, source text)
language sql stable security definer set search_path = public, pg_temp as $$
  select g.plan, g.expires_at, 'oneledger' from public.platform_access_grants g
    where g.workspace_id = p_workspace and g.status = 'active' and (g.expires_at is null or g.expires_at > now())
  union all
  select r.plan, coalesce(
      (select min(n.starts_at) from public.referral_rewards n
        where n.workspace_id = p_workspace and n.status = 'active' and n.starts_at > now() and n.plan <> r.plan),
      (select max(n.ends_at) from public.referral_rewards n
        where n.workspace_id = p_workspace and n.status = 'active')), 'referral'
  from public.referral_rewards r
    where r.workspace_id = p_workspace and r.status = 'active' and r.starts_at <= now() and r.ends_at > now();
$$;
revoke all on function public.workspace_free_access(uuid) from public, anon, authenticated;

create or replace function public.workspace_effective_plan(p_workspace uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select t.plan from (
    select plan from public.workspace_plans where workspace_id = p_workspace
    union all
    select plan from public.workspace_free_access(p_workspace)
  ) t order by public.plan_rank(t.plan) desc limit 1;
$$;

create or replace function public.workspace_plan_limit(p_workspace uuid, p_kind text) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select case when bool_or(r.max_count is null) then null else max(r.max_count) end
  from (
    select plan from public.workspace_plans where workspace_id = p_workspace
    union all
    select plan from public.workspace_free_access(p_workspace)
  ) t left join public.plan_limit_rules r on r.plan = t.plan and r.kind = p_kind;
$$;

-- As 20270316000000, plus where the free access came from.
create or replace function public.get_space_plan(p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare p public.workspace_plans; g record;
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  select * into p from public.workspace_plans where workspace_id = p_workspace;
  select f.plan, f.expires_at, f.source into g from public.workspace_free_access(p_workspace) f
    order by public.plan_rank(f.plan) desc, f.expires_at desc nulls first limit 1;
  return jsonb_build_object(
    'plan', coalesce(public.workspace_effective_plan(p_workspace), 'free'),
    'stored_plan', coalesce(p.plan, 'free'),
    'trial_ends_at', p.trial_ends_at,
    'granted_plan', g.plan,
    'grant_expires_at', g.expires_at,
    'grant_source', g.source);
end $$;

create or replace function public.refuse_purchase_of_granted_access() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare granted text; wanted text;
begin
  select plan into granted from public.workspace_free_access(new.workspace_id)
    order by public.plan_rank(plan) desc limit 1;
  if granted is null or exists (select 1 from public.verified_subscriptions
      where workspace_id = new.workspace_id and status in ('trialing', 'active', 'past_due', 'cancelled')) then
    return new;
  end if;
  select case plan_code when 'personal' then 'personal_plus' when 'vip' then 'household' else 'business' end
    into wanted from public.subscription_products where id = new.product_id;
  if public.plan_rank(wanted) <= public.plan_rank(granted) then
    raise exception 'access_already_granted' using errcode = '23505';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Counting and awarding (internal)
-- ---------------------------------------------------------------------------
create function public.referral_personal_space(p_user uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select id from public.workspaces where kind = 'personal' and created_by = p_user order by created_at, id limit 1;
$$;

-- Gives waiting rewards their dates. Windows that have not begun are laid out again each time, so a
-- plan bought in the meantime is not run down alongside them. Safe to repeat.
create function public.referral_schedule_rewards(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ws uuid := public.referral_personal_space(p_user); v_other integer; v_next timestamptz; r record;
begin
  if v_ws is null then return; end if;
  perform 1 from public.workspace_plans where workspace_id = v_ws for update;
  update public.referral_rewards set status = 'saved', starts_at = null, ends_at = null, workspace_id = null
    where user_id = p_user and status = 'active' and starts_at > now();
  select max(public.plan_rank(t.plan)) into v_other from (
    select plan from public.workspace_plans where workspace_id = v_ws
    union all
    select plan from public.platform_access_grants
      where workspace_id = v_ws and status = 'active' and (expires_at is null or expires_at > now())) t;
  select greatest(now(), max(ends_at)) into v_next from public.referral_rewards
    where workspace_id = v_ws and status = 'active';
  for r in select id, days from public.referral_rewards
    where user_id = p_user and status = 'saved' and public.plan_rank(plan) > coalesce(v_other, 0)
    order by public.plan_rank(plan) desc, created_at, id for update
  loop
    update public.referral_rewards set status = 'active', workspace_id = v_ws,
      starts_at = v_next, ends_at = v_next + make_interval(days => r.days) where id = r.id;
    v_next := v_next + make_interval(days => r.days);
  end loop;
end $$;

-- What the friend has done since joining, inside the campaign's time limit. A bulk import is one day.
create function public.referral_activity(p_invitee uuid, p_from timestamptz, p_until timestamptz)
returns table (transactions integer, active_days integer)
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::integer, count(distinct (t.created_at at time zone 'Africa/Kigali')::date)::integer
  from public.transactions t join public.workspaces w on w.id = t.workspace_id
  where w.created_by = p_invitee and t.merged_into_transaction_id is null
    and t.created_at >= p_from and t.created_at <= p_until;
$$;

-- Bonuses follow the number of friends who count now, in both directions.
create function public.referral_sync_milestones(p_campaign public.referral_campaigns, p_user uuid, p_attribution uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_count integer; m jsonb;
begin
  -- A friend who counted and later deleted their account still counts: only the reward row is left.
  select (select count(*) from public.referral_attributions
      where campaign_id = p_campaign.id and referrer_id = p_user and status = 'qualified')
    + (select count(*) from public.referral_rewards
      where campaign_id = p_campaign.id and user_id = p_user and kind = 'referrer' and attribution_id is null and status <> 'revoked')
    into v_count;
  for m in select value from jsonb_array_elements(p_campaign.milestones) loop
    if (m ->> 'friends')::integer <= v_count then
      insert into public.referral_rewards (campaign_id, user_id, attribution_id, kind, milestone_friends, plan, days)
        values (p_campaign.id, p_user, p_attribution, 'milestone', (m ->> 'friends')::integer, p_campaign.reward_plan, (m ->> 'days')::integer)
        on conflict (campaign_id, user_id, milestone_friends) where kind = 'milestone'
        do update set status = 'saved', starts_at = null, ends_at = null, workspace_id = null, revoked_at = null,
                      attribution_id = excluded.attribution_id
          where referral_rewards.status = 'revoked';
    elsif p_attribution is null then
      update public.referral_rewards set status = 'revoked', revoked_at = now(),
          starts_at = case when starts_at <= now() then starts_at end,
          ends_at = case when starts_at <= now() then least(ends_at, now()) end
        where campaign_id = p_campaign.id and user_id = p_user and kind = 'milestone'
          and milestone_friends = (m ->> 'friends')::integer and status <> 'revoked';
    end if;
  end loop;
end $$;

-- Marks one referral as counted and pays both people. The caller holds the campaign and referral locks.
create function public.referral_award(p_campaign public.referral_campaigns, p_attribution public.referral_attributions, p_actor uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid; v_issued boolean := false;
begin
  update public.referral_attributions set status = 'qualified', qualified_at = now(), updated_at = now()
    where id = p_attribution.id;
  if p_campaign.reward_mode = 'premium_days' then
    if p_campaign.friend_days > 0 then
      insert into public.referral_rewards (campaign_id, user_id, attribution_id, kind, plan, days)
        values (p_campaign.id, p_attribution.invitee_id, p_attribution.id, 'friend', p_campaign.reward_plan, p_campaign.friend_days)
        on conflict do nothing;
      v_issued := true;
    end if;
    if p_campaign.referrer_days > 0 and (select count(*) from public.referral_rewards
        where campaign_id = p_campaign.id and user_id = p_attribution.referrer_id and kind = 'referrer'
          and status <> 'revoked') < p_campaign.max_rewards_per_referrer then
      insert into public.referral_rewards (campaign_id, user_id, attribution_id, kind, plan, days)
        values (p_campaign.id, p_attribution.referrer_id, p_attribution.id, 'referrer', p_campaign.reward_plan, p_campaign.referrer_days)
        on conflict do nothing;
      v_issued := true;
    end if;
    perform public.referral_sync_milestones(p_campaign, p_attribution.referrer_id, p_attribution.id);
    update public.referral_attributions set reward_status = case when v_issued then 'issued' else 'none' end
      where id = p_attribution.id;
    for v_user in select u from unnest(array[p_attribution.referrer_id, p_attribution.invitee_id]) u order by u loop
      perform public.referral_schedule_rewards(v_user);
    end loop;
  end if;
  insert into public.referral_events (attribution_id, actor_id, event_type) values (p_attribution.id, p_actor, 'qualified');
end $$;

-- Moves one waiting referral on if it is ready or out of time. Most calls only read: the campaign row,
-- which every claim also locks, is locked only when something is about to change.
create function public.referral_evaluate(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.referral_attributions; c public.referral_campaigns; v record; v_met boolean; v_until timestamptz; v_reason text;
begin
  select * into a from public.referral_attributions where id = p_id;
  if not found or a.status <> 'attributed' then return a.status; end if;
  select * into c from public.referral_campaigns where id = a.campaign_id;
  if c.reward_mode = 'disabled' then return a.status; end if;
  v_until := a.created_at + make_interval(days => c.qualify_within_days);
  select * into v from public.referral_activity(a.invitee_id, a.created_at, v_until);
  v_met := v.transactions >= c.qualify_transactions and v.active_days >= c.qualify_active_days;
  if not v_met and now() <= v_until then
    update public.referral_attributions set checked_at = now() where id = p_id and status = 'attributed';
    return a.status;
  end if;

  select * into c from public.referral_campaigns where id = a.campaign_id for update;
  select * into a from public.referral_attributions where id = p_id for update;
  if a.status <> 'attributed' then return a.status; end if;
  if not v_met then
    update public.referral_attributions set status = 'expired', reward_status = 'none', updated_at = now() where id = p_id;
    insert into public.referral_events (attribution_id, event_type) values (p_id, 'expired');
    return 'expired';
  end if;
  -- More than five friends of one person joining within a day is looked at by staff first.
  v_reason := case when c.review_mode = 'manual' then 'manual'
    when (select count(*) from public.referral_attributions o where o.referrer_id = a.referrer_id
      and o.created_at between a.created_at - interval '24 hours' and a.created_at + interval '24 hours') > 5 then 'many_joins' end;
  if v_reason is not null then
    update public.referral_attributions set status = 'review', review_reason = v_reason, updated_at = now() where id = p_id;
    insert into public.referral_events (attribution_id, event_type) values (p_id, 'review');
    return 'review';
  end if;
  perform public.referral_award(c, a, null);
  return 'qualified';
end $$;

-- A failure on one referral must not stop the page or the rest of a sweep.
create function public.referral_evaluate_safely(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return public.referral_evaluate(p_id);
exception when others then
  raise warning 'referral evaluation failed (%)', sqlstate;
  return 'error';
end $$;

create function public.sweep_referrals(p_limit integer default 500) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_user uuid; v_state text; v_checked integer := 0; v_counted integer := 0; v_expired integer := 0;
begin
  for v_id in select a.id from public.referral_attributions a join public.referral_campaigns c on c.id = a.campaign_id
    where a.status = 'attributed' and c.reward_mode <> 'disabled'
    order by a.checked_at nulls first, a.id limit least(greatest(p_limit, 1), 2000)
  loop
    v_state := public.referral_evaluate_safely(v_id);
    v_checked := v_checked + 1;
    v_counted := v_counted + (v_state = 'qualified')::integer;
    v_expired := v_expired + (v_state = 'expired')::integer;
  end loop;
  -- Saved rewards start once the plan that was holding them back has ended.
  for v_user in select distinct r.user_id from public.referral_rewards r
    where r.status = 'saved' and public.plan_rank(r.plan) >
      coalesce(public.plan_rank(public.workspace_effective_plan(public.referral_personal_space(r.user_id))), 0)
    limit least(greatest(p_limit, 1), 2000)
  loop
    perform public.referral_schedule_rewards(v_user);
  end loop;
  return jsonb_build_object('checked', v_checked, 'counted', v_counted, 'expired', v_expired);
end $$;

revoke all on function public.referral_personal_space(uuid), public.referral_schedule_rewards(uuid),
  public.referral_activity(uuid, timestamptz, timestamptz),
  public.referral_sync_milestones(public.referral_campaigns, uuid, uuid),
  public.referral_award(public.referral_campaigns, public.referral_attributions, uuid),
  public.referral_evaluate(uuid), public.referral_evaluate_safely(uuid), public.sweep_referrals(integer)
  from public, anon, authenticated;
grant execute on function public.sweep_referrals(integer) to service_role;

-- ---------------------------------------------------------------------------
-- 5. What people see and do
-- ---------------------------------------------------------------------------
create function public.referral_live_campaign() returns public.referral_campaigns
language sql stable security definer set search_path = public, pg_temp as $$
  select * from public.referral_campaigns
    where enabled and starts_at <= now() and (ends_at is null or ends_at > now()) limit 1;
$$;

create function public.referral_terms(c public.referral_campaigns) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select case when c.reward_mode = 'premium_days' then jsonb_build_object(
    'headline', c.headline, 'message', c.message, 'plan', c.reward_plan,
    'referrer_days', c.referrer_days, 'friend_days', c.friend_days, 'milestones', c.milestones,
    'qualify_transactions', c.qualify_transactions, 'qualify_active_days', c.qualify_active_days,
    'qualify_within_days', c.qualify_within_days, 'claim_window_days', c.claim_window_days,
    'max_rewards', c.max_rewards_per_referrer, 'reviewed', c.review_mode = 'manual', 'ends_at', c.ends_at) end;
$$;

-- The running campaign's terms for a signed-out visitor. Says nothing about any code or person.
create function public.referral_public_offer() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select public.referral_terms(public.referral_live_campaign());
$$;

create function public.referral_can_apply(p_user uuid, c public.referral_campaigns) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id is not null and c.joined_count < c.max_referrals
    and not exists (select 1 from public.referral_attributions where invitee_id = p_user)
    -- From when the email was confirmed: people held before launch confirm later than they sign up.
    and exists (select 1 from auth.users where id = p_user
      and email_confirmed_at >= now() - make_interval(days => c.claim_window_days));
$$;
revoke all on function public.referral_live_campaign(), public.referral_terms(public.referral_campaigns),
  public.referral_public_offer(), public.referral_can_apply(uuid, public.referral_campaigns) from public, anon, authenticated;
grant execute on function public.referral_public_offer() to anon, authenticated;

-- Keys 'available', 'campaign', 'code', 'rewards_enabled' and 'history' are read by earlier app builds.
create or replace function public.my_referral_summary() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me uuid := auth.uid(); c public.referral_campaigns; mine public.referral_attributions; mc public.referral_campaigns;
  v record; v_code text; v_id uuid; v_out jsonb;
begin
  if v_me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  for v_id in select id from public.referral_attributions
    where status = 'attributed' and (invitee_id = v_me or referrer_id = v_me)
    order by invitee_id = v_me desc, checked_at nulls first limit 20
  loop perform public.referral_evaluate_safely(v_id); end loop;
  if exists (select 1 from public.referral_rewards where user_id = v_me and status = 'saved') then
    perform public.referral_schedule_rewards(v_me);
  end if;

  c := public.referral_live_campaign();
  v_out := jsonb_build_object('available', c.id is not null, 'rewards_enabled', coalesce(c.reward_mode = 'premium_days', false),
    'can_apply', public.referral_can_apply(v_me, c),
    'rewards', coalesce((select jsonb_agg(to_jsonb(x) order by x.earned_at desc) from (
      select id, kind, milestone_friends, plan, days, starts_at, ends_at, created_at as earned_at,
        case when status <> 'active' then status when ends_at <= now() then 'used'
             when starts_at > now() then 'scheduled' else 'running' end as status
      from public.referral_rewards where user_id = v_me order by created_at desc limit 50) x), '[]'::jsonb));

  select * into mine from public.referral_attributions where invitee_id = v_me;
  if mine.id is not null then
    select * into mc from public.referral_campaigns where id = mine.campaign_id;
    select * into v from public.referral_activity(v_me, mine.created_at, mine.created_at + make_interval(days => mc.qualify_within_days));
    v_out := v_out || jsonb_build_object('invitation', jsonb_build_object('status', mine.status,
      'rewards', mc.reward_mode = 'premium_days' and mc.friend_days > 0, 'plan', mc.reward_plan, 'days', mc.friend_days,
      'transactions', least(v.transactions, mc.qualify_transactions), 'transactions_needed', mc.qualify_transactions,
      'active_days', least(v.active_days, mc.qualify_active_days), 'active_days_needed', mc.qualify_active_days,
      'until', mine.created_at + make_interval(days => mc.qualify_within_days)));
  end if;
  if c.id is null then return v_out; end if;

  -- One code for life: the first one a person was given, whichever campaign is running.
  select code into v_code from public.referral_codes where user_id = v_me order by created_at, id limit 1;
  if v_code is null then
    insert into public.referral_codes (campaign_id, user_id) values (c.id, v_me) on conflict (campaign_id, user_id) do nothing;
    select code into v_code from public.referral_codes where user_id = v_me order by created_at, id limit 1;
  end if;
  return v_out || jsonb_build_object('campaign', c.name, 'code', v_code, 'offer', public.referral_terms(c),
    -- Numbers only. Who joined, and how far along they are, is never shown to the person who invited them.
    'joined', (select count(*) from public.referral_attributions where referrer_id = v_me and campaign_id = c.id),
    'waiting', (select count(*) from public.referral_attributions where referrer_id = v_me and campaign_id = c.id and status in ('attributed', 'review')),
    'counted', (select count(*) from public.referral_attributions where referrer_id = v_me and campaign_id = c.id and status = 'qualified'),
    'history', coalesce((select jsonb_agg(x) from (
      select status, count(*) as count from public.referral_attributions
      where referrer_id = v_me and campaign_id = c.id group by status) x), '[]'::jsonb));
end; $$;

create or replace function public.claim_referral(p_code text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := auth.uid(); v_code text := btrim(coalesce(p_code, '')); c public.referral_campaigns; r public.referral_codes; mine public.referral_attributions;
begin
  if v_me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if v_code !~ '^[0-9a-f]{32}$' then v_code := upper(v_code); end if;
  -- Every refusal is the same error, so a code can never be probed.
  perform pg_advisory_xact_lock(hashtextextended('referral-user:' || v_me::text, 0));
  select * into r from public.referral_codes where code = v_code;
  if not found or r.user_id = v_me then raise exception 'referral_unavailable' using errcode = '22023'; end if;
  -- The code says who invited; the campaign running now sets the terms.
  select * into c from public.referral_campaigns
    where enabled and starts_at <= now() and (ends_at is null or ends_at > now()) limit 1 for update;
  if not found then raise exception 'referral_unavailable' using errcode = '22023'; end if;
  select * into mine from public.referral_attributions where invitee_id = v_me;
  if found then
    if mine.referrer_id = r.user_id and mine.campaign_id = c.id then return mine.id; end if;
    raise exception 'referral_unavailable' using errcode = '22023';
  end if;
  if not public.referral_can_apply(v_me, c)
     -- Two new accounts cannot invite each other: the one who invites was here first.
     or exists (select 1 from public.referral_attributions where invitee_id = r.user_id and referrer_id = v_me)
     or (select created_at from auth.users where id = r.user_id) > (select created_at from auth.users where id = v_me) then
    raise exception 'referral_unavailable' using errcode = '22023';
  end if;
  insert into public.referral_attributions (campaign_id, referrer_id, invitee_id, reward_status)
    values (c.id, r.user_id, v_me, case when c.reward_mode = 'disabled' then 'disabled' else 'pending' end) returning * into mine;
  update public.referral_campaigns set joined_count = joined_count + 1 where id = c.id;
  insert into public.referral_events (attribution_id, actor_id, event_type) values (mine.id, v_me, 'attributed');
  return mine.id;
end; $$;

-- ---------------------------------------------------------------------------
-- 6. Notices. The payment request branch is 20270203000300's, unchanged.
-- ---------------------------------------------------------------------------
create or replace function public.notify_financial_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.payment_requests%rowtype;
  a public.referral_attributions%rowtype;
  v_user uuid;
  v_workspace uuid;
  v_title text;
  v_body text;
  v_rewards boolean;
  w record;
begin
  if tg_table_name = 'payment_request_events' then
    if new.event_type not in ('cancelled', 'marked_paid_by_owner', 'matched', 'reminder_due', 'expired_notice') then return new; end if;
    select * into r from public.payment_requests where id = new.payment_request_id;
    if not found then return new; end if;
    v_body := case new.event_type
      when 'reminder_due' then 'An open payment request expires within 24 hours. Review it before sharing a reminder.'
      when 'expired_notice' then 'A payment request expired. Opening its link can no longer initiate a payment.'
      when 'cancelled' then 'A payment request was cancelled.'
      when 'marked_paid_by_owner' then 'A request was marked paid by its owner. This is not verified payment confirmation.'
      else 'An incoming ledger transaction was manually linked to a request. This is not provider confirmation.' end;
    perform public.enqueue_notification(r.workspace_id, array[r.created_by], null,
      'payment_request.activity', 'Payment request updated', v_body,
      'payment_request', r.id, jsonb_build_object('event_id', new.id));
  elsif tg_table_name = 'referral_events' then
    if new.event_type in ('review', 'expired') then return new; end if;
    select * into a from public.referral_attributions where id = new.attribution_id;
    if not found then return new; end if;
    select reward_mode = 'premium_days' into v_rewards from public.referral_campaigns where id = a.campaign_id;
    -- Each person is told about their own side only, in their own personal Space. The other
    -- person is never named.
    foreach v_user in array array[a.referrer_id, a.invitee_id] loop
      v_title := 'Invitation update';
      v_body := 'Open Invite friends to see where your invitations stand.';
      if new.event_type = 'attributed' then
        if not v_rewards or v_user = a.invitee_id then continue; end if;
        v_title := 'A friend joined';
        v_body := 'Someone joined with your invitation. They count once they have used OneLedger for a few days.';
      elsif new.event_type = 'qualified' and v_rewards then
        select sum(days) as days, max(plan) as plan, bool_or(kind = 'milestone') as bonus, bool_or(status = 'saved') as saved
          into w from public.referral_rewards where attribution_id = a.id and user_id = v_user and status <> 'revoked';
        if w.days is not null then
          v_title := format('You earned %s days of %s', w.days, case w.plan when 'household' then 'VIP' else 'Personal' end);
          v_body := case when v_user = a.invitee_id then 'Thank you for using OneLedger. ' when w.bonus then 'Another friend is up and running, and you reached a bonus. ' else 'A friend you invited is up and running. ' end
            || case when w.saved then 'Your free days are saved and start when your current plan ends.' else 'Your free days are added for you; there is nothing to pay.' end;
        elsif v_user = a.referrer_id then
          v_body := 'A friend you invited is up and running.';
        end if;
      end if;
      v_workspace := public.referral_personal_space(v_user);
      if v_workspace is not null then
        perform public.enqueue_notification(v_workspace, array[v_user], null,
          'referral.activity', v_title, v_body,
          'referral', null, jsonb_build_object('event_id', new.id));
      end if;
    end loop;
  end if;
  return new;
end; $$;

-- ---------------------------------------------------------------------------
-- 7. Console. Administrators prepare, pause, end and review; only the Platform Owner starts a
--    campaign or widens a running one, as with other free access.
-- ---------------------------------------------------------------------------
insert into public.console_role_permissions (role, permission) values ('platform_owner', 'launch_referrals')
on conflict do nothing;

drop function public.console_referrals();
drop function public.console_set_referral_campaign(uuid, text, boolean, integer);
drop function public.console_review_referral(uuid, text);

create function public.referral_campaign_state(c public.referral_campaigns) returns text
language sql stable set search_path = public, pg_temp as $$
  select case
    when c.ended_at is not null or (c.launched_at is not null and c.ends_at <= now()) then 'ended'
    when c.launched_at is null then 'draft'
    when not c.enabled then 'paused'
    when c.starts_at > now() then 'scheduled'
    else 'live' end;
$$;
create function public.referral_campaign_stats(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'sharers', (select count(*) from public.referral_codes where campaign_id = p_id),
    'inviters', (select count(distinct referrer_id) from public.referral_attributions where campaign_id = p_id),
    'joined', (select joined_count from public.referral_campaigns where id = p_id),
    'waiting', (select count(*) from public.referral_attributions where campaign_id = p_id and status = 'attributed'),
    'review', (select count(*) from public.referral_attributions where campaign_id = p_id and status = 'review'),
    'qualified', (select count(*) from public.referral_attributions where campaign_id = p_id and status = 'qualified'),
    'expired', (select count(*) from public.referral_attributions where campaign_id = p_id and status = 'expired'),
    'refused', (select count(*) from public.referral_attributions where campaign_id = p_id and status in ('rejected', 'revoked')),
    'rewards', (select count(*) from public.referral_rewards where campaign_id = p_id and status <> 'revoked'),
    'days', (select coalesce(sum(days), 0) from public.referral_rewards where campaign_id = p_id and status <> 'revoked'),
    'days_saved', (select coalesce(sum(days), 0) from public.referral_rewards where campaign_id = p_id and status = 'saved'));
$$;
revoke all on function public.referral_campaign_state(public.referral_campaigns), public.referral_campaign_stats(uuid) from public, anon, authenticated;

create function public.console_referrals() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.console_assert('view_referrals');
  return jsonb_build_object('campaigns', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
      select c.*, public.referral_campaign_state(c) as state, public.referral_campaign_stats(c.id) as stats
      from public.referral_campaigns c order by c.created_at desc limit 100) x), '[]'::jsonb));
end; $$;

create function public.console_referral_campaign(p_id uuid, p_status text default null, p_page integer default 0) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c public.referral_campaigns; v_page integer := least(greatest(coalesce(p_page, 0), 0), 10000);
begin
  perform public.console_assert('view_referrals');
  select * into c from public.referral_campaigns where id = p_id;
  if not found then raise exception 'campaign_not_found' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'campaign', to_jsonb(c) || jsonb_build_object('state', public.referral_campaign_state(c), 'stats', public.referral_campaign_stats(c.id)),
    'daily', (select jsonb_agg(jsonb_build_object('day', d::date,
        'joined', (select count(*) from public.referral_attributions where campaign_id = p_id and (created_at at time zone 'Africa/Kigali')::date = d::date),
        'qualified', (select count(*) from public.referral_attributions where campaign_id = p_id and status = 'qualified' and (qualified_at at time zone 'Africa/Kigali')::date = d::date)) order by d)
      from generate_series((now() at time zone 'Africa/Kigali')::date - 29, (now() at time zone 'Africa/Kigali')::date, interval '1 day') d),
    'top', coalesce((select jsonb_agg(to_jsonb(t) order by t.qualified desc, t.joined desc, t.user_id) from (
      select a.referrer_id as user_id, count(*) as joined, count(*) filter (where a.status = 'qualified') as qualified,
        (select coalesce(sum(r.days), 0) from public.referral_rewards r where r.campaign_id = p_id and r.user_id = a.referrer_id and r.kind <> 'friend' and r.status <> 'revoked') as days
      from public.referral_attributions a where a.campaign_id = p_id group by a.referrer_id
      order by 3 desc, 2 desc, 1 limit 10) t), '[]'::jsonb),
    'referrals', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id) from (
      select a.id, a.referrer_id, a.invitee_id, a.status, a.reward_status, a.review_reason, a.staff_note, a.created_at, a.qualified_at,
        v.transactions, v.active_days,
        (select count(*) from public.referral_attributions o where o.referrer_id = a.referrer_id
          and o.created_at between a.created_at - interval '24 hours' and a.created_at + interval '24 hours') as same_day_joins
      from (select * from public.referral_attributions
        where campaign_id = p_id and (p_status is null or status = p_status)
        order by created_at desc, id limit 26 offset v_page * 25) a
      cross join lateral public.referral_activity(a.invitee_id, a.created_at, a.created_at + make_interval(days => c.qualify_within_days)) v) x), '[]'::jsonb));
end; $$;

-- Creates or edits a draft. After a start only the wording, end date and caps can change, so the
-- offer people were invited on is the offer they get.
create function public.console_referral_campaign_save(p_id uuid, p_terms jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text; n public.referral_campaigns; old public.referral_campaigns; m jsonb; v_friends integer := 0; v_marks jsonb := '[]'::jsonb;
begin
  v_role := public.console_assert('manage_referrals');
  if p_id is not null then
    select * into old from public.referral_campaigns where id = p_id for update;
    if not found then raise exception 'campaign_not_found' using errcode = 'P0002'; end if;
    if public.referral_campaign_state(old) = 'ended' then raise exception 'campaign_ended' using errcode = '22023'; end if;
  end if;
  begin
    n := jsonb_populate_record(old, p_terms);
    n.name := btrim(n.name);
    n.headline := nullif(btrim(n.headline), '');
    n.message := nullif(btrim(n.message), '');
    if n.name is null or n.name || coalesce(n.headline, '') || coalesce(n.message, '') ~ '[[:cntrl:]]' then
      raise exception 'invalid_campaign' using errcode = '22023';
    end if;
    if old.launched_at is not null then
      if n.max_referrals < old.joined_count or n.ends_at <= now() then raise exception 'invalid_campaign' using errcode = '22023'; end if;
      if n.max_referrals > old.max_referrals or n.max_rewards_per_referrer > old.max_rewards_per_referrer
         or (old.ends_at is not null and (n.ends_at is null or n.ends_at > old.ends_at)) then
        perform public.console_assert('launch_referrals');
      end if;
      if n.max_rewards_per_referrer < old.max_rewards_per_referrer then raise exception 'terms_locked' using errcode = '22023'; end if;
      if (n.reward_mode, n.reward_plan, n.referrer_days, n.friend_days, n.milestones, n.qualify_transactions, n.qualify_active_days, n.qualify_within_days, n.claim_window_days, n.review_mode, n.starts_at)
         is distinct from (old.reward_mode, old.reward_plan, old.referrer_days, old.friend_days, old.milestones, old.qualify_transactions, old.qualify_active_days, old.qualify_within_days, old.claim_window_days, old.review_mode, old.starts_at) then
        raise exception 'terms_locked' using errcode = '22023';
      end if;
      update public.referral_campaigns set name = n.name, headline = n.headline, message = n.message, ends_at = n.ends_at,
        max_referrals = n.max_referrals, max_rewards_per_referrer = n.max_rewards_per_referrer where id = p_id;
    else
      if n.reward_mode is distinct from 'premium_days' then n.reward_mode := 'disabled'; n.milestones := '[]'::jsonb; end if;
      if jsonb_typeof(coalesce(n.milestones, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(n.milestones, '[]'::jsonb)) > 5 then
        raise exception 'invalid_milestones' using errcode = '22023';
      end if;
      for m in select value from jsonb_array_elements(coalesce(n.milestones, '[]'::jsonb)) loop
        if (m ->> 'friends')::integer is null or (m ->> 'friends')::integer not between greatest(v_friends + 1, 2) and 1000
           or (m ->> 'days')::integer is null or (m ->> 'days')::integer not between 1 and 365 then
          raise exception 'invalid_milestones' using errcode = '22023';
        end if;
        v_friends := (m ->> 'friends')::integer;
        v_marks := v_marks || jsonb_build_array(jsonb_build_object('friends', v_friends, 'days', (m ->> 'days')::integer));
      end loop;
      if p_id is null then
        insert into public.referral_campaigns (name) values (n.name) returning id into p_id;
      end if;
      update public.referral_campaigns set name = n.name, headline = n.headline, message = n.message,
        starts_at = coalesce(n.starts_at, starts_at), ends_at = n.ends_at,
        max_referrals = coalesce(n.max_referrals, max_referrals), reward_mode = n.reward_mode, reward_plan = n.reward_plan,
        referrer_days = coalesce(n.referrer_days, 0), friend_days = coalesce(n.friend_days, 0), milestones = v_marks,
        qualify_transactions = coalesce(n.qualify_transactions, qualify_transactions), qualify_active_days = coalesce(n.qualify_active_days, qualify_active_days),
        qualify_within_days = coalesce(n.qualify_within_days, qualify_within_days), claim_window_days = coalesce(n.claim_window_days, claim_window_days),
        max_rewards_per_referrer = coalesce(n.max_rewards_per_referrer, max_rewards_per_referrer), review_mode = coalesce(n.review_mode, review_mode)
        where id = p_id;
    end if;
  exception when check_violation or invalid_text_representation or numeric_value_out_of_range
    or datetime_field_overflow or invalid_datetime_format or not_null_violation then
    raise exception 'invalid_campaign' using errcode = '22023';
  end;
  perform public.console_audit_internal(v_role, 'referral.campaign_saved', 'referral_campaign', p_id::text, 'success',
    (select to_jsonb(c) - 'id' - 'created_at' from public.referral_campaigns c where c.id = p_id));
  return p_id;
end $$;

create function public.console_referral_campaign_action(p_id uuid, p_action text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text; c public.referral_campaigns; v_state text;
begin
  v_role := public.console_assert(case when p_action in ('launch', 'resume') then 'launch_referrals' else 'manage_referrals' end);
  select * into c from public.referral_campaigns where id = p_id for update;
  if not found then raise exception 'campaign_not_found' using errcode = 'P0002'; end if;
  v_state := public.referral_campaign_state(c);
  if not coalesce((p_action in ('launch', 'discard') and v_state = 'draft') or (p_action = 'resume' and v_state = 'paused')
    or (p_action = 'pause' and v_state in ('live', 'scheduled')) or (p_action = 'end' and v_state in ('live', 'scheduled', 'paused')), false) then
    raise exception 'invalid_transition' using errcode = '22023';
  end if;
  if p_action = 'discard' then
    delete from public.referral_campaigns where id = p_id;
  elsif p_action in ('launch', 'resume') then
    if c.ends_at is not null and c.ends_at <= greatest(now(), c.starts_at) then raise exception 'invalid_campaign' using errcode = '22023'; end if;
    -- A campaign that ran past its end date no longer holds the place.
    update public.referral_campaigns set enabled = false, ended_at = ends_at where enabled and ends_at <= now();
    begin
      update public.referral_campaigns set enabled = true, launched_at = coalesce(launched_at, now()),
        starts_at = case when launched_at is null then greatest(starts_at, now()) else starts_at end where id = p_id;
    exception when unique_violation then raise exception 'campaign_already_live' using errcode = '23505'; end;
  elsif p_action = 'pause' then
    update public.referral_campaigns set enabled = false where id = p_id;
  else
    update public.referral_campaigns set enabled = false, ended_at = now() where id = p_id;
  end if;
  perform public.console_audit_internal(v_role, 'referral.campaign_' || p_action, 'referral_campaign', p_id::text, 'success',
    jsonb_build_object('from', v_state));
  select public.referral_campaign_state(x) into v_state from public.referral_campaigns x where x.id = p_id;
  return coalesce(v_state, 'discarded');
end $$;

create function public.console_review_referral(p_id uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.referral_attributions; c public.referral_campaigns; v_role text; v_user uuid; v_note text := nullif(btrim(p_note), '');
begin
  v_role := public.console_assert('manage_referrals');
  select cc.* into c from public.referral_campaigns cc join public.referral_attributions aa on aa.campaign_id = cc.id where aa.id = p_id for update of cc;
  select * into a from public.referral_attributions where id = p_id for update;
  if a.id is null then raise exception 'referral_not_found' using errcode = 'P0002'; end if;
  if a.status = p_status then return; end if;
  if p_status is null or not ((a.status in ('attributed', 'review') and p_status in ('qualified', 'rejected')) or (a.status = 'qualified' and p_status = 'revoked')) then
    raise exception 'invalid_transition' using errcode = '22023';
  end if;
  -- Where rewards are at stake, refusing one or counting someone early is explained.
  if c.reward_mode <> 'disabled' and (p_status <> 'qualified' or a.status = 'attributed')
     and coalesce(char_length(v_note), 0) not between 10 and 500 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  update public.referral_attributions set staff_note = left(v_note, 500) where id = p_id;
  if p_status = 'qualified' then
    perform public.referral_award(c, a, auth.uid());
  else
    update public.referral_attributions set status = p_status, updated_at = now(),
      reward_status = case when c.reward_mode = 'disabled' then 'disabled' when p_status = 'revoked' then 'revoked' else 'none' end where id = p_id;
    if p_status = 'revoked' then
      update public.referral_rewards set status = 'revoked', revoked_at = now(),
          starts_at = case when starts_at <= now() then starts_at end,
          ends_at = case when starts_at <= now() then least(ends_at, now()) end
        where attribution_id = p_id and kind <> 'milestone' and status <> 'revoked';
      perform public.referral_sync_milestones(c, a.referrer_id, null);
      for v_user in select u from unnest(array[a.referrer_id, a.invitee_id]) u order by u loop
        perform public.referral_schedule_rewards(v_user);
      end loop;
    end if;
    insert into public.referral_events (attribution_id, actor_id, event_type) values (p_id, auth.uid(), p_status);
  end if;
  perform public.console_audit_internal(v_role, 'referral.' || p_status, 'referral', p_id::text, 'success',
    jsonb_build_object('campaign_id', c.id, 'note', v_note));
end; $$;

-- "Check now": the same work as the sweep, without waiting for it.
create function public.console_referral_check() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.console_assert('manage_referrals');
  return public.sweep_referrals(500);
end $$;

revoke all on function public.console_referrals(), public.console_referral_campaign(uuid, text, integer),
  public.console_referral_campaign_save(uuid, jsonb), public.console_referral_campaign_action(uuid, text),
  public.console_review_referral(uuid, text, text), public.console_referral_check() from public, anon;
grant execute on function public.console_referrals(), public.console_referral_campaign(uuid, text, integer),
  public.console_referral_campaign_save(uuid, jsonb), public.console_referral_campaign_action(uuid, text),
  public.console_review_referral(uuid, text, text), public.console_referral_check() to authenticated;

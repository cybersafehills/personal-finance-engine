-- Referral credits: every friend past the free-days limit earns the inviter credits instead of days.
--
-- WHY. Free days for every friend let a person avoid paying by inviting people. Credits cannot
-- replace a plan: they are the same credits the plans already give (reports, statements, AI
-- summaries, packs, extractions, accountant packages), spent only once the Space's own monthly
-- allowance for that kind is used up. So the plan keeps its value and the inviter still gets
-- something for each friend.
--
-- HOW. A campaign sets credits_per_friend (0 keeps the old behaviour) and credit_valid_months.
-- referral_award gives days while the inviter is under max_rewards_per_referrer, then a row in
-- referral_credit_grants for each further friend. Grants belong to the inviter's personal Space.
-- pricing_reserve_credit first uses the plan allowance; when that is exhausted it takes the cost
-- from unexpired grants, the soonest to expire first, recorded in referral_credit_spends under the
-- same operation key, so finishing, releasing and retrying behave exactly as for plan credits.
-- Revoking a referral revokes its grant: what was already spent stays spent, the rest is gone.
-- Nothing here touches billing or workspace_plans; credits are never money and never cash out.
--
-- LOCK ORDER is unchanged: referral_campaigns, referral_attributions, workspace_plans. Spending
-- holds the Space's workspace_plans row, as plan credits already do.
--
-- ROLLBACK: restore referral_award, console_review_referral, console_referral_campaign_save,
--   referral_terms, referral_campaign_stats, my_referral_summary and notify_financial_activity from
--   20270317000000, and pricing_reserve_credit, pricing_finish_credit and pricing_credit_status from
--   20270319000000, then drop the two tables and the two campaign columns.

-- ---------------------------------------------------------------------------
-- 1. Campaign terms
-- ---------------------------------------------------------------------------
alter table public.referral_campaigns
  add column credits_per_friend integer not null default 0 check (credits_per_friend between 0 and 100),
  add column credit_valid_months integer not null default 6 check (credit_valid_months between 1 and 24);

-- ---------------------------------------------------------------------------
-- 2. The credit ledger
-- ---------------------------------------------------------------------------
create table public.referral_credit_grants (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.referral_campaigns (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Null once the friend deletes their account: what was earned is kept.
  attribution_id uuid references public.referral_attributions (id) on delete set null,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  amount integer not null check (amount between 1 and 100),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint referral_credit_grant_window check (expires_at > created_at)
);
comment on table public.referral_credit_grants is
  'Credits earned by inviting friends past the free-days limit. Spent like plan credits once the plan allowance is used up. Written only by the referral functions.';
-- The guarantee against paying twice for one friend.
create unique index uq_referral_credit_once on public.referral_credit_grants (attribution_id) where attribution_id is not null;
create index idx_referral_credit_space on public.referral_credit_grants (workspace_id, expires_at) where revoked_at is null;
create index idx_referral_credit_user on public.referral_credit_grants (user_id, created_at desc);
alter table public.referral_credit_grants enable row level security;
create policy referral_credit_grants_own on public.referral_credit_grants for select to authenticated using (user_id = (select auth.uid()));
select public.enforce_session_assurance_on('public.referral_credit_grants');
revoke all on public.referral_credit_grants from anon, authenticated, service_role;
grant select on public.referral_credit_grants to authenticated, service_role;

create table public.referral_credit_spends (
  grant_id uuid not null references public.referral_credit_grants (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('reports','statements','ai','packs','extractions','accountant')),
  operation_key text not null check (length(operation_key) between 1 and 200),
  amount integer not null check (amount between 1 and 2),
  status text not null check (status in ('reserved','committed','released')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, kind, operation_key, grant_id)
);
create index idx_referral_credit_spends_grant on public.referral_credit_spends (grant_id) where status <> 'released';
alter table public.referral_credit_spends enable row level security;
select public.enforce_session_assurance_on('public.referral_credit_spends');
revoke all on public.referral_credit_spends from public, anon, authenticated;
grant select on public.referral_credit_spends to service_role;

-- What a Space can still spend, and when the soonest of it expires.
create function public.referral_credit_balance(p_workspace uuid) returns table (remaining integer, next_expiry timestamptz)
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(left_over), 0)::integer, min(expires_at) filter (where left_over > 0)
  from (select g.expires_at, g.amount - coalesce((select sum(s.amount) from public.referral_credit_spends s
          where s.grant_id = g.id and s.status <> 'released'), 0) as left_over
        from public.referral_credit_grants g
        where g.workspace_id = p_workspace and g.revoked_at is null and g.expires_at > now()) x;
$$;
revoke all on function public.referral_credit_balance(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Spending. Plan allowance first, referral credits after. Re-issued from 20270319000000.
-- ---------------------------------------------------------------------------
create or replace function public.pricing_reserve_credit(p_workspace uuid,p_kind text,p_key text,p_cost integer default 1) returns text
language plpgsql security definer set search_path='' as $$
declare cycle record; cap integer; used integer; prior public.pricing_credit_operations; spent record; need integer; g record; take integer;
begin
  if not public.four_plan_enabled() then return 'disabled'; end if;
  if p_kind not in ('reports','statements','ai','packs','extractions','accountant') or p_cost not between 1 and 2 or (p_cost=2 and p_kind<>'statements') then raise exception 'invalid_credit_request'; end if;
  perform 1 from public.workspace_plans where workspace_id=p_workspace for update;
  if not found then return 'exhausted'; end if;
  select * into cycle from public.pricing_credit_cycle(p_workspace);
  cap:=public.pricing_credit_cap(p_workspace,p_kind,cycle.trial);
  select * into prior from public.pricing_credit_operations where workspace_id=p_workspace and kind=p_kind and operation_key=p_key;
  if found and prior.status='committed' then return prior.status; end if;
  if found and prior.status='reserved' then
    if p_kind in ('reports','ai','extractions') and prior.updated_at < now()-interval '15 minutes' then
      update public.pricing_credit_operations set status='released',updated_at=now() where workspace_id=p_workspace and kind=p_kind and operation_key=p_key;
    else return prior.status; end if;
  end if;
  -- The same operation already paid with referral credits.
  select bool_or(status='committed') as committed, max(updated_at) as touched into spent
    from public.referral_credit_spends where workspace_id=p_workspace and kind=p_kind and operation_key=p_key and status<>'released';
  if spent.committed then return 'committed'; end if;
  if spent.touched is not null then
    if p_kind in ('reports','ai','extractions') and spent.touched < now()-interval '15 minutes' then
      update public.referral_credit_spends set status='released',updated_at=now() where workspace_id=p_workspace and kind=p_kind and operation_key=p_key and status='reserved';
    else return 'reserved'; end if;
  end if;
  select coalesce(sum(cost),0) into used from public.pricing_credit_operations where workspace_id=p_workspace and kind=p_kind and cycle_start=cycle.cycle_start and is_trial=cycle.trial and status in ('reserved','committed');
  if used+p_cost<=cap then
    insert into public.pricing_credit_operations(workspace_id,kind,operation_key,cycle_start,cycle_end,cost,is_trial,status)
      values(p_workspace,p_kind,p_key,cycle.cycle_start,cycle.cycle_end,p_cost,cycle.trial,'reserved') on conflict(workspace_id,kind,operation_key) do update set cycle_start=excluded.cycle_start,cycle_end=excluded.cycle_end,cost=excluded.cost,is_trial=excluded.is_trial,status='reserved',updated_at=now();
    return 'acquired';
  end if;
  -- Allowance used up: referral credits, the soonest to expire first, all or nothing.
  -- Only for what the plan already includes; credits never unlock a feature the plan gives none of.
  if cap<=0 then return 'exhausted'; end if;
  if (select remaining from public.referral_credit_balance(p_workspace)) < p_cost then return 'exhausted'; end if;
  delete from public.referral_credit_spends where workspace_id=p_workspace and kind=p_kind and operation_key=p_key and status='released';
  need:=p_cost;
  for g in select x.id, x.amount - coalesce((select sum(s.amount) from public.referral_credit_spends s where s.grant_id=x.id and s.status<>'released'),0) as left_over
      from public.referral_credit_grants x where x.workspace_id=p_workspace and x.revoked_at is null and x.expires_at>now()
      order by x.expires_at, x.id loop
    exit when need=0;
    continue when g.left_over<=0;
    take:=least(need,g.left_over);
    insert into public.referral_credit_spends(grant_id,workspace_id,kind,operation_key,amount,status) values(g.id,p_workspace,p_kind,p_key,take,'reserved');
    need:=need-take;
  end loop;
  return 'acquired';
end $$;

create or replace function public.pricing_finish_credit(p_workspace uuid,p_kind text,p_key text,p_commit boolean) returns void language sql security definer set search_path='' as $$
  update public.pricing_credit_operations set status=case when p_commit then 'committed' else 'released' end,updated_at=now()
    where workspace_id=p_workspace and kind=p_kind and operation_key=p_key and status='reserved';
  update public.referral_credit_spends set status=case when p_commit then 'committed' else 'released' end,updated_at=now()
    where workspace_id=p_workspace and kind=p_kind and operation_key=p_key and status='reserved';
$$;
revoke all on function public.pricing_reserve_credit(uuid,text,text,integer),public.pricing_finish_credit(uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.pricing_reserve_credit(uuid,text,text,integer),public.pricing_finish_credit(uuid,text,text,boolean) to service_role;

-- The extraction queue skips Spaces whose allowance is used up; one with friend credits left can still go.
create or replace function public.pricing_extraction_capped_spaces() returns uuid[] language sql stable security definer set search_path='' as $$
  select case when not public.four_plan_enabled() then '{}'::uuid[] else coalesce(array_agg(q.workspace_id),'{}'::uuid[]) end
  from (select distinct workspace_id from public.bill_documents where status='queued') q
  cross join lateral public.pricing_credit_cycle(q.workspace_id) c
  cross join lateral (select public.pricing_credit_cap(q.workspace_id,'extractions',c.trial) as cap) k
  where k.cap<=coalesce((select sum(o.cost) from public.pricing_credit_operations o where o.workspace_id=q.workspace_id and o.kind='extractions' and o.cycle_start=c.cycle_start and o.is_trial=c.trial and o.status in ('reserved','committed')),0)
    and (k.cap<=0 or coalesce((select b.remaining from public.referral_credit_balance(q.workspace_id) b),0)<1);
$$;
revoke all on function public.pricing_extraction_capped_spaces() from public,anon,authenticated;
grant execute on function public.pricing_extraction_capped_spaces() to service_role;

create or replace function public.pricing_credit_status(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cycle record; tier text; bucket record; used integer; cap integer; balances jsonb:='{}'; extra record;
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace) then raise exception 'not_authorized' using errcode='42501'; end if;
  tier:=coalesce(public.workspace_effective_plan(p_workspace),'free'); select * into cycle from public.pricing_credit_cycle(p_workspace);
  for bucket in select jsonb_object_keys(credits) as kind from public.pricing_plan_policy where plan=tier loop
    cap:=public.pricing_credit_cap(p_workspace,bucket.kind,cycle.trial);
    select coalesce(sum(cost),0) into used from public.pricing_credit_operations where workspace_id=p_workspace and kind=bucket.kind and cycle_start=cycle.cycle_start and is_trial=cycle.trial and status in ('reserved','committed');
    balances:=balances||jsonb_build_object(bucket.kind,jsonb_build_object('limit',cap,'used',used,'remaining',greatest(0,cap-used)));
  end loop;
  select * into extra from public.referral_credit_balance(p_workspace);
  return jsonb_build_object('plan',tier,'enforced',public.four_plan_enabled(),'refresh_at',cycle.cycle_end,'credits',balances,
    'referral_credits',jsonb_build_object('remaining',extra.remaining,'next_expiry',extra.next_expiry));
end $$;
revoke all on function public.pricing_credit_status(uuid) from public,anon;
grant execute on function public.pricing_credit_status(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Earning. Re-issued from 20270317000000.
-- ---------------------------------------------------------------------------
create or replace function public.referral_award(p_campaign public.referral_campaigns, p_attribution public.referral_attributions, p_actor uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid; v_issued boolean := false; v_ws uuid;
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
    elsif p_campaign.credits_per_friend > 0 then
      -- Past the free-days limit: credits, never more free time.
      v_ws := public.referral_personal_space(p_attribution.referrer_id);
      if v_ws is not null then
        insert into public.referral_credit_grants (campaign_id, user_id, attribution_id, workspace_id, amount, expires_at)
          values (p_campaign.id, p_attribution.referrer_id, p_attribution.id, v_ws, p_campaign.credits_per_friend,
                  now() + make_interval(months => p_campaign.credit_valid_months))
          on conflict (attribution_id) where attribution_id is not null do update set revoked_at = null
            where referral_credit_grants.revoked_at is not null;
        v_issued := true;
      end if;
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
revoke all on function public.referral_award(public.referral_campaigns, public.referral_attributions, uuid) from public, anon, authenticated;

create or replace function public.console_review_referral(p_id uuid, p_status text, p_note text default null) returns void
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
      -- Credits already spent stay spent; whatever is left can no longer be used.
      update public.referral_credit_grants set revoked_at = now() where attribution_id = p_id and revoked_at is null;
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
revoke all on function public.console_review_referral(uuid, text, text) from public, anon;
grant execute on function public.console_review_referral(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Terms people and staff read
-- ---------------------------------------------------------------------------
create or replace function public.referral_terms(c public.referral_campaigns) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select case when c.reward_mode = 'premium_days' then jsonb_build_object(
    'headline', c.headline, 'message', c.message, 'plan', c.reward_plan,
    'referrer_days', c.referrer_days, 'friend_days', c.friend_days, 'milestones', c.milestones,
    'qualify_transactions', c.qualify_transactions, 'qualify_active_days', c.qualify_active_days,
    'qualify_within_days', c.qualify_within_days, 'claim_window_days', c.claim_window_days,
    'max_rewards', c.max_rewards_per_referrer, 'reviewed', c.review_mode = 'manual', 'ends_at', c.ends_at,
    'credits_per_friend', c.credits_per_friend, 'credit_valid_months', c.credit_valid_months) end;
$$;
revoke all on function public.referral_terms(public.referral_campaigns) from public, anon, authenticated;

create or replace function public.referral_campaign_stats(p_id uuid) returns jsonb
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
    'days_saved', (select coalesce(sum(days), 0) from public.referral_rewards where campaign_id = p_id and status = 'saved'),
    'credits', (select coalesce(sum(amount), 0) from public.referral_credit_grants where campaign_id = p_id and revoked_at is null),
    'credits_spent', (select coalesce(sum(s.amount), 0) from public.referral_credit_spends s join public.referral_credit_grants g on g.id = s.grant_id
      where g.campaign_id = p_id and s.status = 'committed'));
$$;
revoke all on function public.referral_campaign_stats(uuid) from public, anon, authenticated;

-- Keys 'available', 'campaign', 'code', 'rewards_enabled' and 'history' are read by earlier app builds.
create or replace function public.my_referral_summary() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me uuid := auth.uid(); c public.referral_campaigns; mine public.referral_attributions; mc public.referral_campaigns;
  v record; v_code text; v_id uuid; v_out jsonb; v_credits record;
begin
  if v_me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  for v_id in select id from public.referral_attributions
    where status = 'attributed' and (invitee_id = v_me or referrer_id = v_me)
    order by invitee_id = v_me desc, checked_at nulls first limit 20
  loop perform public.referral_evaluate_safely(v_id); end loop;
  if exists (select 1 from public.referral_rewards where user_id = v_me and status = 'saved') then
    perform public.referral_schedule_rewards(v_me);
  end if;

  select * into v_credits from public.referral_credit_balance(public.referral_personal_space(v_me));
  c := public.referral_live_campaign();
  v_out := jsonb_build_object('available', c.id is not null, 'rewards_enabled', coalesce(c.reward_mode = 'premium_days', false),
    'can_apply', public.referral_can_apply(v_me, c),
    'rewards', coalesce((select jsonb_agg(to_jsonb(x) order by x.earned_at desc) from (
      select id, kind, milestone_friends, plan, days, starts_at, ends_at, created_at as earned_at,
        case when status <> 'active' then status when ends_at <= now() then 'used'
             when starts_at > now() then 'scheduled' else 'running' end as status
      from public.referral_rewards where user_id = v_me order by created_at desc limit 50) x), '[]'::jsonb),
    'credits', jsonb_build_object('remaining', coalesce(v_credits.remaining, 0), 'next_expiry', v_credits.next_expiry,
      'earned', (select coalesce(sum(amount), 0) from public.referral_credit_grants where user_id = v_me and revoked_at is null)));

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
revoke all on function public.my_referral_summary() from public, anon;
grant execute on function public.my_referral_summary() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Console: credits are reward terms, so they are fixed once a campaign starts.
-- ---------------------------------------------------------------------------
create or replace function public.console_referral_campaign_save(p_id uuid, p_terms jsonb) returns uuid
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
      if (n.reward_mode, n.reward_plan, n.referrer_days, n.friend_days, n.milestones, n.qualify_transactions, n.qualify_active_days, n.qualify_within_days, n.claim_window_days, n.review_mode, n.starts_at, n.credits_per_friend, n.credit_valid_months)
         is distinct from (old.reward_mode, old.reward_plan, old.referrer_days, old.friend_days, old.milestones, old.qualify_transactions, old.qualify_active_days, old.qualify_within_days, old.claim_window_days, old.review_mode, old.starts_at, old.credits_per_friend, old.credit_valid_months) then
        raise exception 'terms_locked' using errcode = '22023';
      end if;
      update public.referral_campaigns set name = n.name, headline = n.headline, message = n.message, ends_at = n.ends_at,
        max_referrals = n.max_referrals, max_rewards_per_referrer = n.max_rewards_per_referrer where id = p_id;
    else
      if n.reward_mode is distinct from 'premium_days' then n.reward_mode := 'disabled'; n.milestones := '[]'::jsonb; n.credits_per_friend := 0; end if;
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
        max_rewards_per_referrer = coalesce(n.max_rewards_per_referrer, max_rewards_per_referrer), review_mode = coalesce(n.review_mode, review_mode),
        credits_per_friend = coalesce(n.credits_per_friend, 0), credit_valid_months = coalesce(n.credit_valid_months, credit_valid_months)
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
revoke all on function public.console_referral_campaign_save(uuid, jsonb) from public, anon;
grant execute on function public.console_referral_campaign_save(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Telling the inviter what they earned. Re-issued from 20270317000000.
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
  v_credits integer;
  v_months integer;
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
    select reward_mode = 'premium_days', credit_valid_months into v_rewards, v_months from public.referral_campaigns where id = a.campaign_id;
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
        select sum(amount) into v_credits from public.referral_credit_grants where attribution_id = a.id and user_id = v_user and revoked_at is null;
        if w.days is not null then
          v_title := format('You earned %s days of %s', w.days, case w.plan when 'household' then 'VIP' else 'Personal' end);
          v_body := case when v_user = a.invitee_id then 'Thank you for using OneLedger. ' when w.bonus then 'Another friend is up and running, and you reached a bonus. ' else 'A friend you invited is up and running. ' end
            || case when w.saved then 'Your free days are saved and start when your current plan ends.' else 'Your free days are added for you; there is nothing to pay.' end;
        elsif v_credits is not null then
          v_title := format('You earned %s credits', v_credits);
          v_body := format('A friend you invited is up and running. Use your credits for statements and reports once your plan''s run out. They last %s months.', v_months);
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

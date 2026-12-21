-- Referral credits on the OneLedger Credits ledger (owner decision of 20 December 2026).
--
-- A free-days campaign may now also say what each friend PAST the free-days limit earns the
-- inviter: referral_credits OneLedger Credits, lasting referral_credit_days (default 5 and 180,
-- set per campaign in the console and fixed once it starts). So with max_rewards_per_referrer = 1
-- the first friend earns free days and every later friend earns credits. They are ordinary
-- 'referral' lots in credit_lots, spent like any other reward credits.
--
-- The lot's source_key is the one a credits campaign uses, so referral_credit_take_back (revoke),
-- referral_campaign_stats and the "You earned" notice need nothing new.
--
-- Credits are promised (referral_terms) and paid (referral_award) only while credit_controls is on,
-- through the one helper referral_later_credits. Today that is off, so applying this changes
-- nothing anyone sees or gets.
--
-- Re-issued from 20270325000400: referral_award, referral_terms, console_referral_campaign_save,
-- notify_financial_activity. From 20270317000000: my_referral_summary (adds "credits").
-- Undo: restore those five bodies and drop referral_later_credits.

-- How many credits a friend past the free-days limit earns in this campaign right now: 0 unless the
-- campaign gives free days, sets an amount, and the credits ledger is switched on.
create function public.referral_later_credits(c public.referral_campaigns) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select case when c.reward_mode = 'premium_days' and coalesce(c.referral_credits, 0) > 0
              and coalesce((select enabled from public.credit_controls), false)
         then c.referral_credits else 0 end;
$$;
revoke all on function public.referral_later_credits(public.referral_campaigns) from public, anon, authenticated;

create or replace function public.referral_award(p_campaign public.referral_campaigns, p_attribution public.referral_attributions, p_actor uuid) returns void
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
    elsif public.referral_later_credits(p_campaign) > 0 then
      -- Past the free-days limit: credits for this friend, never more free time. The same key as a
      -- credits campaign, so take-back, stats and the notice all find it.
      perform public.credit_grant_internal(p_attribution.referrer_id, 'referral', p_campaign.referral_credits,
        now() + make_interval(days => coalesce(p_campaign.referral_credit_days, 180)),
        'reward:referral_qualified:' || p_attribution.referrer_id || ':' || p_campaign.id || ':' || p_attribution.id,
        null, 'Referral reward');
      v_issued := true;
    end if;
    perform public.referral_sync_milestones(p_campaign, p_attribution.referrer_id, p_attribution.id);
    update public.referral_attributions set reward_status = case when v_issued then 'issued' else 'none' end
      where id = p_attribution.id;
    for v_user in select u from unnest(array[p_attribution.referrer_id, p_attribution.invitee_id]) u order by u loop
      perform public.referral_schedule_rewards(v_user);
    end loop;
  end if;
  if p_campaign.reward_mode = 'credits' then
    update public.referral_attributions set reward_status =
        case when public.referral_credit_grant(p_campaign, p_attribution) then 'issued' else 'none' end
      where id = p_attribution.id;
  end if;
  insert into public.referral_events (attribution_id, actor_id, event_type) values (p_attribution.id, p_actor, 'qualified');
end $$;
revoke all on function public.referral_award(public.referral_campaigns, public.referral_attributions, uuid) from public, anon, authenticated;

create or replace function public.referral_terms(c public.referral_campaigns) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select case when c.reward_mode = 'credits' then jsonb_build_object(
    'headline', c.headline, 'message', c.message, 'reward', 'credits',
    'credits', coalesce(c.referral_credits, (select credits from public.credit_reward_rules where event = 'referral_qualified')),
    'credit_days', case when c.referral_credits is null
      then (select expires_days from public.credit_reward_rules where event = 'referral_qualified') else c.referral_credit_days end,
    'qualify_transactions', c.qualify_transactions, 'qualify_active_days', c.qualify_active_days,
    'qualify_within_days', c.qualify_within_days, 'claim_window_days', c.claim_window_days,
    'max_rewards', c.max_rewards_per_referrer, 'reviewed', c.review_mode = 'manual', 'ends_at', c.ends_at)
  when c.reward_mode = 'premium_days' then jsonb_build_object(
    'headline', c.headline, 'message', c.message, 'plan', c.reward_plan,
    'referrer_days', c.referrer_days, 'friend_days', c.friend_days, 'milestones', c.milestones,
    'qualify_transactions', c.qualify_transactions, 'qualify_active_days', c.qualify_active_days,
    'qualify_within_days', c.qualify_within_days, 'claim_window_days', c.claim_window_days,
    'max_rewards', c.max_rewards_per_referrer, 'reviewed', c.review_mode = 'manual', 'ends_at', c.ends_at,
    -- Promised only while they are paid: the same test referral_award uses.
    'credits_per_friend', public.referral_later_credits(c),
    'credit_valid_months', greatest(1, round(coalesce(c.referral_credit_days, 180) / 30.0))::integer) end;
$$;
revoke all on function public.referral_terms(public.referral_campaigns) from public, anon, authenticated;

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
    -- The stored amount is only ever set through credits_per_friend below, never directly.
    n.referral_credits := old.referral_credits; n.referral_credit_days := old.referral_credit_days;
    -- Credits for friends past the free-days limit come as credits_per_friend (0 = none) and
    -- credit_valid_months; a credits campaign fixes its own amount when it starts.
    if n.reward_mode = 'premium_days' and p_terms ? 'credits_per_friend' then
      if (p_terms ->> 'credits_per_friend')::integer not between 0 and 100
         or coalesce((p_terms ->> 'credit_valid_months')::integer, 6) not between 1 and 24 then
        raise exception 'invalid_campaign' using errcode = '22023';
      end if;
      n.referral_credits := nullif((p_terms ->> 'credits_per_friend')::integer, 0);
      n.referral_credit_days := case when n.referral_credits is null then null
        else coalesce((p_terms ->> 'credit_valid_months')::integer, 6) * 30 end;
    end if;
    if old.launched_at is not null then
      if n.max_referrals < old.joined_count or n.ends_at <= now() then raise exception 'invalid_campaign' using errcode = '22023'; end if;
      if n.max_referrals > old.max_referrals or n.max_rewards_per_referrer > old.max_rewards_per_referrer
         or (old.ends_at is not null and (n.ends_at is null or n.ends_at > old.ends_at)) then
        perform public.console_assert('launch_referrals');
      end if;
      if n.max_rewards_per_referrer < old.max_rewards_per_referrer then raise exception 'terms_locked' using errcode = '22023'; end if;
      if (n.reward_mode, n.reward_plan, n.referrer_days, n.friend_days, n.milestones, n.qualify_transactions, n.qualify_active_days, n.qualify_within_days, n.claim_window_days, n.review_mode, n.starts_at, n.referral_credits, n.referral_credit_days)
         is distinct from (old.reward_mode, old.reward_plan, old.referrer_days, old.friend_days, old.milestones, old.qualify_transactions, old.qualify_active_days, old.qualify_within_days, old.claim_window_days, old.review_mode, old.starts_at, old.referral_credits, old.referral_credit_days) then
        raise exception 'terms_locked' using errcode = '22023';
      end if;
      update public.referral_campaigns set name = n.name, headline = n.headline, message = n.message, ends_at = n.ends_at,
        max_referrals = n.max_referrals, max_rewards_per_referrer = n.max_rewards_per_referrer where id = p_id;
    else
      if n.reward_mode is null or n.reward_mode not in ('premium_days', 'credits') then n.reward_mode := 'disabled'; end if;
      if n.reward_mode <> 'premium_days' then
        n.milestones := '[]'::jsonb; n.reward_plan := null; n.referrer_days := 0; n.friend_days := 0;
      end if;
      -- A credits campaign pays the inviter for at most ten friends (owner, 19 December 2026).
      if n.reward_mode = 'credits' then n.max_rewards_per_referrer := least(coalesce(n.max_rewards_per_referrer, 10), 10); end if;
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
        referral_credits = case when n.reward_mode = 'premium_days' then n.referral_credits end,
        referral_credit_days = case when n.reward_mode = 'premium_days' then n.referral_credit_days end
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

  -- Credits earned by inviting, from either kind of campaign. Taken-back ones are left out of "earned".
  select coalesce(sum(l.remaining) filter (where l.expires_at is null or l.expires_at > now()), 0)::integer as remaining,
         min(l.expires_at) filter (where l.remaining > 0 and l.expires_at > now()) as next_expiry,
         coalesce(sum(l.granted) filter (where coalesce(a.status, '') <> 'revoked'), 0)::integer as earned
    into v_credits from public.credit_lots l
    left join public.referral_attributions a on a.id::text = split_part(l.source_key, ':', 5)
    where l.user_id = v_me and l.origin = 'referral' and starts_with(l.source_key, 'reward:referral_qualified:');
  c := public.referral_live_campaign();
  v_out := jsonb_build_object('available', c.id is not null, 'rewards_enabled', coalesce(c.reward_mode = 'premium_days', false),
    'can_apply', public.referral_can_apply(v_me, c),
    'rewards', coalesce((select jsonb_agg(to_jsonb(x) order by x.earned_at desc) from (
      select id, kind, milestone_friends, plan, days, starts_at, ends_at, created_at as earned_at,
        case when status <> 'active' then status when ends_at <= now() then 'used'
             when starts_at > now() then 'scheduled' else 'running' end as status
      from public.referral_rewards where user_id = v_me order by created_at desc limit 50) x), '[]'::jsonb),
    'credits', jsonb_build_object('remaining', v_credits.remaining, 'next_expiry', v_credits.next_expiry, 'earned', v_credits.earned));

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
  v_credits boolean;
  v_amount integer;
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
    select reward_mode = 'premium_days', reward_mode = 'credits' into v_rewards, v_credits from public.referral_campaigns where id = a.campaign_id;
    -- Each person is told about their own side only, in their own personal Space. The other
    -- person is never named.
    foreach v_user in array array[a.referrer_id, a.invitee_id] loop
      v_title := 'Invitation update';
      v_body := 'Open Invite friends to see where your invitations stand.';
      if new.event_type = 'attributed' then
        if not (v_rewards or v_credits) or v_user = a.invitee_id then continue; end if;
        v_title := 'A friend joined';
        v_body := 'Someone joined with your invitation. They count once they have used OneLedger for a few days.';
      elsif new.event_type = 'qualified' and v_credits then
        if v_user = a.referrer_id then
          select granted into v_amount from public.credit_lots where source_key =
            'reward:referral_qualified:' || a.referrer_id || ':' || a.campaign_id || ':' || a.id;
          if found then v_title := format('You earned %s OneLedger Credits', v_amount); end if;
          v_body := 'A friend you invited is up and running.';
        end if;
      elsif new.event_type = 'qualified' and v_rewards then
        select sum(days) as days, max(plan) as plan, bool_or(kind = 'milestone') as bonus, bool_or(status = 'saved') as saved
          into w from public.referral_rewards where attribution_id = a.id and user_id = v_user and status <> 'revoked';
        if v_user = a.referrer_id and w.days is null then
          select granted into v_amount from public.credit_lots where source_key =
            'reward:referral_qualified:' || a.referrer_id || ':' || a.campaign_id || ':' || a.id;
        else
          v_amount := null;
        end if;
        if v_amount is not null then
          v_title := format('You earned %s OneLedger Credits', v_amount);
          v_body := 'A friend you invited is up and running. Use the credits for statements, reports and more.';
        elsif w.days is not null then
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

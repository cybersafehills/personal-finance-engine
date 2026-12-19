-- Referral campaigns that pay OneLedger Credits, and the staff-awarded feedback reward.
-- Owner decisions of 19 December 2026 (relayed by the release session).
--
-- What applying this changes for anyone today: NOTHING. No campaign uses the new mode, a credits
-- campaign cannot be started while credits or the referral reward are off, and both stay off.
--
--   * reward_mode 'credits': friends qualify as usual, nobody gets premium days, and the INVITER
--     gets the referral_qualified credits (amount and expiry fixed when the campaign first starts),
--     for at most 10 friends per campaign. A revoked referral takes back only the unspent part of
--     that reward and frees the place.
--   * Only a 'credits' campaign pays credits. Premium-days and no-reward campaigns never do.
--   * Feedback: staff award it in the console, once per person per feedback reference.
--
-- Every re-issued function starts from its body in 20270317000000.
-- Undo: end any credits campaign, then restore those functions from 20270317000000 and drop
--   referral_credits_payable, referral_credit_grant, referral_credit_take_back,
--   console_credit_feedback_award and the two referral_campaigns columns.

drop trigger referral_credit_reward on public.referral_attributions;
drop function public.trg_referral_credit_reward();

alter table public.referral_campaigns
  drop constraint referral_campaigns_reward_mode_check,
  add constraint referral_campaigns_reward_mode_check check (reward_mode in ('disabled', 'premium_days', 'credits')),
  add column referral_credits integer check (referral_credits > 0),
  add column referral_credit_days integer check (referral_credit_days > 0),
  -- Also holds for a running campaign, whose limits the Platform Owner may still change.
  add constraint referral_campaign_credits_cap check (reward_mode <> 'credits' or max_rewards_per_referrer <= 10),
  drop constraint referral_campaign_reward_complete,
  add constraint referral_campaign_reward_complete check (
    reward_mode <> 'premium_days' or (reward_plan is not null and referrer_days + friend_days > 0));

create function public.referral_credits_payable() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select enabled from public.credit_controls), false)
    and coalesce((select enabled and credits > 0 from public.credit_reward_rules where event = 'referral_qualified'), false);
$$;

-- Pays the inviter once for one friend. The caller holds the campaign lock, so the cap can't be raced.
-- The count reads the lots, which outlive a friend who deletes their account.
create function public.referral_credit_grant(p_campaign public.referral_campaigns, p_attribution public.referral_attributions)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare v_prefix text := 'reward:referral_qualified:' || p_attribution.referrer_id || ':' || p_campaign.id || ':';
begin
  if p_campaign.referral_credits is null or not public.referral_credits_payable() then return false; end if;
  if (select count(*) from public.credit_lots l where l.user_id = p_attribution.referrer_id and starts_with(l.source_key, v_prefix)
        and not exists (select 1 from public.referral_attributions a
          where a.id::text = split_part(l.source_key, ':', 5) and a.status = 'revoked')) >= p_campaign.max_rewards_per_referrer then
    return false;
  end if;
  perform public.credit_grant_internal(p_attribution.referrer_id, 'referral', p_campaign.referral_credits,
    case when p_campaign.referral_credit_days is null then null else now() + make_interval(days => p_campaign.referral_credit_days) end,
    v_prefix || p_attribution.id, null, 'Referral reward');
  return true;
end $$;

-- The pack refund rule: only what is still unspent is removed, never below zero. Credits of this
-- reward sitting in an open hold are reported as held and return if that hold is given back.
create function public.referral_credit_take_back(p_user uuid, p_campaign uuid, p_attribution uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_lot public.credit_lots; v_held integer;
begin
  if not exists (select 1 from public.credit_accounts where user_id = p_user) then return null; end if;
  perform public.credit_lock_account(p_user);
  select * into v_lot from public.credit_lots
    where source_key = 'reward:referral_qualified:' || p_user || ':' || p_campaign || ':' || p_attribution for update;
  if not found then return null; end if;
  select coalesce(sum(rl.amount), 0)::integer into v_held from public.credit_reservation_lots rl
    join public.credit_reservations r on r.id = rl.reservation_id where rl.lot_id = v_lot.id and r.status = 'reserved';
  if v_lot.remaining > 0 then
    update public.credit_lots set remaining = 0 where id = v_lot.id;
    insert into public.credit_ledger (user_id, lot_id, entry_type, amount, origin, actor, reason)
      values (p_user, v_lot.id, 'adjust', -v_lot.remaining, 'referral', auth.uid(), 'Referral reward taken back: unspent credits removed');
  end if;
  return jsonb_build_object('removed', v_lot.remaining, 'held', v_held,
    'spent', greatest(v_lot.granted - v_lot.remaining - v_held, 0));
end $$;

revoke all on function public.referral_credits_payable(),
  public.referral_credit_grant(public.referral_campaigns, public.referral_attributions),
  public.referral_credit_take_back(uuid, uuid, uuid) from public, anon, authenticated;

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
    'max_rewards', c.max_rewards_per_referrer, 'reviewed', c.review_mode = 'manual', 'ends_at', c.ends_at) end;
$$;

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
      if (n.reward_mode, n.reward_plan, n.referrer_days, n.friend_days, n.milestones, n.qualify_transactions, n.qualify_active_days, n.qualify_within_days, n.claim_window_days, n.review_mode, n.starts_at)
         is distinct from (old.reward_mode, old.reward_plan, old.referrer_days, old.friend_days, old.milestones, old.qualify_transactions, old.qualify_active_days, old.qualify_within_days, old.claim_window_days, old.review_mode, old.starts_at) then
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

create or replace function public.console_referral_campaign_action(p_id uuid, p_action text) returns text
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
    if c.reward_mode = 'credits' then
      if not public.referral_credits_payable() then raise exception 'credits_reward_off' using errcode = '55000'; end if;
      -- The amount people were invited with is fixed at the first start.
      update public.referral_campaigns set
          referral_credits = (select credits from public.credit_reward_rules where event = 'referral_qualified'),
          referral_credit_days = (select expires_days from public.credit_reward_rules where event = 'referral_qualified')
        where id = p_id and referral_credits is null;
    end if;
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

create or replace function public.referral_evaluate(p_id uuid) returns text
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

  -- Credits can't be paid while they are off: the friend keeps waiting, so nothing is lost.
  if v_met and c.reward_mode = 'credits' and not public.referral_credits_payable() then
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

create or replace function public.console_review_referral(p_id uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.referral_attributions; c public.referral_campaigns; v_role text; v_user uuid; v_note text := nullif(btrim(p_note), ''); v_taken jsonb;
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
  if p_status = 'qualified' and c.reward_mode = 'credits' and not public.referral_credits_payable() then
    raise exception 'credits_reward_off' using errcode = '55000';
  end if;
  update public.referral_attributions set staff_note = left(v_note, 500) where id = p_id;
  if p_status = 'qualified' then
    perform public.referral_award(c, a, auth.uid());
  else
    update public.referral_attributions set status = p_status, updated_at = now(),
      reward_status = case when c.reward_mode = 'disabled' then 'disabled' when p_status = 'revoked' then 'revoked' else 'none' end where id = p_id;
    if p_status = 'revoked' then
      v_taken := public.referral_credit_take_back(a.referrer_id, a.campaign_id, a.id);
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
    jsonb_build_object('campaign_id', c.id, 'note', v_note, 'credits', v_taken));
end; $$;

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

create or replace function public.referral_campaign_stats(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'credits', (select coalesce(sum(l.granted), 0) from public.referral_attributions a join public.credit_lots l
      on l.source_key = 'reward:referral_qualified:' || a.referrer_id || ':' || a.campaign_id || ':' || a.id
      where a.campaign_id = p_id and a.status = 'qualified'),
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

-- Feedback participation: a person on the team decides what counts and names it (a ticket or survey
-- reference). Once per person per reference; audited; nobody can award themselves.
create function public.console_credit_feedback_award(p_user uuid, p_reference text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text; v_ref text := lower(btrim(coalesce(p_reference, ''))); v_lot uuid;
begin
  v_role := public.console_assert('manage_credits');
  if v_ref !~ '^[a-z0-9][a-z0-9._-]{2,79}$' then raise exception 'invalid_reference' using errcode = '22023'; end if;
  if p_user = auth.uid() then raise exception 'cannot_adjust_own_credits' using errcode = '42501'; end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'unknown_customer' using errcode = '22023'; end if;
  perform public.credit_lock_account(p_user);
  if exists (select 1 from public.credit_lots where source_key = 'reward:feedback_participation:' || p_user || ':' || v_ref) then
    return jsonb_build_object('status', 'already');
  end if;
  v_lot := public.credit_award_event(p_user, 'feedback_participation', v_ref);
  if v_lot is null then return jsonb_build_object('status', 'off'); end if;
  perform public.console_audit_internal(v_role, 'credits.feedback_awarded', 'user', left(p_user::text, 8), 'success',
    jsonb_build_object('reference', v_ref, 'lot_id', v_lot));
  return jsonb_build_object('status', 'granted');
end $$;
revoke all on function public.console_credit_feedback_award(uuid, text) from public, anon;
grant execute on function public.console_credit_feedback_award(uuid, text) to authenticated;

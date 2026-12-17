-- What the StoreKit client needs from the purchase boundary. DARK: enables nothing.
--
--  1. Ask to Buy and bank approval can take a day or more; a 30-minute intent would refuse the
--     paid transaction that follows. The window is now three days, measured at purchase time.
--  2. A subscription that has ENDED can be taken over by a new purchase from the same Apple
--     Account for another Space. Before this, that customer was charged and got nothing.
--  3. Switching auto-renew off and on during a trial keeps it recorded as a trial.
--
-- The function body is 20270315000400's with those three changes.
alter table public.subscription_purchase_intents alter column expires_at set default now() + interval '3 days';

create or replace function public.apply_verified_subscription_event(p_intent uuid,p_provider text,p_event_id text,
  p_subscription_ref text,p_product text,p_status text,p_period_end timestamptz,p_occurred_at timestamptz,p_environment text) returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare intent public.subscription_purchase_intents; sub public.verified_subscriptions; tier text; sid uuid; commercial text; trial_user uuid;
begin
  if p_environment is null or p_environment not in ('production','sandbox') then raise exception 'invalid_event' using errcode='22023'; end if;
  if not exists(select 1 from public.subscription_provider_controls where provider=p_provider and enabled) then raise exception 'billing_unavailable' using errcode='55000'; end if;
  -- Independent second boundary (Phase 4): sandbox is refused unless this provider's database switch is on,
  -- whatever the web environment says and whatever the allowlist holds.
  if p_environment='sandbox' and not exists(select 1 from public.subscription_provider_controls where provider=p_provider and allow_sandbox) then
    raise exception 'sandbox_disabled' using errcode='55000'; end if;
  if p_status is null or p_status not in ('trialing','active','pending','past_due','cancelled','expired','refunded','revoked')
    or p_occurred_at is null or p_occurred_at>now()+interval '5 minutes'
    or p_event_id is null or length(p_event_id) not between 1 and 200
    or p_subscription_ref is null or length(p_subscription_ref) not between 1 and 200 then raise exception 'invalid_event' using errcode='22023'; end if;
  if p_status in ('active','trialing','cancelled','past_due') and p_period_end is null then raise exception 'missing_period' using errcode='22023'; end if;
  select * into intent from public.subscription_purchase_intents where id=p_intent and provider=p_provider;
  if not found then raise exception 'unknown_purchase_intent' using errcode='22023'; end if;
  perform 1 from public.workspace_plans where workspace_id=intent.workspace_id for update;
  if p_environment='sandbox' and not exists(select 1 from public.billing_sandbox_spaces where workspace_id=intent.workspace_id) then
    raise exception 'sandbox_space_not_allowed' using errcode='42501';
  end if;
  -- A sandbox event never touches a Space that holds a live production subscription.
  if p_environment='sandbox' and exists(select 1 from public.verified_subscriptions where workspace_id=intent.workspace_id
      and environment='production' and status in ('trialing','active','past_due','cancelled')) then
    raise exception 'environment_mismatch' using errcode='42501';
  end if;
  if exists(select 1 from public.subscription_provider_events where provider=p_provider and event_id=p_event_id) then return 'duplicate'; end if;
  select * into sub from public.verified_subscriptions where provider=p_provider and provider_subscription_id=p_subscription_ref for update;
  if found then
    if sub.environment<>p_environment then raise exception 'environment_mismatch' using errcode='42501'; end if;
    if sub.workspace_id<>intent.workspace_id or sub.user_id<>intent.user_id then
      -- Apple keeps one original transaction per Apple Account for the whole group, so a person whose
      -- earlier subscription ENDED and who now buys for another Space or OneLedger account arrives
      -- here with the same reference. Their new, unexpired intent plus Apple's signature is the proof.
      -- A subscription that is still current never moves.
      if not (sub.status in ('expired','refunded','revoked') or (sub.status in ('active','trialing','cancelled') and sub.period_end<=now()))
        or p_status not in ('active','trialing') or p_period_end<=now() or p_occurred_at<=sub.provider_occurred_at
        or intent.created_at<=sub.provider_occurred_at or intent.expires_at<p_occurred_at or intent.product_id<>p_product
      then raise exception 'subscription_ownership_conflict' using errcode='42501'; end if;
    end if;
  -- Measured against when Apple says it happened, so a payload delivered or re-applied late still counts.
  elsif intent.expires_at<p_occurred_at or intent.product_id<>p_product then raise exception 'purchase_intent_expired_or_mismatched' using errcode='22023'; end if;
  if not exists(select 1 from public.workspace_memberships where workspace_id=intent.workspace_id and user_id=intent.user_id and status='active' and role='owner') then raise exception 'owner_required' using errcode='42501'; end if;
  select plan_code into commercial from public.subscription_products where id=p_product;
  if commercial is null then raise exception 'unknown_product' using errcode='22023'; end if;
  if p_status='trialing' and commercial='business' then raise exception 'business_trial_not_allowed' using errcode='22023'; end if;
  if sub.id is not null and p_occurred_at<=sub.provider_occurred_at then
    insert into public.subscription_provider_events(provider,event_id,subscription_id,outcome,environment) values(p_provider,p_event_id,sub.id,'stale',p_environment); return 'stale';
  end if;
  if p_environment='production' then
    if p_status='trialing' and exists(select 1 from public.subscription_trial_history where user_id=intent.user_id and subscription_id is distinct from sub.id) then raise exception 'trial_already_used' using errcode='23514'; end if;
    -- Turning auto-renew off and on again during one trial is the same trial, not a second one.
    if p_status='trialing' and sub.id is not null and sub.status<>'trialing'
      and not (sub.status='cancelled' and sub.period_end=p_period_end
        and exists(select 1 from public.subscription_trial_history where user_id=intent.user_id and subscription_id=sub.id)) then raise exception 'trial_already_used' using errcode='23514'; end if;
  end if;
  insert into public.verified_subscriptions(user_id,workspace_id,product_id,provider,provider_subscription_id,status,period_end,provider_occurred_at,environment)
    values(intent.user_id,intent.workspace_id,p_product,p_provider,p_subscription_ref,p_status,p_period_end,p_occurred_at,p_environment)
    on conflict(provider,provider_subscription_id) do update set user_id=excluded.user_id,workspace_id=excluded.workspace_id,
      product_id=excluded.product_id,status=excluded.status,
      period_end=excluded.period_end,provider_occurred_at=excluded.provider_occurred_at,updated_at=now() returning id into sid;
  if p_status='trialing' and p_environment='production' then
    insert into public.subscription_trial_history(user_id,subscription_id) values(intent.user_id,sid)
      on conflict(user_id) do update set subscription_id=excluded.subscription_id
        where public.subscription_trial_history.subscription_id=excluded.subscription_id
      returning user_id into trial_user;
    if trial_user is null then raise exception 'trial_already_used' using errcode='23514'; end if;
  end if;
  insert into public.subscription_provider_events(provider,event_id,subscription_id,outcome,environment) values(p_provider,p_event_id,sid,'applied',p_environment);
  if (select reconcile_entitlements from public.subscription_provider_controls where provider=p_provider) then
    tier := case commercial when 'personal' then 'personal_plus' when 'vip' then 'household' else 'business' end;
    if p_status not in ('active','trialing','cancelled') or p_period_end<=now() then tier:='free'; end if;
    update public.workspace_plans set plan=tier,assigned_by='billing',
      trial_ends_at=case when p_status='trialing' then p_period_end else null end where workspace_id=intent.workspace_id;
  end if;
  return 'applied';
end $$;
revoke all on function public.apply_verified_subscription_event(uuid,text,text,text,text,text,timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function public.apply_verified_subscription_event(uuid,text,text,text,text,text,timestamptz,timestamptz,text) to service_role;

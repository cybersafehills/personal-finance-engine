-- Sandbox / production billing isolation (release-blocking finding from Phase 2).
-- Before this migration apply_verified_subscription_event had no notion of Apple's
-- environment, so a sandbox event for a real intent changed a real Space's plan.
--
-- Rules enforced inside the database (the only boundary every caller crosses):
--   1. Every subscription and event row records its environment; it is immutable per subscription.
--   2. A sandbox event may only touch a Space on billing_sandbox_spaces (App Review / QA
--      accounts, managed by service role only). Everything else is refused, never applied.
--   3. A sandbox event can never modify, refund or revoke a production subscription and vice versa.
--   4. Sandbox trials neither consume nor read the production one-trial-per-customer claim.
--   5. Console revenue / counts report production only.
-- The 8-argument signature is kept as a production-only wrapper, so existing callers cannot
-- silently send a sandbox event down the production path.

create table public.billing_sandbox_spaces (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  note text not null check (length(note) between 1 and 200),
  added_at timestamptz not null default now()
);
alter table public.billing_sandbox_spaces enable row level security;
revoke all on public.billing_sandbox_spaces from anon, authenticated;
grant select, insert, delete on public.billing_sandbox_spaces to service_role;

alter table public.verified_subscriptions
  add column environment text not null default 'production' check (environment in ('production','sandbox'));
alter table public.subscription_provider_events
  add column environment text not null default 'production' check (environment in ('production','sandbox'));

-- A sandbox subscription must not block a real purchase on the same Space, and vice versa:
-- the one-current-subscription rule applies within an environment.
drop index public.one_current_subscription_per_space;
create unique index one_current_subscription_per_space on public.verified_subscriptions(workspace_id, environment)
  where status in ('trialing','active','past_due','cancelled');

create function public.apply_verified_subscription_event(p_intent uuid,p_provider text,p_event_id text,
  p_subscription_ref text,p_product text,p_status text,p_period_end timestamptz,p_occurred_at timestamptz,p_environment text) returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare intent public.subscription_purchase_intents; sub public.verified_subscriptions; tier text; sid uuid; commercial text; trial_user uuid;
begin
  if p_environment is null or p_environment not in ('production','sandbox') then raise exception 'invalid_event' using errcode='22023'; end if;
  if not exists(select 1 from public.subscription_provider_controls where provider=p_provider and enabled) then raise exception 'billing_unavailable' using errcode='55000'; end if;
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
    if sub.workspace_id<>intent.workspace_id or sub.user_id<>intent.user_id then raise exception 'subscription_ownership_conflict' using errcode='42501'; end if;
  elsif intent.expires_at<now() or intent.product_id<>p_product then raise exception 'purchase_intent_expired_or_mismatched' using errcode='22023'; end if;
  if not exists(select 1 from public.workspace_memberships where workspace_id=intent.workspace_id and user_id=intent.user_id and status='active' and role='owner') then raise exception 'owner_required' using errcode='42501'; end if;
  select plan_code into commercial from public.subscription_products where id=p_product;
  if commercial is null then raise exception 'unknown_product' using errcode='22023'; end if;
  if p_status='trialing' and commercial='business' then raise exception 'business_trial_not_allowed' using errcode='22023'; end if;
  if sub.id is not null and p_occurred_at<=sub.provider_occurred_at then
    insert into public.subscription_provider_events(provider,event_id,subscription_id,outcome,environment) values(p_provider,p_event_id,sub.id,'stale',p_environment); return 'stale';
  end if;
  if p_environment='production' then
    if p_status='trialing' and exists(select 1 from public.subscription_trial_history where user_id=intent.user_id and subscription_id is distinct from sub.id) then raise exception 'trial_already_used' using errcode='23514'; end if;
    if p_status='trialing' and sub.id is not null and sub.status<>'trialing' then raise exception 'trial_already_used' using errcode='23514'; end if;
  end if;
  insert into public.verified_subscriptions(user_id,workspace_id,product_id,provider,provider_subscription_id,status,period_end,provider_occurred_at,environment)
    values(intent.user_id,intent.workspace_id,p_product,p_provider,p_subscription_ref,p_status,p_period_end,p_occurred_at,p_environment)
    on conflict(provider,provider_subscription_id) do update set product_id=excluded.product_id,status=excluded.status,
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

-- Legacy signature: production only.
create or replace function public.apply_verified_subscription_event(p_intent uuid,p_provider text,p_event_id text,
  p_subscription_ref text,p_product text,p_status text,p_period_end timestamptz,p_occurred_at timestamptz) returns text
language sql security definer set search_path=public,pg_temp as $$
  select public.apply_verified_subscription_event(p_intent,p_provider,p_event_id,p_subscription_ref,p_product,p_status,p_period_end,p_occurred_at,'production')
$$;
revoke all on function public.apply_verified_subscription_event(uuid,text,text,text,text,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.apply_verified_subscription_event(uuid,text,text,text,text,text,timestamptz,timestamptz) to service_role;

-- Duplicate-purchase guard: only a live PRODUCTION subscription blocks a new purchase; a sandbox
-- one on an allowlisted test Space must not (and cannot) shadow a real one.
create or replace function public.create_subscription_intent(p_workspace uuid,p_product text,p_provider text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare result uuid; cur public.verified_subscriptions;
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace,'owner') then raise exception 'owner_required' using errcode='42501'; end if;
  if not exists(select 1 from public.subscription_provider_controls where provider=p_provider and enabled) then raise exception 'billing_unavailable' using errcode='55000'; end if;
  if not exists(select 1 from public.subscription_products where id=p_product) then raise exception 'invalid_product' using errcode='22023'; end if;
  perform 1 from public.workspace_plans where workspace_id=p_workspace for update;
  select * into cur from public.verified_subscriptions
    where workspace_id=p_workspace and environment='production' and status in ('trialing','active','past_due','cancelled')
    order by updated_at desc limit 1;
  if found then
    if cur.provider<>p_provider then raise exception 'space_already_subscribed_elsewhere' using errcode='23505'; end if;
    if cur.product_id=p_product and cur.status in ('trialing','active','past_due') then raise exception 'already_subscribed' using errcode='23505'; end if;
  end if;
  insert into public.subscription_purchase_intents(user_id,workspace_id,product_id,provider)
    values(auth.uid(),p_workspace,p_product,p_provider) returning id into result;
  return result;
end $$;

-- Expiry: an expiring SANDBOX row never downgrades a Space that now has a live production subscription.
create or replace function public.expire_verified_subscriptions() returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare sub public.verified_subscriptions; candidate record; changed integer:=0;
begin
  for candidate in select s.id,s.workspace_id,s.provider from public.verified_subscriptions s join public.subscription_provider_controls c on c.provider=s.provider
    where c.enabled and c.reconcile_entitlements and s.status in ('active','trialing','cancelled','past_due') and s.period_end<=now()
    order by s.workspace_id loop
    begin
      perform 1 from public.workspace_plans where workspace_id=candidate.workspace_id for update;
      select * into sub from public.verified_subscriptions where id=candidate.id
        and status in ('active','trialing','cancelled','past_due') and period_end<=now() for update;
      if not found then continue; end if;
      update public.verified_subscriptions set status='expired',updated_at=now() where id=sub.id;
      update public.workspace_plans set plan='free',assigned_by='billing',trial_ends_at=null
        where workspace_id=sub.workspace_id and assigned_by='billing'
          and not exists(select 1 from public.verified_subscriptions o where o.workspace_id=sub.workspace_id and o.id<>sub.id
            and o.environment='production' and o.status in ('trialing','active','cancelled') and o.period_end>now());
      insert into public.billing_audit_log(provider,original_transaction_id,action,detail)
        values(sub.provider,sub.provider_subscription_id,'expiry:expired',jsonb_build_object('previous_status',sub.status,'environment',sub.environment));
      changed:=changed+1;
    exception when others then
      insert into public.billing_audit_log(provider,original_transaction_id,action,detail)
        values(candidate.provider,null,'expiry:failed',jsonb_build_object('subscription_id',candidate.id,'sqlstate',sqlstate,'needs_review',true));
    end;
  end loop;
  return changed;
end $$;

-- Console: revenue and subscription counts are production only; sandbox is shown separately and never summed in.
create or replace function public.console_billing_overview() returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
begin
  perform public.console_assert('view_billing');
  return jsonb_build_object(
    'by_status', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select provider,status,count(*) as subscriptions from public.verified_subscriptions where environment='production' group by 1,2 order by 1,2) x),
    'trials_active', (select count(*) from public.verified_subscriptions where environment='production' and status='trialing' and period_end>now()),
    'expiring_7d', (select count(*) from public.verified_subscriptions where environment='production' and status in ('active','trialing','cancelled') and period_end between now() and now()+interval '7 days'),
    'by_product', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select product_id,count(*) as subscriptions from public.verified_subscriptions where environment='production' and status in ('active','trialing','cancelled') group by 1 order by 1) x),
    'sandbox_subscriptions', (select count(*) from public.verified_subscriptions where environment='sandbox'),
    'estimated_monthly_recurring_rwf', (select coalesce(sum(case p.billing_interval when 'weekly' then v.amount_rwf*52.0/12 when 'yearly' then v.amount_rwf/12.0 else v.amount_rwf end),0)::bigint
      from public.verified_subscriptions s join public.subscription_products p on p.id=s.product_id
      join lateral (select amount_rwf from public.subscription_price_versions pv where pv.product_id=s.product_id and pv.publication_status='published' and pv.effective_from<=now() order by pv.effective_from desc,pv.version desc limit 1) v on true
      where s.environment='production' and s.status in ('active','cancelled')),
    'revenue_basis', 'production only; list price of currently paid subscriptions, normalised to a month; excludes trials, sandbox, tax, store fees and refunds');
end $$;

create or replace function public.console_billing_activity(p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
declare n integer := least(greatest(coalesce(p_limit,50),1),200);
begin
  perform public.console_assert('view_billing');
  return jsonb_build_object(
    'transactions', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select recorded_at,provider,kind,product_key,environment,period_end,'...'||right(original_transaction_id,4) as subscription_ref
      from public.billing_transactions order by recorded_at desc limit n) x),
    'refunds_and_revocations', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select recorded_at,provider,kind,product_key,environment,'...'||right(original_transaction_id,4) as subscription_ref
      from public.billing_transactions where kind in ('refund','revoke') and environment='production' order by recorded_at desc limit n) x),
    'payment_failures', (select count(*) from public.verified_subscriptions where environment='production' and status='past_due'),
    'event_outcomes', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select provider,environment,outcome,count(*) as events from public.subscription_provider_events group by 1,2,3) x),
    'audit_actions', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select action,count(*) as occurrences from public.billing_audit_log where at>now()-interval '30 days' group by 1 order by 2 desc limit 30) x));
end $$;

-- Two-step verification covers every table (20270312000000).
select public.enforce_session_assurance_on('public.billing_sandbox_spaces');

-- Reconciles PR #309's ownership/settlement/audit design with the existing versioned
-- catalog. No second price catalog, manual paid grant, provider endpoint or active control.
create table public.subscription_provider_controls (
  provider text primary key check(provider in ('apple','google','irembo')),
  enabled boolean not null default false,
  reconcile_entitlements boolean not null default false
);
insert into public.subscription_provider_controls(provider) values('apple'),('google'),('irembo');

create table public.subscription_purchase_intents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id text not null references public.subscription_products(id),
  provider text not null references public.subscription_provider_controls(provider),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '30 minutes'
);
create table public.verified_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id text not null references public.subscription_products(id),
  provider text not null references public.subscription_provider_controls(provider),
  provider_subscription_id text not null check(length(provider_subscription_id) between 1 and 200),
  status text not null check(status in ('trialing','active','pending','past_due','cancelled','expired','refunded','revoked')),
  period_end timestamptz,
  provider_occurred_at timestamptz not null,
  updated_at timestamptz not null default now(),
  unique(provider,provider_subscription_id)
);
create unique index one_current_subscription_per_space on public.verified_subscriptions(workspace_id)
  where status in ('trialing','active','past_due','cancelled');
create table public.subscription_provider_events (
  provider text not null references public.subscription_provider_controls(provider),
  event_id text not null check(length(event_id) between 1 and 200),
  subscription_id uuid references public.verified_subscriptions(id) on delete set null,
  outcome text not null check(outcome in ('applied','stale')),
  received_at timestamptz not null default now(),
  primary key(provider,event_id)
);
create table public.subscription_trial_history (
  user_id uuid primary key references auth.users(id) on delete cascade,
  subscription_id uuid references public.verified_subscriptions(id) on delete set null,
  started_at timestamptz not null default now()
);
-- Every table is RLS enabled with no browser grants. Owner/member reads go through
-- narrow RPCs; writes only through the authenticated intent or service verification boundary.
alter table public.subscription_provider_controls enable row level security;
alter table public.subscription_purchase_intents enable row level security;
alter table public.verified_subscriptions enable row level security;
alter table public.subscription_provider_events enable row level security;
alter table public.subscription_trial_history enable row level security;
revoke all on public.subscription_provider_controls,public.subscription_purchase_intents,public.verified_subscriptions,public.subscription_provider_events,public.subscription_trial_history from anon,authenticated;

create function public.create_subscription_intent(p_workspace uuid,p_product text,p_provider text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare result uuid;
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace,'owner') then raise exception 'owner_required' using errcode='42501'; end if;
  if not exists(select 1 from public.subscription_provider_controls where provider=p_provider and enabled) then raise exception 'billing_unavailable' using errcode='55000'; end if;
  if not exists(select 1 from public.subscription_products where id=p_product) then raise exception 'invalid_product' using errcode='22023'; end if;
  insert into public.subscription_purchase_intents(user_id,workspace_id,product_id,provider)
    values(auth.uid(),p_workspace,p_product,p_provider) returning id into result;
  return result;
end $$;
revoke all on function public.create_subscription_intent(uuid,text,text) from public,anon;
grant execute on function public.create_subscription_intent(uuid,text,text) to authenticated;

-- This RPC is NOT a webhook. Only a future trusted adapter that verifies the provider's
-- signed event/transaction and canonical state may call it. No HTTP route calls it today.
create function public.apply_verified_subscription_event(p_intent uuid,p_provider text,p_event_id text,
  p_subscription_ref text,p_product text,p_status text,p_period_end timestamptz,p_occurred_at timestamptz) returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare intent public.subscription_purchase_intents; sub public.verified_subscriptions; tier text; outcome text; sid uuid; commercial text; trial_user uuid;
begin
  if not exists(select 1 from public.subscription_provider_controls where provider=p_provider and enabled) then raise exception 'billing_unavailable' using errcode='55000'; end if;
  if p_status is null or p_status not in ('trialing','active','pending','past_due','cancelled','expired','refunded','revoked')
    or p_occurred_at is null or p_occurred_at>now()+interval '5 minutes'
    or p_event_id is null or length(p_event_id) not between 1 and 200
    or p_subscription_ref is null or length(p_subscription_ref) not between 1 and 200 then raise exception 'invalid_event' using errcode='22023'; end if;
  if p_status in ('active','trialing','cancelled','past_due') and p_period_end is null then raise exception 'missing_period' using errcode='22023'; end if;
  select * into intent from public.subscription_purchase_intents where id=p_intent and provider=p_provider;
  if not found then raise exception 'unknown_purchase_intent' using errcode='22023'; end if;
  -- Serialize retries, distinct events and all provider grants for this Space.
  perform 1 from public.workspace_plans where workspace_id=intent.workspace_id for update;
  if exists(select 1 from public.subscription_provider_events where provider=p_provider and event_id=p_event_id) then return 'duplicate'; end if;
  select * into sub from public.verified_subscriptions where provider=p_provider and provider_subscription_id=p_subscription_ref for update;
  if found then
    if sub.workspace_id<>intent.workspace_id or sub.user_id<>intent.user_id then raise exception 'subscription_ownership_conflict' using errcode='42501'; end if;
  elsif intent.expires_at<now() or intent.product_id<>p_product then raise exception 'purchase_intent_expired_or_mismatched' using errcode='22023'; end if;
  if not exists(select 1 from public.workspace_memberships where workspace_id=intent.workspace_id and user_id=intent.user_id and status='active' and role='owner') then raise exception 'owner_required' using errcode='42501'; end if;
  select plan_code into commercial from public.subscription_products where id=p_product;
  if commercial is null then raise exception 'unknown_product' using errcode='22023'; end if;
  if p_status='trialing' and commercial='business' then raise exception 'business_trial_not_allowed' using errcode='22023'; end if;
  if sub.id is not null and p_occurred_at<=sub.provider_occurred_at then
    insert into public.subscription_provider_events(provider,event_id,subscription_id,outcome) values(p_provider,p_event_id,sub.id,'stale'); return 'stale';
  end if;
  if p_status='trialing' and exists(select 1 from public.subscription_trial_history where user_id=intent.user_id and subscription_id is distinct from sub.id) then raise exception 'trial_already_used' using errcode='23514'; end if;
  if p_status='trialing' and sub.id is not null and sub.status<>'trialing' then raise exception 'trial_already_used' using errcode='23514'; end if;
  insert into public.verified_subscriptions(user_id,workspace_id,product_id,provider,provider_subscription_id,status,period_end,provider_occurred_at)
    values(intent.user_id,intent.workspace_id,p_product,p_provider,p_subscription_ref,p_status,p_period_end,p_occurred_at)
    on conflict(provider,provider_subscription_id) do update set product_id=excluded.product_id,status=excluded.status,
      period_end=excluded.period_end,provider_occurred_at=excluded.provider_occurred_at,updated_at=now() returning id into sid;
  if p_status='trialing' then
    -- A unique customer claim serializes trial starts across different Spaces.
    -- A retry for this subscription is allowed; a competing subscription rolls back.
    insert into public.subscription_trial_history(user_id,subscription_id) values(intent.user_id,sid)
      on conflict(user_id) do update set subscription_id=excluded.subscription_id
        where public.subscription_trial_history.subscription_id=excluded.subscription_id
      returning user_id into trial_user;
    if trial_user is null then raise exception 'trial_already_used' using errcode='23514'; end if;
  end if;
  insert into public.subscription_provider_events(provider,event_id,subscription_id,outcome) values(p_provider,p_event_id,sid,'applied');
  if (select reconcile_entitlements from public.subscription_provider_controls where provider=p_provider) then
    tier := case commercial when 'personal' then 'personal_plus' when 'vip' then 'household' else 'business' end;
    if p_status not in ('active','trialing','cancelled') or p_period_end<=now() then tier:='free'; end if;
    update public.workspace_plans set plan=tier,assigned_by='billing',
      trial_ends_at=case when p_status='trialing' then p_period_end else null end where workspace_id=intent.workspace_id;
  end if;
  return 'applied';
end $$;
revoke all on function public.apply_verified_subscription_event(uuid,text,text,text,text,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.apply_verified_subscription_event(uuid,text,text,text,text,text,timestamptz,timestamptz) to service_role;

create function public.get_space_subscription(p_workspace uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace) then raise exception 'not_authorized' using errcode='42501'; end if;
  return (select jsonb_build_object('product',product_id,'provider',provider,'status',status,'period_end',period_end,'verified_at',updated_at)
    from public.verified_subscriptions where workspace_id=p_workspace order by updated_at desc limit 1);
end $$;
revoke all on function public.get_space_subscription(uuid) from public,anon;
grant execute on function public.get_space_subscription(uuid) to authenticated;

create function public.console_subscription_operations() returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
begin
  perform public.console_assert('view_pricing');
  return jsonb_build_object('controls',(select jsonb_agg(to_jsonb(c)) from public.subscription_provider_controls c),
    'states',(select coalesce(jsonb_agg(to_jsonb(s)),'[]') from (select provider,status,product_id,count(*) as subscriptions from public.verified_subscriptions group by 1,2,3) s),
    'events',(select coalesce(jsonb_agg(to_jsonb(e)),'[]') from (select provider,outcome,count(*) as events from public.subscription_provider_events group by 1,2) e));
end $$;
revoke all on function public.console_subscription_operations() from public,anon;
grant execute on function public.console_subscription_operations() to authenticated;

-- Missing-notification recovery uses only already verified end dates. Scheduling is a
-- release action, deliberately not installed by this migration. No grace period invented.
create function public.expire_verified_subscriptions() returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare sub public.verified_subscriptions; candidate record; changed integer:=0;
begin
  for candidate in select s.id,s.workspace_id from public.verified_subscriptions s join public.subscription_provider_controls c on c.provider=s.provider
    where c.enabled and c.reconcile_entitlements and s.status in ('active','trialing','cancelled','past_due') and s.period_end<=now()
    order by s.workspace_id loop
    perform 1 from public.workspace_plans where workspace_id=candidate.workspace_id for update;
    select * into sub from public.verified_subscriptions where id=candidate.id
      and status in ('active','trialing','cancelled','past_due') and period_end<=now() for update;
    if not found then continue; end if;
    update public.verified_subscriptions set status='expired',updated_at=now() where id=sub.id;
    update public.workspace_plans set plan='free',assigned_by='billing',trial_ends_at=null
      where workspace_id=sub.workspace_id and assigned_by='billing';
    changed:=changed+1;
  end loop;
  return changed;
end $$;
revoke all on function public.expire_verified_subscriptions() from public,anon,authenticated;
grant execute on function public.expire_verified_subscriptions() to service_role;

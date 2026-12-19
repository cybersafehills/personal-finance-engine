-- Three plans (Free, Personal, Business) and OneLedger Credits. Everything here is DARK.
--
-- Owner decisions this implements (18 December 2026):
--   * Public plans: Free ($0), Personal ($0.99/month or $11.99/year), Business ($5.99/month or
--     $70/year). VIP is retired from sale; weekly products are retired from sale. Nothing is deleted: Apple product ids
--     are permanent, and the stored tier 'household' (legacy VIP) keeps working for anyone who has it.
--   * Transactions are unlimited on every plan. There is NO transaction quota anywhere.
--   * Free: 1 wallet, no monthly budgets. Personal and Business: no wallet/budget/goal quota.
--   * Limits apply per Space. Sharing (members, roles) is Business; insights move to Personal.
--
-- What applying this changes for anyone today: NOTHING.
--   * plan_limit_rules is data read only while plan_enforcement_controls.enforce is true (it is false).
--   * Retired products only stop NEW purchase intents; billing is switched off and production has no
--     subscriptions (counts-only read, 18 December 2026: 0 verified subscriptions, 36 Spaces all free).
--   * credit_controls.enabled is false, and every credit service and reward rule is disabled. The
--     owner-approved prices, allowances and reward amounts are stored, but no credit can be granted,
--     spent or earned until the owner
--     sets amounts and turns the switch on (service role).
--
-- Credits are internal, non-transferable, non-cash entitlements for OneLedger digital services.
-- They belong to a PERSON (auth user), never to a Space, and are never money.
--   credit_lots          one row per grant, with its origin and expiry. Purchased lots never expire.
--   credit_ledger        append-only: every movement of every lot, attributable to a user or staff.
--   credit_reservations  reserve -> commit | release (failed delivery) | reverse (refund after commit).
--   Spending order: soonest-expiring first, purchased credits last (they never expire).
--   All writes for one person serialise on credit_accounts (FOR UPDATE), so concurrent redemptions
--   cannot overspend. Every grant carries a unique source_key, so retries and webhook replays cannot
--   grant twice; every reservation carries a per-user idempotency key, so a retried request cannot
--   charge twice.
-- Included allowances (e.g. Business PDF statements) belong to the SPACE's plan and are counted per
-- UTC calendar month in service_allowance_usage. They are computed from the plan when used, so a
-- renewal can never allocate them twice.
--
-- ROLLBACK (nothing else depends on these objects):
--   drop the functions created below, then tables credit_reservation_lots, credit_reservations,
--   credit_ledger, credit_lots, credit_accounts, service_allowance_usage, plan_service_allowances,
--   credit_reward_rules, credit_services, credit_controls; drop trigger referral_credit_reward;
--   delete console permissions 'view_credits', 'manage_credits';
--   restore create_subscription_intent from 20270315000200;
--   drop table subscription_product_sale;
--   restore plan_limit_rules: free wallets 2, budgets 2; personal_plus wallets 5, budgets 5, goals 3;
--   restore trg_plan_limit_wallets from 20270209000100 (without the service-role exemption).
--   restore apply_verified_subscription_event from 20270315000500 (Business trials refused again).

-- ---------------------------------------------------------------------------
-- 1. Plan limits (data only; enforcement stays off)
-- ---------------------------------------------------------------------------
update public.plan_limit_rules set max_count = 1 where plan = 'free' and kind = 'wallets';
update public.plan_limit_rules set max_count = 0 where plan = 'free' and kind = 'budgets';
-- Personal is no longer capped on wallets, budgets or goals. Its one-person rule stays:
-- sharing a Space is Business.
delete from public.plan_limit_rules where plan = 'personal_plus' and kind in ('wallets', 'budgets', 'goals');

-- The wallet limit is about what a customer adds, never about recording their money. Wallets the
-- platform creates for them (connector discovery, apply_connector_discovery, and any other server
-- code acting with the service role) are never refused: a refusal there would fail the discovery
-- and lose transactions. Only requests made with a customer's own session are limited.
create or replace function public.trg_plan_limit_wallets() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- Service role via the API (JWT claim) or a direct connection (SET ROLE); never a customer session.
  if coalesce(auth.jwt() ->> 'role', '') = 'service_role' or current_setting('role', true) = 'service_role' then return new; end if;
  if tg_op = 'INSERT' then
    if new.is_active and new.archived_at is null then perform public.check_plan_limit(new.workspace_id, 'wallets'); end if;
  elsif (new.is_active and new.archived_at is null) and not (old.is_active and old.archived_at is null) then
    perform public.check_plan_limit(new.workspace_id, 'wallets');
  end if;
  return new;
end $$;

comment on table public.plan_limit_rules is
  'Per stored tier: the most active wallets, budgets, goals or people. A missing row means no limit. 0 means the item cannot be created on that plan (Free budgets). Only creation is refused; existing rows are never touched. Service-role writes only. There is deliberately no transaction limit.';

-- ---------------------------------------------------------------------------
-- 2. Catalogue: what is for sale
-- ---------------------------------------------------------------------------
-- subscription_products is append-only (console_append_only), so what is on sale lives beside it.
-- A product with no row here is not for sale.
create table public.subscription_product_sale (
  product_id text primary key references public.subscription_products (id),
  sale_status text not null check (sale_status in ('for_sale', 'retired')),
  -- The approved list price in US cents. Apple charges its own storefront price; this is the
  -- reference used to configure the stores and shown on web. Null = no approved USD price.
  list_price_usd_cents integer check (list_price_usd_cents is null or list_price_usd_cents > 0),
  note text not null check (char_length(note) between 3 and 300),
  updated_at timestamptz not null default now(),
  constraint subscription_product_sale_priced check (sale_status <> 'for_sale' or list_price_usd_cents is not null)
);
insert into public.subscription_product_sale (product_id, sale_status, list_price_usd_cents, note)
select id,
       case when id in ('personal_monthly', 'personal_yearly', 'business_monthly', 'business_yearly') then 'for_sale' else 'retired' end,
       case id when 'personal_monthly' then 99 when 'personal_yearly' then 1199
               when 'business_monthly' then 599 when 'business_yearly' then 7000 end,
       case when id in ('personal_monthly', 'personal_yearly', 'business_monthly', 'business_yearly') then '2027 three-plan catalogue, owner-confirmed 18 December 2026'
            when plan_code = 'vip' then 'VIP retired from sale 18 December 2026; existing access keeps working'
            else 'Weekly retired from sale 18 December 2026' end
  from public.subscription_products;
alter table public.subscription_product_sale enable row level security;
revoke all on public.subscription_product_sale from anon, authenticated, service_role;
grant select on public.subscription_product_sale to service_role;
comment on table public.subscription_product_sale is
  'What is offered to new customers. retired = never offered again; existing subscriptions on it keep working. Service-role read; written by migrations.';

-- Body from 20270315000200, plus: a retired product cannot start a new purchase.
create or replace function public.create_subscription_intent(p_workspace uuid,p_product text,p_provider text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare result uuid; cur public.verified_subscriptions; v_status text;
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace,'owner') then raise exception 'owner_required' using errcode='42501'; end if;
  if not exists(select 1 from public.subscription_provider_controls where provider=p_provider and enabled) then raise exception 'billing_unavailable' using errcode='55000'; end if;
  if not exists(select 1 from public.subscription_products where id=p_product) then raise exception 'invalid_product' using errcode='22023'; end if;
  select sale_status into v_status from public.subscription_product_sale where product_id=p_product;
  if v_status is distinct from 'for_sale' then raise exception 'product_retired' using errcode='22023'; end if;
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

-- ---------------------------------------------------------------------------
-- 3. Credit configuration (owner-approved amounts, 18 December 2026; every switch OFF)
-- ---------------------------------------------------------------------------
create table public.credit_controls (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.credit_controls (singleton, enabled) values (true, false);
comment on table public.credit_controls is 'Master switch for OneLedger Credits. Service-role write only. Off: no reservation, no reward, no grant from the console.';

create table public.credit_services (
  service text primary key check (service in ('pdf_statement', 'specialized_report', 'ai_assessment')),
  label text not null,
  -- Null = not priced: the service cannot be paid for with credits.
  credit_cost integer check (credit_cost is null or credit_cost between 1 and 10000),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
-- Approved prices (1 credit is about US$0.10; docs/billing/credit-pricing-proposal.md). Every service
-- stays disabled: nothing can be paid for until the owner enables it and the master switch.
insert into public.credit_services (service, label, credit_cost, enabled) values
  ('pdf_statement', 'Standard PDF statement', 5, false),
  ('specialized_report', 'Specialized financial report', 15, false),
  ('ai_assessment', 'AI financial assessment', 20, false);

-- What a Space's plan includes each UTC month. A row with monthly_included null = included without
-- a number (still counted, for monitoring). No row = nothing included: credits only.
create table public.plan_service_allowances (
  plan text not null check (plan in ('free', 'personal_plus', 'household', 'business')),
  service text not null references public.credit_services (service),
  monthly_included integer check (monthly_included is null or monthly_included >= 0),
  primary key (plan, service)
);
-- Approved (owner, 18 December 2026): Business includes standard PDF statements, 5 specialized
-- reports and 3 AI assessments a month; Personal includes 2 PDF statements a month. Free has none.
-- Allowances are only used while the service and the master switch are on.
insert into public.plan_service_allowances (plan, service, monthly_included) values
  ('business', 'pdf_statement', null),
  ('business', 'specialized_report', 5),
  ('business', 'ai_assessment', 3),
  ('personal_plus', 'pdf_statement', 2);

create table public.credit_reward_rules (
  event text primary key check (event in ('welcome', 'onboarding_complete', 'referral_qualified', 'feedback_participation', 'campaign')),
  credits integer check (credits is null or credits between 1 and 10000),
  -- Promotional credits may expire; null = no expiry.
  expires_days integer check (expires_days is null or expires_days between 1 and 730),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  constraint credit_reward_amount_when_enabled check (not enabled or credits is not null)
);
-- Approved amounts and expiry (owner, 18 December 2026). Every reward stays disabled until the owner
-- switches it on; campaigns are set per campaign.
insert into public.credit_reward_rules (event, credits, expires_days, enabled) values
  ('welcome', 10, 90, false), ('onboarding_complete', 10, 90, false), ('referral_qualified', 25, 180, false),
  ('feedback_participation', 5, 90, false), ('campaign', null, null, false);

-- ---------------------------------------------------------------------------
-- 4. Credit accounting
-- ---------------------------------------------------------------------------
create table public.credit_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.credit_accounts is 'One row per person who has ever had credits. Locked FOR UPDATE by every credit write for that person.';

create table public.credit_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.credit_accounts (user_id) on delete cascade,
  origin text not null check (origin in ('promotional', 'referral', 'subscription', 'purchased', 'administrative')),
  granted integer not null check (granted > 0),
  remaining integer not null check (remaining >= 0),
  expires_at timestamptz,
  -- Idempotency: the event that caused this grant. Unique, so a replay never grants twice.
  source_key text not null unique check (char_length(source_key) between 3 and 200),
  workspace_id uuid references public.workspaces (id) on delete set null,
  granted_by uuid references auth.users (id) on delete set null,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  constraint credit_lot_remaining_le_granted check (remaining <= granted),
  -- Apple: purchased in-app currency must not expire.
  constraint credit_lot_purchased_never_expires check (origin <> 'purchased' or expires_at is null)
);
create index idx_credit_lots_user on public.credit_lots (user_id, expires_at nulls last, created_at);

create table public.credit_reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.credit_accounts (user_id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete set null,
  service text not null references public.credit_services (service),
  funding text not null check (funding in ('included', 'allowance', 'credits')),
  credits integer not null default 0 check (credits >= 0),
  period_start date,
  status text not null default 'reserved' check (status in ('reserved', 'committed', 'released', 'reversed')),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 200),
  reason text check (reason is null or char_length(reason) <= 500),
  -- Set when the service was queued (e.g. a large statement): only the worker that delivers it may
  -- settle the hold (credit_settle_delivery), so the person is charged on delivery, not on queueing.
  awaiting_delivery boolean not null default false,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  unique (user_id, idempotency_key),
  constraint credit_reservation_credits_match check ((funding = 'credits') = (credits > 0))
);
create index idx_credit_reservations_stale on public.credit_reservations (created_at) where status = 'reserved';

create table public.credit_reservation_lots (
  reservation_id uuid not null references public.credit_reservations (id) on delete cascade,
  lot_id uuid not null references public.credit_lots (id) on delete cascade,
  amount integer not null check (amount > 0),
  primary key (reservation_id, lot_id)
);

create table public.credit_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.credit_accounts (user_id) on delete cascade,
  lot_id uuid references public.credit_lots (id) on delete cascade,
  reservation_id uuid references public.credit_reservations (id) on delete cascade,
  entry_type text not null check (entry_type in ('grant', 'reserve', 'commit', 'release', 'reverse', 'expire', 'adjust')),
  -- Change to the person's available balance (signed). A commit is 0: the reserve already moved it.
  amount integer not null,
  origin text check (origin in ('promotional', 'referral', 'subscription', 'purchased', 'administrative')),
  service text,
  actor uuid references auth.users (id) on delete set null,
  reason text check (reason is null or char_length(reason) <= 500),
  created_at timestamptz not null default now()
);
create index idx_credit_ledger_user on public.credit_ledger (user_id, created_at desc);
comment on table public.credit_ledger is 'Append-only history of every credit movement. Update and delete are refused by trigger. Written only by the credit functions.';

create function public.credit_ledger_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  -- Account erasure cascades from auth.users and is the one permitted delete.
  if tg_op = 'DELETE' and not exists (select 1 from public.credit_accounts where user_id = old.user_id) then
    return old;
  end if;
  raise exception 'credit_ledger_is_append_only' using errcode = '42501';
end $$;
create trigger credit_ledger_append_only before update or delete on public.credit_ledger
  for each row execute function public.credit_ledger_append_only();

create table public.service_allowance_usage (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  service text not null references public.credit_services (service),
  period_start date not null,
  used integer not null default 0 check (used >= 0),
  primary key (workspace_id, service, period_start)
);

-- Access: people read their own lots, reservations and ledger. Nobody writes directly.
alter table public.credit_controls enable row level security;
alter table public.credit_services enable row level security;
alter table public.plan_service_allowances enable row level security;
alter table public.credit_reward_rules enable row level security;
alter table public.credit_accounts enable row level security;
alter table public.credit_lots enable row level security;
alter table public.credit_reservations enable row level security;
alter table public.credit_reservation_lots enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.service_allowance_usage enable row level security;

create policy credit_lots_own on public.credit_lots for select to authenticated using (user_id = (select auth.uid()));
create policy credit_reservations_own on public.credit_reservations for select to authenticated using (user_id = (select auth.uid()));
create policy credit_ledger_own on public.credit_ledger for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.credit_controls, public.credit_services, public.plan_service_allowances, public.credit_reward_rules,
  public.credit_accounts, public.credit_lots, public.credit_reservations, public.credit_reservation_lots,
  public.credit_ledger, public.service_allowance_usage from anon, authenticated, service_role;
grant select on public.credit_lots, public.credit_reservations, public.credit_ledger to authenticated;
grant select on public.credit_controls, public.credit_services, public.plan_service_allowances, public.credit_reward_rules,
  public.credit_accounts, public.credit_lots, public.credit_reservations, public.credit_reservation_lots,
  public.credit_ledger, public.service_allowance_usage to service_role;
-- The master switch is the one table the service role writes directly (a release action).
grant update (enabled, updated_at) on public.credit_controls to service_role;

select public.enforce_session_assurance_on('public.credit_lots');
select public.enforce_session_assurance_on('public.credit_reservations');
select public.enforce_session_assurance_on('public.credit_ledger');
-- The rest are not readable by customers at all; the policy is added so every RLS table has it.
select public.enforce_session_assurance_on('public.credit_accounts');
select public.enforce_session_assurance_on('public.credit_controls');
select public.enforce_session_assurance_on('public.credit_reservation_lots');
select public.enforce_session_assurance_on('public.credit_reward_rules');
select public.enforce_session_assurance_on('public.credit_services');
select public.enforce_session_assurance_on('public.plan_service_allowances');
select public.enforce_session_assurance_on('public.service_allowance_usage');
select public.enforce_session_assurance_on('public.subscription_product_sale');

-- ---------------------------------------------------------------------------
-- 5. Internal helpers (no client access)
-- ---------------------------------------------------------------------------
create function public.credit_period_start() returns date
language sql stable set search_path = public, pg_temp as $$
  select date_trunc('month', now() at time zone 'utc')::date;
$$;

create function public.credit_lock_account(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.credit_accounts (user_id) values (p_user) on conflict do nothing;
  perform 1 from public.credit_accounts where user_id = p_user for update;
end $$;

create function public.credit_available(p_user uuid) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum(remaining), 0)::integer from public.credit_lots
   where user_id = p_user and remaining > 0 and (expires_at is null or expires_at > now());
$$;

-- Grants credits once per source_key. Returns the lot id (the existing one on a replay).
create function public.credit_grant_internal(p_user uuid, p_origin text, p_amount integer, p_expires_at timestamptz,
  p_source_key text, p_actor uuid default null, p_note text default null, p_workspace uuid default null)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_credit_amount' using errcode = '22023'; end if;
  if p_origin = 'purchased' and p_expires_at is not null then raise exception 'purchased_credits_never_expire' using errcode = '22023'; end if;
  if p_expires_at is not null and p_expires_at <= now() then raise exception 'invalid_credit_expiry' using errcode = '22023'; end if;
  perform public.credit_lock_account(p_user);
  select id into v_id from public.credit_lots where source_key = p_source_key;
  if found then return v_id; end if;
  insert into public.credit_lots (user_id, origin, granted, remaining, expires_at, source_key, workspace_id, granted_by, note)
    values (p_user, p_origin, p_amount, p_amount, p_expires_at, p_source_key, p_workspace, p_actor, p_note)
    returning id into v_id;
  insert into public.credit_ledger (user_id, lot_id, entry_type, amount, origin, actor, reason)
    values (p_user, v_id, 'grant', p_amount, p_origin, p_actor, p_note);
  return v_id;
end $$;

-- Takes p_amount from the person's lots: soonest expiry first, purchased (never expiring) last.
-- Caller holds the account lock. Raises insufficient_credits without changing anything.
create function public.credit_take_internal(p_user uuid, p_amount integer, p_reservation uuid,
  p_entry text, p_actor uuid, p_reason text, p_service text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_left integer := p_amount; v_take integer;
begin
  if public.credit_available(p_user) < p_amount then
    raise exception 'insufficient_credits' using errcode = '23514';
  end if;
  for r in select id, remaining, origin from public.credit_lots
      where user_id = p_user and remaining > 0 and (expires_at is null or expires_at > now())
      order by (origin = 'purchased'), expires_at nulls last, created_at, id
      for update loop
    exit when v_left = 0;
    v_take := least(v_left, r.remaining);
    update public.credit_lots set remaining = remaining - v_take where id = r.id;
    if p_reservation is not null then
      insert into public.credit_reservation_lots (reservation_id, lot_id, amount) values (p_reservation, r.id, v_take);
    end if;
    insert into public.credit_ledger (user_id, lot_id, reservation_id, entry_type, amount, origin, service, actor, reason)
      values (p_user, r.id, p_reservation, p_entry, -v_take, r.origin, p_service, p_actor, p_reason);
    v_left := v_left - v_take;
  end loop;
end $$;

-- Gives back what a reservation took, lot by lot, and frees its allowance use.
create function public.credit_restore_internal(p_res public.credit_reservations, p_entry text, p_actor uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  for r in select rl.lot_id, rl.amount, l.origin from public.credit_reservation_lots rl
      join public.credit_lots l on l.id = rl.lot_id where rl.reservation_id = p_res.id for update of l loop
    update public.credit_lots set remaining = remaining + r.amount where id = r.lot_id;
    insert into public.credit_ledger (user_id, lot_id, reservation_id, entry_type, amount, origin, service, actor, reason)
      values (p_res.user_id, r.lot_id, p_res.id, p_entry, r.amount, r.origin, p_res.service, p_actor, p_reason);
  end loop;
  if p_res.funding in ('allowance', 'included') and p_res.workspace_id is not null then
    update public.service_allowance_usage set used = greatest(used - 1, 0)
      where workspace_id = p_res.workspace_id and service = p_res.service and period_start = p_res.period_start;
  end if;
  if p_res.funding <> 'credits' then
    insert into public.credit_ledger (user_id, reservation_id, entry_type, amount, service, actor, reason)
      values (p_res.user_id, p_res.id, p_entry, 0, p_res.service, p_actor, p_reason);
  end if;
end $$;

revoke all on function public.credit_period_start(), public.credit_lock_account(uuid), public.credit_available(uuid),
  public.credit_grant_internal(uuid, text, integer, timestamptz, text, uuid, text, uuid),
  public.credit_take_internal(uuid, integer, uuid, text, uuid, text, text),
  public.credit_restore_internal(public.credit_reservations, text, uuid, text),
  public.credit_ledger_append_only() from public, anon, authenticated;
-- Verified purchase and subscription pipelines (server, service role) grant through this one door.
grant execute on function public.credit_grant_internal(uuid, text, integer, timestamptz, text, uuid, text, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Customer RPCs
-- ---------------------------------------------------------------------------
-- What using a service in this Space would cost the caller now. Read-only.
create function public.credit_quote(p_workspace uuid, p_service text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_plan text; v_svc public.credit_services; v_has_allow boolean; v_included integer; v_used integer;
  v_balance integer; v_funding text; v_on boolean;
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  select * into v_svc from public.credit_services where service = p_service;
  if not found then raise exception 'invalid_service' using errcode = '22023'; end if;
  select enabled into v_on from public.credit_controls;
  v_plan := coalesce(public.workspace_effective_plan(p_workspace), 'free');
  select true, monthly_included into v_has_allow, v_included from public.plan_service_allowances
    where plan = v_plan and service = p_service;
  select coalesce(max(used), 0) into v_used from public.service_allowance_usage
    where workspace_id = p_workspace and service = p_service and period_start = public.credit_period_start();
  v_balance := public.credit_available(auth.uid());
  v_funding := case
    when not v_on or not v_svc.enabled then 'unavailable'
    when coalesce(v_has_allow, false) and v_included is null then 'included'
    when coalesce(v_has_allow, false) and v_used < v_included then 'allowance'
    when v_svc.credit_cost is null then 'unavailable'
    when v_balance >= v_svc.credit_cost then 'credits'
    else 'insufficient' end;
  return jsonb_build_object(
    'service', p_service, 'label', v_svc.label, 'enabled', v_on and v_svc.enabled, 'plan', v_plan,
    'funding', v_funding, 'credit_cost', v_svc.credit_cost, 'balance', v_balance,
    'allowance_included', case when coalesce(v_has_allow, false) then coalesce(v_included, -1) end,
    'allowance_used', v_used,
    'period_resets_at', (public.credit_period_start() + interval '1 month')::date);
end $$;

-- Holds the cost of one service use. Idempotent on (caller, key): a retry returns the same hold.
create function public.credit_reserve(p_workspace uuid, p_service text, p_idempotency_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_existing public.credit_reservations; v_quote jsonb; v_funding text;
  v_cost integer; v_id uuid; v_period date := public.credit_period_start(); v_used integer; v_included integer;
begin
  if v_user is null or not public.is_workspace_member(p_workspace) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 200 then
    raise exception 'invalid_idempotency_key' using errcode = '22023';
  end if;
  perform public.credit_lock_account(v_user);
  select * into v_existing from public.credit_reservations where user_id = v_user and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.service <> p_service or v_existing.workspace_id is distinct from p_workspace then
      raise exception 'idempotency_key_reused' using errcode = '22023';
    end if;
    return jsonb_build_object('reservation_id', v_existing.id, 'funding', v_existing.funding,
      'credits', v_existing.credits, 'status', v_existing.status, 'replayed', true);
  end if;

  v_quote := public.credit_quote(p_workspace, p_service);
  v_funding := v_quote ->> 'funding';
  if v_funding = 'unavailable' then raise exception 'service_unavailable' using errcode = '55000'; end if;
  if v_funding = 'insufficient' then raise exception 'insufficient_credits' using errcode = '23514'; end if;

  if v_funding in ('included', 'allowance') then
    insert into public.service_allowance_usage (workspace_id, service, period_start) values (p_workspace, p_service, v_period)
      on conflict do nothing;
    -- Members of one Space share its allowance: lock its counter, then re-check under the lock.
    select used into v_used from public.service_allowance_usage
      where workspace_id = p_workspace and service = p_service and period_start = v_period for update;
    if v_funding = 'allowance' then
      select monthly_included into v_included from public.plan_service_allowances
        where plan = v_quote ->> 'plan' and service = p_service;
      if v_used >= v_included then
        v_funding := case when (v_quote ->> 'credit_cost') is not null
          and public.credit_available(v_user) >= (v_quote ->> 'credit_cost')::integer then 'credits' else 'insufficient' end;
        if v_funding = 'insufficient' then raise exception 'insufficient_credits' using errcode = '23514'; end if;
      end if;
    end if;
    if v_funding <> 'credits' then
      update public.service_allowance_usage set used = used + 1
        where workspace_id = p_workspace and service = p_service and period_start = v_period;
    end if;
  end if;

  v_cost := case when v_funding = 'credits' then (v_quote ->> 'credit_cost')::integer else 0 end;
  insert into public.credit_reservations (user_id, workspace_id, service, funding, credits, period_start, idempotency_key)
    values (v_user, p_workspace, p_service, v_funding, v_cost, v_period, p_idempotency_key) returning id into v_id;
  if v_cost > 0 then
    perform public.credit_take_internal(v_user, v_cost, v_id, 'reserve', v_user, null, p_service);
  else
    insert into public.credit_ledger (user_id, reservation_id, entry_type, amount, service, actor)
      values (v_user, v_id, 'reserve', 0, p_service, v_user);
  end if;
  return jsonb_build_object('reservation_id', v_id, 'funding', v_funding, 'credits', v_cost, 'status', 'reserved', 'replayed', false);
end $$;

-- The service was delivered: the hold becomes a charge. Safe to repeat.
create function public.credit_commit(p_reservation uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_res public.credit_reservations;
begin
  if auth.uid() is null then raise exception 'not_authorized' using errcode = '42501'; end if;
  perform public.credit_lock_account(auth.uid());
  select * into v_res from public.credit_reservations where id = p_reservation and user_id = auth.uid() for update;
  if not found then raise exception 'reservation_not_found' using errcode = '22023'; end if;
  if v_res.status = 'reserved' and v_res.awaiting_delivery then raise exception 'awaiting_delivery' using errcode = '55000'; end if;
  if v_res.status = 'committed' then return 'committed'; end if;
  if v_res.status <> 'reserved' then raise exception 'reservation_not_open' using errcode = '22023'; end if;
  update public.credit_reservations set status = 'committed', settled_at = now() where id = v_res.id;
  insert into public.credit_ledger (user_id, reservation_id, entry_type, amount, service, actor)
    values (v_res.user_id, v_res.id, 'commit', 0, v_res.service, auth.uid());
  return 'committed';
end $$;

-- The service failed or was cancelled before delivery: everything held is given back. Safe to repeat.
create function public.credit_release(p_reservation uuid, p_reason text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_res public.credit_reservations;
begin
  if auth.uid() is null then raise exception 'not_authorized' using errcode = '42501'; end if;
  perform public.credit_lock_account(auth.uid());
  select * into v_res from public.credit_reservations where id = p_reservation and user_id = auth.uid() for update;
  if not found then raise exception 'reservation_not_found' using errcode = '22023'; end if;
  if v_res.status = 'reserved' and v_res.awaiting_delivery then raise exception 'awaiting_delivery' using errcode = '55000'; end if;
  if v_res.status = 'released' then return 'released'; end if;
  if v_res.status <> 'reserved' then raise exception 'reservation_not_open' using errcode = '22023'; end if;
  update public.credit_reservations set status = 'released', settled_at = now(), reason = left(p_reason, 500) where id = v_res.id;
  perform public.credit_restore_internal(v_res, 'release', auth.uid(), left(p_reason, 500));
  return 'released';
end $$;
-- The service was queued rather than delivered now: keep the hold open until the worker delivers
-- it. From here only credit_settle_delivery (service role) can settle it. Safe to repeat.
create function public.credit_await_delivery(p_reservation uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_res public.credit_reservations;
begin
  if auth.uid() is null then raise exception 'not_authorized' using errcode = '42501'; end if;
  perform public.credit_lock_account(auth.uid());
  select * into v_res from public.credit_reservations where id = p_reservation and user_id = auth.uid() for update;
  if not found then raise exception 'reservation_not_found' using errcode = '22023'; end if;
  if v_res.status <> 'reserved' then return v_res.status; end if;
  update public.credit_reservations set awaiting_delivery = true where id = v_res.id;
  return 'awaiting_delivery';
end $$;

-- Balance and history for the signed-in person.
create function public.my_credit_summary() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not_authorized' using errcode = '42501'; end if;
  return jsonb_build_object(
    'enabled', (select enabled from public.credit_controls),
    'balance', public.credit_available(v_user),
    'by_origin', coalesce((select jsonb_object_agg(origin, n) from (
        select origin, sum(remaining)::integer n from public.credit_lots
         where user_id = v_user and remaining > 0 and (expires_at is null or expires_at > now()) group by origin) t), '{}'::jsonb),
    'next_expiry', (select jsonb_build_object('credits', sum(remaining), 'expires_at', min(expires_at)) from public.credit_lots
         where user_id = v_user and remaining > 0 and expires_at > now()
           and expires_at = (select min(expires_at) from public.credit_lots where user_id = v_user and remaining > 0 and expires_at > now())),
    'services', coalesce((select jsonb_agg(jsonb_build_object('service', service, 'label', label,
        'credit_cost', credit_cost, 'enabled', enabled) order by service) from public.credit_services), '[]'::jsonb),
    'activity', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc, t.id desc) from (
        select l.id, l.created_at, l.entry_type, l.amount, l.origin, l.service,
               case when l.actor is not null and l.actor <> v_user then 'OneLedger' end as by_staff,
               case when l.entry_type in ('adjust', 'grant') then l.reason end as note
          from public.credit_ledger l where l.user_id = v_user and (l.amount <> 0 or l.entry_type in ('commit', 'release'))
          order by l.created_at desc, l.id desc limit 100) t), '[]'::jsonb));
end $$;

-- Welcome credits: once per person, only with a confirmed email or phone, only while the rule is on.
create function public.claim_welcome_credits() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_rule public.credit_reward_rules; v_lot uuid; v_ok boolean;
begin
  if v_user is null then raise exception 'not_authorized' using errcode = '42501'; end if;
  select * into v_rule from public.credit_reward_rules where event = 'welcome';
  if not (select enabled from public.credit_controls) or not v_rule.enabled then
    return jsonb_build_object('granted', false, 'reason', 'not_offered');
  end if;
  select (email_confirmed_at is not null or phone_confirmed_at is not null) into v_ok from auth.users where id = v_user;
  if not coalesce(v_ok, false) then return jsonb_build_object('granted', false, 'reason', 'unverified'); end if;
  v_lot := public.credit_grant_internal(v_user, 'promotional', v_rule.credits,
    case when v_rule.expires_days is null then null else now() + make_interval(days => v_rule.expires_days) end,
    'reward:welcome:' || v_user, null, 'Welcome credits');
  return jsonb_build_object('granted', true, 'lot_id', v_lot);
end $$;

revoke all on function public.credit_quote(uuid, text), public.credit_reserve(uuid, text, text), public.credit_commit(uuid),
  public.credit_release(uuid, text), public.my_credit_summary(), public.claim_welcome_credits() from public, anon;
grant execute on function public.credit_quote(uuid, text), public.credit_reserve(uuid, text, text), public.credit_commit(uuid),
  public.credit_release(uuid, text), public.my_credit_summary(), public.claim_welcome_credits() to authenticated;
revoke all on function public.credit_await_delivery(uuid) from public, anon;
grant execute on function public.credit_await_delivery(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Server-side events (service role)
-- ---------------------------------------------------------------------------
-- Awards a configured reward once per (event, person, reference). No-op while off or unpriced.
create function public.credit_award_event(p_user uuid, p_event text, p_reference text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_rule public.credit_reward_rules;
begin
  select * into v_rule from public.credit_reward_rules where event = p_event;
  if not found then raise exception 'invalid_reward_event' using errcode = '22023'; end if;
  if not (select enabled from public.credit_controls) or not v_rule.enabled then return null; end if;
  return public.credit_grant_internal(p_user,
    case when p_event = 'referral_qualified' then 'referral' else 'promotional' end,
    v_rule.credits,
    case when v_rule.expires_days is null then null else now() + make_interval(days => v_rule.expires_days) end,
    'reward:' || p_event || ':' || p_user || ':' || coalesce(p_reference, 'once'), null,
    case p_event when 'onboarding_complete' then 'Setup complete reward' when 'referral_qualified' then 'Referral reward'
      when 'feedback_participation' then 'Feedback reward' else 'Reward' end);
end $$;

-- A referral pays the referrer once per friend, when the friend QUALIFIES (real use, judged by the
-- referral campaign rules). Self-referral is impossible (referrer_id <> invitee_id) and the friend
-- can be attributed only once (invitee_id unique).
create function public.trg_referral_credit_reward() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'qualified' and old.status is distinct from 'qualified' then
    perform public.credit_award_event(new.referrer_id, 'referral_qualified', new.id::text);
  end if;
  return new;
end $$;
create trigger referral_credit_reward after update of status on public.referral_attributions
  for each row execute function public.trg_referral_credit_reward();

-- Settles a hold for a queued service once its worker knows the outcome: commit when delivered,
-- give it back when not. Found by the person and the request's idempotency key (for statements,
-- 'pdf_statement:' || client_token). Service role only. Safe to repeat; 'none' when there is no hold
-- (credits were off when it was asked for).
create function public.credit_settle_delivery(p_user uuid, p_idempotency_key text, p_delivered boolean, p_reason text default null)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_res public.credit_reservations;
begin
  if p_user is null or p_idempotency_key is null or p_delivered is null then raise exception 'invalid_settlement' using errcode = '22023'; end if;
  if not exists (select 1 from public.credit_accounts where user_id = p_user) then return 'none'; end if;
  perform public.credit_lock_account(p_user);
  select * into v_res from public.credit_reservations where user_id = p_user and idempotency_key = p_idempotency_key for update;
  if not found then return 'none'; end if;
  if v_res.status <> 'reserved' then return v_res.status; end if;
  if p_delivered then
    update public.credit_reservations set status = 'committed', settled_at = now(), awaiting_delivery = false where id = v_res.id;
    insert into public.credit_ledger (user_id, reservation_id, entry_type, amount, service, actor)
      values (v_res.user_id, v_res.id, 'commit', 0, v_res.service, null);
    return 'committed';
  end if;
  update public.credit_reservations set status = 'released', settled_at = now(), awaiting_delivery = false,
    reason = left(coalesce(p_reason, 'not_delivered'), 500) where id = v_res.id;
  perform public.credit_restore_internal(v_res, 'release', null, left(coalesce(p_reason, 'not_delivered'), 500));
  return 'released';
end $$;
revoke all on function public.credit_settle_delivery(uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function public.credit_settle_delivery(uuid, text, boolean, text) to service_role;

-- Gives back holds left open by a crashed request (older than an hour).
create function public.credit_release_stale() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_res public.credit_reservations; n integer := 0; r record;
begin
  -- An ordinary hold is a crashed request after an hour. A hold awaiting a queued delivery waits
  -- for its worker, but not forever: after 7 days the delivery is treated as failed and given back.
  for r in select id, user_id from public.credit_reservations where status = 'reserved'
      and ((not awaiting_delivery and created_at < now() - interval '1 hour')
        or (awaiting_delivery and created_at < now() - interval '7 days')) loop
    perform public.credit_lock_account(r.user_id);
    select * into v_res from public.credit_reservations where id = r.id and status = 'reserved' for update;
    if not found then continue; end if;
    update public.credit_reservations set status = 'released', settled_at = now(), reason = 'expired_hold' where id = v_res.id;
    perform public.credit_restore_internal(v_res, 'release', null, 'expired_hold');
    n := n + 1;
  end loop;
  return n;
end $$;

-- Records expiry of promotional lots so history explains where they went. Purchased never expire.
create function public.credit_expire_lots() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; n integer := 0;
begin
  for r in select id, user_id from public.credit_lots where remaining > 0 and expires_at <= now() loop
    perform public.credit_lock_account(r.user_id);
    insert into public.credit_ledger (user_id, lot_id, entry_type, amount, origin, reason)
      select user_id, id, 'expire', -remaining, origin, 'expired' from public.credit_lots where id = r.id and remaining > 0;
    update public.credit_lots set remaining = 0 where id = r.id and remaining > 0;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.credit_award_event(uuid, text, text), public.trg_referral_credit_reward(),
  public.credit_release_stale(), public.credit_expire_lots() from public, anon, authenticated;
grant execute on function public.credit_award_event(uuid, text, text), public.credit_release_stale(),
  public.credit_expire_lots() to service_role;

-- ---------------------------------------------------------------------------
-- 8. Platform Console
-- ---------------------------------------------------------------------------
insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'view_credits'), ('platform_owner', 'manage_credits'),
  ('platform_admin', 'view_credits'), ('finance_admin', 'view_credits')
on conflict do nothing;

create function public.console_credit_overview() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.console_assert('view_credits');
  return jsonb_build_object(
    'enabled', (select enabled from public.credit_controls),
    'services', (select coalesce(jsonb_agg(to_jsonb(s) order by s.service), '[]') from public.credit_services s),
    'allowances', (select coalesce(jsonb_agg(to_jsonb(a) order by a.plan, a.service), '[]') from public.plan_service_allowances a),
    'reward_rules', (select coalesce(jsonb_agg(to_jsonb(r) order by r.event), '[]') from public.credit_reward_rules r),
    'outstanding_by_origin', (select coalesce(jsonb_object_agg(origin, n), '{}') from (
        select origin, sum(remaining)::bigint n from public.credit_lots
         where remaining > 0 and (expires_at is null or expires_at > now()) group by origin) t),
    'granted_30d_by_origin', (select coalesce(jsonb_object_agg(origin, n), '{}') from (
        select origin, sum(granted)::bigint n from public.credit_lots where created_at > now() - interval '30 days' group by origin) t),
    'redeemed_30d_by_service', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (
        select service, funding, count(*) as uses, sum(credits)::bigint as credits from public.credit_reservations
         where status = 'committed' and settled_at > now() - interval '30 days' group by 1, 2 order by 1, 2) t),
    'open_holds_over_1h', (select count(*) from public.credit_reservations where status = 'reserved' and created_at < now() - interval '1 hour'),
    -- Possible abuse: many reward grants to one person in 7 days.
    'reward_watch', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (
        select left(user_id::text, 8) as user_ref, user_id, count(*) as rewards, sum(granted)::bigint as credits
          from public.credit_lots where origin in ('promotional', 'referral') and created_at > now() - interval '7 days'
         group by user_id having count(*) >= 5 order by 3 desc limit 20) t),
    -- Integrity: every lot's remaining must equal the sum of its ledger rows.
    'discrepancies', (select count(*) from public.credit_lots l
        where l.remaining <> (select coalesce(sum(amount), 0) from public.credit_ledger g where g.lot_id = l.id)));
end $$;

create function public.console_credit_customer(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.console_assert('view_credits');
  return jsonb_build_object(
    'balance', public.credit_available(p_user),
    'lots', (select coalesce(jsonb_agg(to_jsonb(l) order by l.created_at desc), '[]') from (
        select id, origin, granted, remaining, expires_at, created_at, note from public.credit_lots where user_id = p_user
         order by created_at desc limit 100) l),
    'ledger', (select coalesce(jsonb_agg(to_jsonb(g) order by g.id desc), '[]') from (
        select id, created_at, entry_type, amount, origin, service, reservation_id, reason,
               (select u.email from auth.users u where u.id = actor) as actor_email
          from public.credit_ledger where user_id = p_user order by id desc limit 200) g));
end $$;

-- A controlled adjustment: positive = administrative grant, negative = removal. Reason required, audited.
create function public.console_credit_adjust(p_user uuid, p_amount integer, p_reason text,
  p_expires_at timestamptz, p_request_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text; v_lot uuid;
begin
  v_role := public.console_assert('manage_credits');
  if not (select enabled from public.credit_controls) then raise exception 'credits_disabled' using errcode = '55000'; end if;
  if p_amount is null or p_amount = 0 or abs(p_amount) > 10000 then raise exception 'invalid_credit_amount' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 10 and 500 then raise exception 'reason_required' using errcode = '22023'; end if;
  if p_request_key is null or char_length(p_request_key) not between 8 and 100 then raise exception 'invalid_request_key' using errcode = '22023'; end if;
  if p_user = auth.uid() then raise exception 'cannot_adjust_own_credits' using errcode = '42501'; end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'unknown_customer' using errcode = '22023'; end if;
  if p_amount > 0 then
    -- A repeated request (same key) changes nothing and is not audited twice.
    if exists (select 1 from public.credit_lots where source_key = 'admin:' || p_request_key) then
      return jsonb_build_object('balance', public.credit_available(p_user), 'repeated', true);
    end if;
    v_lot := public.credit_grant_internal(p_user, 'administrative', p_amount, p_expires_at,
      'admin:' || p_request_key, auth.uid(), btrim(p_reason));
  else
    perform public.credit_lock_account(p_user);
    if exists (select 1 from public.credit_ledger where user_id = p_user and entry_type = 'adjust' and reason = btrim(p_reason)
               and actor = auth.uid() and created_at > now() - interval '1 minute') then
      raise exception 'duplicate_adjustment' using errcode = '23505';
    end if;
    perform public.credit_take_internal(p_user, -p_amount, null, 'adjust', auth.uid(), btrim(p_reason), null);
  end if;
  perform public.console_audit_internal(v_role, 'credits.adjusted', 'user', left(p_user::text, 8), 'success',
    jsonb_build_object('amount', p_amount, 'lot_id', v_lot));
  return jsonb_build_object('balance', public.credit_available(p_user));
end $$;

-- Refund a delivered service (e.g. a wrong statement). Audited.
create function public.console_credit_reverse(p_reservation uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text; v_res public.credit_reservations; v_user uuid;
begin
  v_role := public.console_assert('manage_credits');
  if char_length(btrim(coalesce(p_reason, ''))) not between 10 and 500 then raise exception 'reason_required' using errcode = '22023'; end if;
  select user_id into v_user from public.credit_reservations where id = p_reservation;
  if v_user is null then raise exception 'reservation_not_found' using errcode = '22023'; end if;
  perform public.credit_lock_account(v_user);
  select * into v_res from public.credit_reservations where id = p_reservation for update;
  if v_res.status <> 'committed' then raise exception 'reservation_not_committed' using errcode = '22023'; end if;
  update public.credit_reservations set status = 'reversed', reason = btrim(p_reason) where id = v_res.id;
  perform public.credit_restore_internal(v_res, 'reverse', auth.uid(), btrim(p_reason));
  perform public.console_audit_internal(v_role, 'credits.reversed', 'user', left(v_res.user_id::text, 8), 'success',
    jsonb_build_object('reservation_id', v_res.id, 'credits', v_res.credits));
end $$;

-- Prices and reward amounts. The master switch is NOT here: turning credits on is a release action.
create function public.console_credit_service_save(p_service text, p_cost integer, p_enabled boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text;
begin
  v_role := public.console_assert('manage_credits');
  if p_enabled and p_cost is null then raise exception 'price_required' using errcode = '22023'; end if;
  update public.credit_services set credit_cost = p_cost, enabled = coalesce(p_enabled, false), updated_at = now(), updated_by = auth.uid()
    where service = p_service;
  if not found then raise exception 'invalid_service' using errcode = '22023'; end if;
  perform public.console_audit_internal(v_role, 'credits.service_saved', 'credit_service', p_service, 'success',
    jsonb_build_object('credit_cost', p_cost, 'enabled', p_enabled));
end $$;

create function public.console_credit_reward_save(p_event text, p_credits integer, p_expires_days integer, p_enabled boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text;
begin
  v_role := public.console_assert('manage_credits');
  if p_enabled and p_credits is null then raise exception 'credits_needed_to_enable' using errcode = '22023'; end if;
  update public.credit_reward_rules set credits = p_credits, expires_days = p_expires_days, enabled = coalesce(p_enabled, false),
    updated_at = now(), updated_by = auth.uid() where event = p_event;
  if not found then raise exception 'invalid_reward_event' using errcode = '22023'; end if;
  perform public.console_audit_internal(v_role, 'credits.reward_saved', 'credit_reward', p_event, 'success',
    jsonb_build_object('credits', p_credits, 'expires_days', p_expires_days, 'enabled', p_enabled));
end $$;

revoke all on function public.console_credit_overview(), public.console_credit_customer(uuid),
  public.console_credit_adjust(uuid, integer, text, timestamptz, text), public.console_credit_reverse(uuid, text),
  public.console_credit_service_save(text, integer, boolean), public.console_credit_reward_save(text, integer, integer, boolean)
  from public, anon;
grant execute on function public.console_credit_overview(), public.console_credit_customer(uuid),
  public.console_credit_adjust(uuid, integer, text, timestamptz, text), public.console_credit_reverse(uuid, text),
  public.console_credit_service_save(text, integer, boolean), public.console_credit_reward_save(text, integer, integer, boolean)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Business gets the free first week too (owner, 18 December 2026).
-- apply_verified_subscription_event is 20270315000500's body with ONE line removed: the refusal
-- of a Business trial ('business_trial_not_allowed'). Once-per-customer trial history and every
-- other check are unchanged. Billing is switched off, so this changes nothing for anyone today.
-- ---------------------------------------------------------------------------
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

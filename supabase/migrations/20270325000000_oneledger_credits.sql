-- OneLedger "credits" on the four plans of 20270319000000. DARK.
--
-- Owner decisions (20 December 2026), superseding lines 225 and 245 of the four-plan audit:
--   * Plan credits belong to the Space and are shared by the members who may do the work:
--     Free 50, Personal 250, Personal Plus 1,200, Business 2,500 a month; trials 60 (Personal) and
--     250 (Personal Plus). They are spent first and do not carry over (pricing_plan_policy.plan_credits).
--   * Bought and reward credits belong to the PERSON. Only they can spend them, in whichever Space
--     they are working; nobody else sees or spends them. Bought credits never expire.
--   * What one use costs lives in one table, credit_costs: report, standard statement and lender
--     summary 10; detailed or multi-account statement and bill extraction 20; financial pack 30;
--     accountant package 50; AI insight 80. At most 12 AI insights a month are paid from plan
--     credits (credit_costs.plan_monthly_limit); beyond that only the person's own credits pay.
--     An AI use with any plan-paid part counts towards the 12.
--   * The per-kind amounts in pricing_plan_policy.credits now only say WHAT a plan can do: zero
--     means not available, however many credits anyone holds. So AI stays Personal Plus only.
--   * Unattended jobs (scheduled reports and statements, the extraction worker) spend plan credits only.
--   * Tiers, prices, product ids and resource limits are untouched. While four_plan_enabled is off
--     nothing is charged and nothing is sold.
--
-- What applying this changes for anyone today: NOTHING. four_plan_enabled and credit_controls.enabled
-- are false and every reward rule is disabled.
--
-- ROLLBACK: restore pricing_reserve_credit(uuid,text,text,integer), pricing_finish_credit,
--   pricing_artifact_credit, pricing_credit_status and pricing_extraction_capped_spaces from
--   20270319000000, restore the cost check (1..2), then drop what is created below.

create table public.credit_controls (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.credit_controls (singleton, enabled) values (true, false);
comment on table public.credit_controls is 'Master switch for bought and reward credits. Service-role write only. Off: none are granted or spent. Plan credits follow four_plan_enabled.';

create table public.credit_reward_rules (
  event text primary key check (event in ('welcome', 'onboarding_complete', 'referral_qualified', 'feedback_participation', 'campaign')),
  credits integer check (credits is null or credits between 1 and 10000),
  expires_days integer check (expires_days is null or expires_days between 1 and 730),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  constraint credit_reward_amount_when_enabled check (not enabled or credits is not null)
);
insert into public.credit_reward_rules (event, credits, expires_days, enabled) values
  ('welcome', 20, 90, false), ('onboarding_complete', 20, 90, false), ('referral_qualified', 50, 180, false),
  ('feedback_participation', 10, 90, false), ('campaign', null, null, false);

-- The one place that says what a use costs. Service role only; apps read it through
-- pricing_credit_status and credit_quote.
create table public.credit_costs (
  item text primary key check (item in ('reports', 'statements', 'statements_detailed', 'lender_summary', 'ai', 'packs', 'extractions', 'accountant')),
  credits integer not null check (credits between 1 and 10000),
  plan_monthly_limit integer check (plan_monthly_limit is null or plan_monthly_limit >= 0),
  updated_at timestamptz not null default now()
);
insert into public.credit_costs (item, credits, plan_monthly_limit) values
  ('reports', 10, null), ('statements', 10, null), ('statements_detailed', 20, null), ('lender_summary', 10, null),
  ('ai', 80, 12), ('packs', 30, null), ('extractions', 20, null), ('accountant', 50, null);
comment on table public.credit_costs is 'Credits one use costs. plan_monthly_limit: most uses a month paid from plan credits (null: no limit).';

-- A plan's monthly credits, and the trial's.
alter table public.pricing_plan_policy
  add column plan_credits integer not null default 0 check (plan_credits >= 0),
  add column trial_plan_credits integer check (trial_plan_credits is null or trial_plan_credits >= 0);
update public.pricing_plan_policy set
  plan_credits = case plan when 'free' then 50 when 'personal_plus' then 250 when 'household' then 1200 when 'business' then 2500 end,
  trial_plan_credits = case plan when 'personal_plus' then 60 when 'household' then 250 end;

-- ---------------------------------------------------------------------------
-- A person's own credits (bought and rewards)
-- ---------------------------------------------------------------------------
create table public.credit_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.credit_accounts is 'One row per person holding credits; its row lock serialises their spending in every Space.';

create table public.credit_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.credit_accounts (user_id) on delete cascade,
  -- Where it was bought or earned, for the record only. It is spendable in any Space.
  workspace_id uuid references public.workspaces (id) on delete set null,
  origin text not null check (origin in ('promotional', 'referral', 'subscription', 'purchased', 'administrative')),
  granted integer not null check (granted > 0),
  remaining integer not null check (remaining >= 0),
  expires_at timestamptz,
  source_key text not null unique check (char_length(source_key) between 3 and 200),
  granted_by uuid references auth.users (id) on delete set null,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  constraint credit_lot_remaining_le_granted check (remaining <= granted),
  constraint credit_lot_purchased_never_expires check (origin <> 'purchased' or expires_at is null)
);
create index idx_credit_lots_user on public.credit_lots (user_id, expires_at nulls last, created_at);

create table public.credit_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.credit_accounts (user_id) on delete cascade,
  -- The Space it was spent in, if any.
  workspace_id uuid references public.workspaces (id) on delete set null,
  lot_id uuid references public.credit_lots (id) on delete cascade,
  operation_id uuid,
  entry_type text not null check (entry_type in ('grant', 'reserve', 'commit', 'release', 'reverse', 'expire', 'adjust')),
  amount integer not null,
  origin text check (origin in ('promotional', 'referral', 'subscription', 'purchased', 'administrative')),
  service text,
  actor uuid references auth.users (id) on delete set null,
  reason text check (reason is null or char_length(reason) <= 500),
  created_at timestamptz not null default now()
);
create index idx_credit_ledger_user on public.credit_ledger (user_id, created_at desc);
comment on table public.credit_ledger is 'Append-only history of a person''s bought and reward credits. Plan credit use is in pricing_credit_operations.';

create function public.credit_ledger_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  -- Account erasure cascades from auth.users and is the one permitted delete.
  if tg_op = 'DELETE' and not exists (select 1 from public.credit_accounts where user_id = old.user_id) then return old; end if;
  -- A deleted Space or an erased staff member may be cleared from a row, and nothing else.
  if tg_op = 'UPDATE' and (new.workspace_id is null or new.workspace_id = old.workspace_id) and (new.actor is null or new.actor = old.actor)
     and (to_jsonb(new) - 'workspace_id' - 'actor') = (to_jsonb(old) - 'workspace_id' - 'actor') then return new; end if;
  raise exception 'credit_ledger_is_append_only' using errcode = '42501';
end $$;
create trigger credit_ledger_append_only before update or delete on public.credit_ledger
  for each row execute function public.credit_ledger_append_only();

-- One meter: #494's operation log also records the credits a use cost, how much came from the
-- person's own credits, and whose they were.
alter table public.pricing_credit_operations
  drop constraint pricing_credit_operations_cost_check,
  add constraint pricing_credit_operations_cost_check check (cost between 1 and 10000),
  add column id uuid not null default gen_random_uuid() unique,
  add column bought integer not null default 0,
  add column spender uuid references auth.users (id) on delete set null,
  add constraint pricing_credit_bought check (bought between 0 and cost);
comment on column public.pricing_credit_operations.bought is 'Credits of this use paid from the spender''s own (bought or reward) credits; cost - bought came from the Space''s plan credits.';
create table public.credit_operation_lots (
  operation_id uuid not null references public.pricing_credit_operations (id) on delete cascade,
  lot_id uuid not null references public.credit_lots (id) on delete cascade,
  amount integer not null check (amount > 0),
  primary key (operation_id, lot_id)
);

alter table public.statements add column unattended boolean not null default false;
comment on column public.statements.unattended is 'Created by a schedule, with nobody asking: may spend plan credits only.';

alter table public.credit_controls enable row level security;
alter table public.credit_reward_rules enable row level security;
alter table public.credit_costs enable row level security;
alter table public.credit_accounts enable row level security;
alter table public.credit_lots enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.credit_operation_lots enable row level security;
create policy credit_lots_own on public.credit_lots for select to authenticated using (user_id = (select auth.uid()));
create policy credit_ledger_own on public.credit_ledger for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.credit_controls, public.credit_reward_rules, public.credit_costs, public.credit_accounts, public.credit_lots,
  public.credit_ledger, public.credit_operation_lots from anon, authenticated, service_role;
grant select on public.credit_lots, public.credit_ledger to authenticated;
grant select on public.credit_controls, public.credit_reward_rules, public.credit_costs, public.credit_accounts, public.credit_lots,
  public.credit_ledger, public.credit_operation_lots to service_role;
grant update (enabled, updated_at) on public.credit_controls to service_role;
grant update (credits, plan_monthly_limit, updated_at) on public.credit_costs to service_role;
select public.enforce_session_assurance_on('public.credit_controls');
select public.enforce_session_assurance_on('public.credit_reward_rules');
select public.enforce_session_assurance_on('public.credit_costs');
select public.enforce_session_assurance_on('public.credit_accounts');
select public.enforce_session_assurance_on('public.credit_lots');
select public.enforce_session_assurance_on('public.credit_ledger');
select public.enforce_session_assurance_on('public.credit_operation_lots');

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------
-- Lock order everywhere: a Space's workspace_plans row first (plan credits), then a person's account.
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

create function public.credit_personal_space(p_user uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select id from public.workspaces where created_by = p_user and kind = 'personal' order by created_at limit 1;
$$;

-- Credits of one use: units 2 is a detailed or multi-account statement; a 'specialized_report:'
-- key is a lender summary.
create function public.credit_unit_cost(p_kind text, p_units integer, p_key text) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select credits from public.credit_costs where item = case
    when p_kind = 'statements' and p_units = 2 then 'statements_detailed'
    when p_kind = 'reports' and starts_with(coalesce(p_key, ''), 'specialized_report:') then 'lender_summary'
    else p_kind end;
$$;

-- The Space's plan credits this cycle: the total, and how much of it is used.
create function public.pricing_credit_pool(p_workspace uuid, p_cycle_start timestamptz, p_trial boolean,
  out total integer, out used integer)
language sql stable security definer set search_path = public, pg_temp as $$
  select
    coalesce((select case when p_trial then coalesce(p.trial_plan_credits, 0) else p.plan_credits end from public.pricing_plan_policy p
       where p.plan = coalesce(public.workspace_effective_plan(p_workspace), 'free')), 0),
    coalesce((select sum(o.cost - o.bought)::integer from public.pricing_credit_operations o
       where o.workspace_id = p_workspace and o.cycle_start = p_cycle_start and o.is_trial = p_trial
         and o.status in ('reserved', 'committed')), 0);
$$;

-- Plan credits one more use of p_kind may take now: what is left, and nothing for AI once the
-- month's plan-paid AI uses reached credit_costs.plan_monthly_limit.
create function public.pricing_plan_room(p_workspace uuid, p_kind text, p_cycle_start timestamptz, p_trial boolean) returns integer
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare pool record; v_limit integer;
begin
  select * into pool from public.pricing_credit_pool(p_workspace, p_cycle_start, p_trial);
  select plan_monthly_limit into v_limit from public.credit_costs where item = p_kind;
  if v_limit is not null and (select count(*) from public.pricing_credit_operations o
      where o.workspace_id = p_workspace and o.kind = p_kind and o.cycle_start = p_cycle_start and o.is_trial = p_trial
        and o.status in ('reserved', 'committed') and o.bought < o.cost) >= v_limit then
    return 0;
  end if;
  return greatest(0, pool.total - pool.used);
end $$;

-- Grants once per source_key, to the person. p_workspace only records where it was bought or earned.
create function public.credit_grant_internal(p_user uuid, p_origin text, p_amount integer, p_expires_at timestamptz,
  p_source_key text, p_actor uuid default null, p_note text default null, p_workspace uuid default null)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_credit_amount' using errcode = '22023'; end if;
  if p_origin = 'purchased' and p_expires_at is not null then raise exception 'purchased_credits_never_expire' using errcode = '22023'; end if;
  if p_expires_at is not null and p_expires_at <= now() then raise exception 'invalid_credit_expiry' using errcode = '22023'; end if;
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then raise exception 'unknown_customer' using errcode = '22023'; end if;
  perform public.credit_lock_account(p_user);
  select id into v_id from public.credit_lots where source_key = p_source_key;
  if found then return v_id; end if;
  insert into public.credit_lots (user_id, workspace_id, origin, granted, remaining, expires_at, source_key, granted_by, note)
    values (p_user, p_workspace, p_origin, p_amount, p_amount, p_expires_at, p_source_key, p_actor, p_note)
    returning id into v_id;
  insert into public.credit_ledger (user_id, workspace_id, lot_id, entry_type, amount, origin, actor, reason)
    values (p_user, p_workspace, v_id, 'grant', p_amount, p_origin, p_actor, p_note);
  return v_id;
end $$;

-- Takes from the person's lots: soonest expiry first, purchased last. Caller holds their account lock.
create function public.credit_take_internal(p_user uuid, p_amount integer, p_operation uuid,
  p_entry text, p_actor uuid, p_reason text, p_service text, p_workspace uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_left integer := p_amount; v_take integer;
begin
  for r in select id, remaining, origin from public.credit_lots
      where user_id = p_user and remaining > 0 and (expires_at is null or expires_at > now())
      order by (origin = 'purchased'), expires_at nulls last, created_at, id for update loop
    exit when v_left = 0;
    v_take := least(v_left, r.remaining);
    update public.credit_lots set remaining = remaining - v_take where id = r.id;
    if p_operation is not null then
      insert into public.credit_operation_lots (operation_id, lot_id, amount) values (p_operation, r.id, v_take);
    end if;
    insert into public.credit_ledger (user_id, workspace_id, lot_id, operation_id, entry_type, amount, origin, service, actor, reason)
      values (p_user, p_workspace, r.id, p_operation, p_entry, -v_take, r.origin, p_service, p_actor, p_reason);
    v_left := v_left - v_take;
  end loop;
  if v_left > 0 then raise exception 'insufficient_credits' using errcode = '23514'; end if;
end $$;

create function public.credit_restore_internal(p_operation uuid, p_entry text, p_actor uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  for r in select distinct l.user_id from public.credit_operation_lots ol join public.credit_lots l on l.id = ol.lot_id
      where ol.operation_id = p_operation order by l.user_id loop
    perform public.credit_lock_account(r.user_id);
  end loop;
  for r in select ol.lot_id, ol.amount, l.origin, l.user_id, o.workspace_id, o.kind from public.credit_operation_lots ol
      join public.credit_lots l on l.id = ol.lot_id join public.pricing_credit_operations o on o.id = ol.operation_id
     where ol.operation_id = p_operation for update of l loop
    update public.credit_lots set remaining = remaining + r.amount where id = r.lot_id;
    insert into public.credit_ledger (user_id, workspace_id, lot_id, operation_id, entry_type, amount, origin, service, actor, reason)
      values (r.user_id, r.workspace_id, r.lot_id, p_operation, p_entry, r.amount, r.origin, r.kind, p_actor, p_reason);
  end loop;
  delete from public.credit_operation_lots where operation_id = p_operation;
end $$;

-- ---------------------------------------------------------------------------
-- The one door for spending (replaces 20270319000000's version)
-- ---------------------------------------------------------------------------
-- p_units: 1, or 2 for a detailed or multi-account statement; the credits come from credit_costs.
-- p_user: who is spending. Only they may add their own credits once the plan credits run out, and
-- only in a Space they belong to. Null (and p_bought_ok false): plan credits only.
drop function public.pricing_reserve_credit(uuid, text, text, integer);
create function public.pricing_reserve_credit(p_workspace uuid, p_kind text, p_key text, p_units integer default 1,
  p_bought_ok boolean default true, p_user uuid default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare cycle record; prior public.pricing_credit_operations; v_cost integer; v_bought integer; v_id uuid;
  v_spender uuid := coalesce(p_user, auth.uid());
begin
  if not public.four_plan_enabled() then return 'disabled'; end if;
  if p_kind not in ('reports','statements','ai','packs','extractions','accountant') or p_units is null or p_units not between 1 and 2
     or (p_units = 2 and p_kind <> 'statements') then raise exception 'invalid_credit_request'; end if;
  v_cost := public.credit_unit_cost(p_kind, p_units, p_key);
  perform 1 from public.workspace_plans where workspace_id = p_workspace for update;
  if not found then return 'exhausted'; end if;
  select * into cycle from public.pricing_credit_cycle(p_workspace);
  select * into prior from public.pricing_credit_operations where workspace_id = p_workspace and kind = p_kind and operation_key = p_key;
  if found and prior.status = 'committed' then return prior.status; end if;
  if found and prior.status = 'reserved' then
    if p_kind in ('reports','ai','extractions') and prior.updated_at < now() - interval '15 minutes' then
      perform public.pricing_finish_credit(p_workspace, p_kind, p_key, false);
    else return prior.status; end if;
  end if;
  -- What the plan can do at all. Credits, however many, never unlock it.
  if public.pricing_credit_cap(p_workspace, p_kind, cycle.trial) <= 0 then return 'exhausted'; end if;
  v_bought := v_cost - least(v_cost, public.pricing_plan_room(p_workspace, p_kind, cycle.cycle_start, cycle.trial));
  if v_bought > 0 then
    if not coalesce(p_bought_ok, false) or v_spender is null or not (select enabled from public.credit_controls)
       or not exists (select 1 from public.workspace_memberships where workspace_id = p_workspace and user_id = v_spender and status = 'active') then
      return 'exhausted';
    end if;
    perform public.credit_lock_account(v_spender);
    if public.credit_available(v_spender) < v_bought then return 'exhausted'; end if;
  end if;
  insert into public.pricing_credit_operations (workspace_id, kind, operation_key, cycle_start, cycle_end, cost, bought, spender, is_trial, status)
    values (p_workspace, p_kind, p_key, cycle.cycle_start, cycle.cycle_end, v_cost, v_bought, v_spender, cycle.trial, 'reserved')
    on conflict (workspace_id, kind, operation_key) do update set cycle_start = excluded.cycle_start, cycle_end = excluded.cycle_end,
      cost = excluded.cost, bought = excluded.bought, spender = excluded.spender, is_trial = excluded.is_trial, status = 'reserved', updated_at = now()
    returning id into v_id;
  if v_bought > 0 then
    perform public.credit_take_internal(v_spender, v_bought, v_id, 'reserve', v_spender, null, p_kind, p_workspace);
  end if;
  return 'acquired';
end $$;

create or replace function public.pricing_finish_credit(p_workspace uuid, p_kind text, p_key text, p_commit boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.pricing_credit_operations;
begin
  update public.pricing_credit_operations set status = case when p_commit then 'committed' else 'released' end, updated_at = now()
    where workspace_id = p_workspace and kind = p_kind and operation_key = p_key and status = 'reserved'
    returning * into o;
  if found and o.bought > 0 then
    if p_commit then
      if o.spender is not null and exists (select 1 from public.credit_accounts where user_id = o.spender) then
        insert into public.credit_ledger (user_id, workspace_id, operation_id, entry_type, amount, service)
          values (o.spender, p_workspace, o.id, 'commit', 0, p_kind);
      end if;
    else
      perform public.credit_restore_internal(o.id, 'release', null, 'not_delivered');
    end if;
  end if;
end $$;

revoke all on function public.credit_lock_account(uuid), public.credit_available(uuid), public.credit_personal_space(uuid),
  public.credit_unit_cost(text, integer, text), public.pricing_credit_pool(uuid, timestamptz, boolean),
  public.pricing_plan_room(uuid, text, timestamptz, boolean), public.credit_ledger_append_only(),
  public.credit_grant_internal(uuid, text, integer, timestamptz, text, uuid, text, uuid),
  public.credit_take_internal(uuid, integer, uuid, text, uuid, text, text, uuid),
  public.credit_restore_internal(uuid, text, uuid, text),
  public.pricing_reserve_credit(uuid, text, text, integer, boolean, uuid) from public, anon, authenticated;
grant execute on function public.credit_grant_internal(uuid, text, integer, timestamptz, text, uuid, text, uuid),
  public.pricing_reserve_credit(uuid, text, text, integer, boolean, uuid) to service_role;

-- Same shape per kind as before (the released apps read it): limit/used/remaining count USES this
-- cycle, now drawn from the Space's plan credits plus the caller's own; 'cost' is credits per use.
-- A kind the plan cannot do reads 0. 'balance' is in credits: the Space's plan credits and the
-- caller's own (named 'bought': bought and reward credits).
create or replace function public.pricing_credit_status(p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cycle record; pool record; tier text; bucket record; own integer := 0; room integer; v_cost integer; v_used integer;
  v_left integer; balances jsonb := '{}';
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace) then raise exception 'not_authorized' using errcode='42501'; end if;
  tier := coalesce(public.workspace_effective_plan(p_workspace),'free'); select * into cycle from public.pricing_credit_cycle(p_workspace);
  select * into pool from public.pricing_credit_pool(p_workspace, cycle.cycle_start, cycle.trial);
  if (select enabled from public.credit_controls) then own := public.credit_available(auth.uid()); end if;
  for bucket in select jsonb_object_keys(credits) as kind from public.pricing_plan_policy where plan = tier loop
    v_cost := public.credit_unit_cost(bucket.kind, 1, null);
    if public.pricing_credit_cap(p_workspace,bucket.kind,cycle.trial) > 0 then
      select count(*)::integer into v_used from public.pricing_credit_operations o where o.workspace_id = p_workspace and o.kind = bucket.kind
        and o.cycle_start = cycle.cycle_start and o.is_trial = cycle.trial and o.status in ('reserved', 'committed');
      room := public.pricing_plan_room(p_workspace, bucket.kind, cycle.cycle_start, cycle.trial);
      v_left := (room + own) / v_cost;
      -- AI: the plan pays for at most what is left of the monthly limit.
      if bucket.kind = 'ai' and room > 0 then
        v_left := least(room / v_cost, coalesce((select plan_monthly_limit from public.credit_costs where item = 'ai'), room / v_cost)
          - (select count(*)::integer from public.pricing_credit_operations o where o.workspace_id = p_workspace and o.kind = 'ai'
              and o.cycle_start = cycle.cycle_start and o.is_trial = cycle.trial and o.status in ('reserved', 'committed') and o.bought < o.cost))
          + own / v_cost;
      end if;
      balances := balances || jsonb_build_object(bucket.kind, jsonb_build_object('limit', v_used + v_left, 'used', v_used, 'remaining', v_left, 'cost', v_cost));
    else
      balances := balances || jsonb_build_object(bucket.kind, jsonb_build_object('limit', 0, 'used', 0, 'remaining', 0, 'cost', v_cost));
    end if;
  end loop;
  return jsonb_build_object('plan',tier,'enforced',public.four_plan_enabled(),'refresh_at',cycle.cycle_end,'credits',balances,
    'balance', jsonb_build_object('plan_total', pool.total, 'plan_remaining', greatest(0, pool.total - pool.used), 'bought', own,
      'remaining', greatest(0, pool.total - pool.used) + own),
    'costs', (select jsonb_object_agg(item, credits) from public.credit_costs),
    'ai_plan_limit', (select plan_monthly_limit from public.credit_costs where item = 'ai'));
end $$;

-- The extraction worker is unattended: a Space is skipped once its plan credits cannot pay for one.
create or replace function public.pricing_extraction_capped_spaces() returns uuid[] language sql stable security definer set search_path='' as $$
  select case when not public.four_plan_enabled() then '{}'::uuid[] else coalesce(array_agg(q.workspace_id),'{}'::uuid[]) end
  from (select distinct workspace_id from public.bill_documents where status='queued') q
  cross join lateral public.pricing_credit_cycle(q.workspace_id) c
  where public.pricing_credit_cap(q.workspace_id,'extractions',c.trial) <= 0
     or public.pricing_plan_room(q.workspace_id,'extractions',c.cycle_start,c.trial) < public.credit_unit_cost('extractions', 1, null);
$$;

-- Who spends for an artifact: on creation its creator (trusted when the server writes the row;
-- otherwise only the signed-in creator), on a retry after a failure only the signed-in person
-- retrying. Nobody else's own credits are ever touched.
create or replace function public.pricing_artifact_credit() returns trigger language plpgsql security definer set search_path='' as $$
declare kind text; key text; ws uuid; units integer:=1; outcome text; state text; bought_ok boolean:=true; creator uuid; spender uuid;
begin
  if not public.four_plan_enabled() then return case when tg_op='DELETE' then old else new end; end if;
  if tg_op='DELETE' then ws:=old.workspace_id; state:=old.status; else ws:=new.workspace_id; state:=new.status; end if;
  -- Added by 20270325000000: an unattended (scheduled) statement spends plan credits only.
  if tg_table_name='statements' and tg_op<>'DELETE' then bought_ok:=not new.unattended; end if;
  case tg_table_name
    when 'report_runs' then kind:='reports'; key:=new.user_id::text||':'||extract(epoch from new.period_start)::bigint::text; creator:=new.user_id;
    when 'statements' then kind:='statements'; if tg_op='DELETE' then key:=old.id::text; else key:=new.id::text; creator:=new.created_by; if new.statement_type='detailed' or cardinality(new.account_ids)<>1 then units:=2; end if; end if;
    when 'statement_packs' then kind:='packs'; if tg_op='DELETE' then key:=old.id::text; else key:=new.id::text; creator:=new.created_by; end if;
    when 'accountant_packages' then kind:='accountant'; if tg_op='DELETE' then key:=old.id::text; else key:=new.id::text; creator:=new.created_by; end if;
  end case;
  if tg_op='INSERT' then
    spender := case when auth.uid() is null or auth.uid() = creator then creator else auth.uid() end;
    outcome:=public.pricing_reserve_credit(ws,kind,key,units,bought_ok and spender is not null,spender);
    if outcome='exhausted' or outcome='committed' then raise exception 'credits_exhausted:%',kind using errcode='23514'; end if;
    if state in ('ready','generated') then perform public.pricing_finish_credit(ws,kind,key,true); end if;
    if tg_table_name='report_runs' then
      if new.ai_payload is not null then
        outcome:=public.pricing_reserve_credit(ws,'ai',key,1,spender is not null,spender);
        if outcome='exhausted' or outcome='committed' then raise exception 'credits_exhausted:ai' using errcode='23514'; end if;
        perform public.pricing_finish_credit(ws,'ai',key,true);
      end if;
    end if;
  elsif tg_op='UPDATE' then
    spender := auth.uid();
    if state in ('ready','generating','building','queued','preparing') and old.status='failed' then
      outcome:=public.pricing_reserve_credit(ws,kind,key,units,bought_ok and spender is not null,spender);
      if outcome='exhausted' then raise exception 'credits_exhausted:%',kind using errcode='23514'; end if;
    end if;
    if state='ready' and old.status<>'ready' then
      outcome:=public.pricing_reserve_credit(ws,kind,key,units,bought_ok and spender is not null,spender);
      if outcome='exhausted' then raise exception 'credits_exhausted:%',kind using errcode='23514'; end if;
      perform public.pricing_finish_credit(ws,kind,key,true);
    elsif state='failed' and old.status<>'failed' then perform public.pricing_finish_credit(ws,kind,key,false); end if;
  else
    if state not in ('ready','generated','delivered','delivery_failed') then perform public.pricing_finish_credit(ws,kind,key,false); end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end $$;

-- ---------------------------------------------------------------------------
-- Customer RPCs
-- ---------------------------------------------------------------------------
-- What one use would take now, for the caller. Read-only. funding: 'allowance' (plan credits cover
-- it), 'credits' (the caller's own credits are needed), 'included' (nothing is charged),
-- 'insufficient', 'unavailable'.
create function public.credit_quote(p_workspace uuid, p_service text, p_units integer default 1) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_kind text; v_label text; v_cycle record; v_pool record; v_plan text; v_on boolean; v_own integer := 0;
  v_four boolean := public.four_plan_enabled(); v_room integer := 0; v_funding text; v_can boolean := false; v_cost integer;
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace) then raise exception 'not_authorized' using errcode = '42501'; end if;
  v_kind := case p_service when 'pdf_statement' then 'statements' when 'ai_assessment' then 'ai' when 'specialized_report' then 'reports' end;
  if v_kind is null then raise exception 'invalid_service' using errcode = '22023'; end if;
  if p_units is null or p_units not between 1 and 2 or (p_units = 2 and v_kind <> 'statements') then raise exception 'invalid_units' using errcode = '22023'; end if;
  v_label := case p_service when 'pdf_statement' then 'PDF statement' when 'ai_assessment' then 'AI financial assessment' else 'Lender summary' end;
  v_cost := public.credit_unit_cost(v_kind, p_units, case when p_service = 'specialized_report' then 'specialized_report:' end);
  v_plan := coalesce(public.workspace_effective_plan(p_workspace), 'free');
  select enabled into v_on from public.credit_controls;
  if v_four then
    select * into v_cycle from public.pricing_credit_cycle(p_workspace);
    select * into v_pool from public.pricing_credit_pool(p_workspace, v_cycle.cycle_start, v_cycle.trial);
    v_room := public.pricing_plan_room(p_workspace, v_kind, v_cycle.cycle_start, v_cycle.trial);
    if v_on then v_own := public.credit_available(auth.uid()); end if;
    v_can := public.pricing_credit_cap(p_workspace, v_kind, v_cycle.trial) > 0;
  end if;
  v_funding := case
    when not v_four and p_service = 'pdf_statement' then 'included'
    when not v_four or not v_can then 'unavailable'
    when v_room >= v_cost then 'allowance'
    when v_room + v_own >= v_cost then 'credits'
    else 'insufficient' end;
  return jsonb_build_object('service', p_service, 'label', v_label, 'enabled', v_four, 'plan', v_plan,
    'funding', v_funding, 'credit_cost', v_cost,
    'balance', case when v_four then greatest(0, v_pool.total - v_pool.used) else 0 end + v_own,
    'allowance_included', case when v_four then v_pool.total end, 'allowance_used', case when v_four then v_pool.used else 0 end,
    'period_resets_at', case when v_four then (v_cycle.cycle_end at time zone 'utc')::date end);
end $$;

-- Hold / charge / give back for the two services the app charges itself (AI assessment, lender
-- summary). Statements, reports, packs and accountant packages are charged by their own paths.
create function public.credit_reserve(p_workspace uuid, p_service text, p_idempotency_key text, p_units integer default 1) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_kind text; v_state text; v_id uuid;
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace) then raise exception 'not_authorized' using errcode = '42501'; end if;
  v_kind := case p_service when 'ai_assessment' then 'ai' when 'specialized_report' then 'reports' end;
  if v_kind is null or p_units is distinct from 1 then raise exception 'invalid_service' using errcode = '22023'; end if;
  if p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 200
     or not starts_with(p_idempotency_key, p_service || ':') then
    raise exception 'invalid_idempotency_key' using errcode = '22023';
  end if;
  v_state := public.pricing_reserve_credit(p_workspace, v_kind, p_idempotency_key, 1, true, auth.uid());
  if v_state = 'disabled' then raise exception 'service_unavailable' using errcode = '55000'; end if;
  if v_state = 'exhausted' then raise exception 'insufficient_credits' using errcode = '23514'; end if;
  select id into v_id from public.pricing_credit_operations
    where workspace_id = p_workspace and kind = v_kind and operation_key = p_idempotency_key;
  return jsonb_build_object('reservation_id', v_id, 'status', case when v_state = 'committed' then 'committed' else 'reserved' end,
    'replayed', v_state <> 'acquired');
end $$;

create function public.credit_finish_internal(p_reservation uuid, p_commit boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.pricing_credit_operations; v_done text := case when p_commit then 'committed' else 'released' end;
begin
  select * into o from public.pricing_credit_operations where id = p_reservation
    and (starts_with(operation_key, 'ai_assessment:') or starts_with(operation_key, 'specialized_report:'));
  if not found or auth.uid() is null or not public.is_workspace_member(o.workspace_id) then
    raise exception 'reservation_not_found' using errcode = '22023';
  end if;
  perform 1 from public.workspace_plans where workspace_id = o.workspace_id for update;
  select * into o from public.pricing_credit_operations where id = p_reservation;
  if o.status = v_done then return v_done; end if;
  if o.status <> 'reserved' then raise exception 'reservation_not_open' using errcode = '22023'; end if;
  perform public.pricing_finish_credit(o.workspace_id, o.kind, o.operation_key, p_commit);
  return v_done;
end $$;

create function public.credit_commit(p_reservation uuid) returns text
language sql security definer set search_path = public, pg_temp as $$
  select public.credit_finish_internal(p_reservation, true);
$$;

create function public.credit_release(p_reservation uuid, p_reason text default null) returns text
language sql security definer set search_path = public, pg_temp as $$
  select public.credit_finish_internal(p_reservation, false);
$$;
revoke all on function public.credit_finish_internal(uuid, boolean) from public, anon, authenticated;
revoke all on function public.credit_reserve(uuid, text, text, integer), public.credit_commit(uuid), public.credit_release(uuid, text) from public, anon;
grant execute on function public.credit_reserve(uuid, text, text, integer), public.credit_commit(uuid), public.credit_release(uuid, text) to authenticated;

-- The caller's balance in one Space (their own personal Space when none is named): that Space's
-- plan credits plus the caller's own, and the history of the caller's own credits.
create function public.my_credit_summary(p_workspace uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_ws uuid := coalesce(p_workspace, public.credit_personal_space(auth.uid())); v_on boolean; v_own integer := 0;
  v_left integer := 0; v_cycle record; v_pool record; v_four boolean := public.four_plan_enabled();
begin
  if auth.uid() is null or not public.is_workspace_member(v_ws) then raise exception 'not_authorized' using errcode = '42501'; end if;
  select enabled into v_on from public.credit_controls;
  if v_on then v_own := public.credit_available(auth.uid()); end if;
  if v_four then
    select * into v_cycle from public.pricing_credit_cycle(v_ws);
    select * into v_pool from public.pricing_credit_pool(v_ws, v_cycle.cycle_start, v_cycle.trial);
    v_left := greatest(0, v_pool.total - v_pool.used);
  end if;
  return jsonb_build_object(
    'enabled', v_on and v_four, 'balance', v_left + v_own, 'plan_remaining', v_left, 'own', v_own,
    'by_origin', coalesce((select jsonb_object_agg(origin, n) from (
        select origin, sum(remaining)::integer n from public.credit_lots
         where user_id = auth.uid() and remaining > 0 and (expires_at is null or expires_at > now()) group by origin) t), '{}'::jsonb)
      || case when v_left > 0 then jsonb_build_object('subscription', v_left) else '{}'::jsonb end,
    'next_expiry', (select jsonb_build_object('credits', sum(remaining), 'expires_at', min(expires_at)) from public.credit_lots
         where user_id = auth.uid() and remaining > 0 and expires_at > now()
           and expires_at = (select min(expires_at) from public.credit_lots where user_id = auth.uid() and remaining > 0 and expires_at > now())),
    'services', jsonb_build_array(
      jsonb_build_object('service', 'ai_assessment', 'label', 'AI financial assessment', 'credit_cost', public.credit_unit_cost('ai', 1, null), 'enabled', v_four),
      jsonb_build_object('service', 'pdf_statement', 'label', 'PDF statement', 'credit_cost', public.credit_unit_cost('statements', 1, null), 'enabled', v_four),
      jsonb_build_object('service', 'specialized_report', 'label', 'Lender summary', 'credit_cost', public.credit_unit_cost('reports', 1, 'specialized_report:'), 'enabled', v_four)),
    'activity', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc, t.id desc) from (
        select l.id, l.created_at, l.entry_type, l.amount, l.origin, l.service,
               case when l.actor is not null and l.entry_type = 'adjust' and l.actor <> auth.uid() then 'OneLedger' end as by_staff,
               case when l.entry_type in ('adjust', 'grant') then l.reason end as note
          from public.credit_ledger l where l.user_id = auth.uid() and l.amount <> 0
          order by l.created_at desc, l.id desc limit 100) t), '[]'::jsonb));
end $$;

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

revoke all on function public.credit_quote(uuid, text, integer), public.my_credit_summary(uuid), public.claim_welcome_credits() from public, anon;
grant execute on function public.credit_quote(uuid, text, integer), public.my_credit_summary(uuid), public.claim_welcome_credits() to authenticated;

-- ---------------------------------------------------------------------------
-- Server-side events (service role)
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

-- Gives back holds a crashed request left open.
create function public.credit_release_stale() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; n integer := 0;
begin
  for r in select workspace_id, kind, operation_key from public.pricing_credit_operations where status = 'reserved'
      and ((kind = 'ai' or operation_key like 'specialized_report:%') and updated_at < now() - interval '1 hour'
        or bought > 0 and updated_at < now() - interval '7 days') loop
    perform 1 from public.workspace_plans where workspace_id = r.workspace_id for update;
    perform public.pricing_finish_credit(r.workspace_id, r.kind, r.operation_key, false);
    n := n + 1;
  end loop;
  return n;
end $$;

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
-- Platform Console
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
    'reward_rules', (select coalesce(jsonb_agg(to_jsonb(r) order by r.event), '[]') from public.credit_reward_rules r),
    'costs', (select coalesce(jsonb_agg(to_jsonb(c) order by c.item), '[]') from public.credit_costs c),
    'outstanding_by_origin', (select coalesce(jsonb_object_agg(origin, n), '{}') from (
        select origin, sum(remaining)::bigint n from public.credit_lots
         where remaining > 0 and (expires_at is null or expires_at > now()) group by origin) t),
    'granted_30d_by_origin', (select coalesce(jsonb_object_agg(origin, n), '{}') from (
        select origin, sum(granted)::bigint n from public.credit_lots where created_at > now() - interval '30 days' group by origin) t),
    'redeemed_30d_by_service', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (
        select kind as service, case when bought > 0 then 'credits' else 'allowance' end as funding, count(*) as uses, sum(cost)::bigint as credits
          from public.pricing_credit_operations where status = 'committed' and updated_at > now() - interval '30 days' group by 1, 2 order by 1, 2) t),
    'open_holds_over_1h', (select count(*) from public.pricing_credit_operations where status = 'reserved' and updated_at < now() - interval '1 hour'),
    'reward_watch', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (
        select left(user_id::text, 8) as user_ref, user_id, count(*) as rewards, sum(granted)::bigint as credits
          from public.credit_lots where origin in ('promotional', 'referral') and created_at > now() - interval '7 days'
         group by user_id having count(*) >= 5 order by 3 desc limit 20) t),
    'discrepancies', (select count(*) from public.credit_lots l
        where l.remaining <> (select coalesce(sum(amount), 0) from public.credit_ledger g where g.lot_id = l.id)));
end $$;

-- One person's own credits and their history.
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
        select id, created_at, entry_type, amount, origin, service, operation_id as reservation_id, reason,
               (select u.email from auth.users u where u.id = actor) as actor_email
          from public.credit_ledger where user_id = p_user order by id desc limit 200) g));
end $$;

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
  if p_user is null or not exists (select 1 from auth.users where id = p_user) then raise exception 'unknown_customer' using errcode = '22023'; end if;
  perform public.credit_lock_account(p_user);
  if p_amount > 0 then
    if exists (select 1 from public.credit_lots where source_key = 'admin:' || p_request_key) then
      return jsonb_build_object('balance', public.credit_available(p_user), 'repeated', true);
    end if;
    v_lot := public.credit_grant_internal(p_user, 'administrative', p_amount, p_expires_at,
      'admin:' || p_request_key, auth.uid(), btrim(p_reason));
  else
    if exists (select 1 from public.credit_ledger where user_id = p_user and entry_type = 'adjust' and reason = btrim(p_reason)
               and actor = auth.uid() and created_at > now() - interval '1 minute') then
      raise exception 'duplicate_adjustment' using errcode = '23505';
    end if;
    perform public.credit_take_internal(p_user, -p_amount, null, 'adjust', auth.uid(), btrim(p_reason), null, null);
  end if;
  perform public.console_audit_internal(v_role, 'credits.adjusted', 'user', left(p_user::text, 8), 'success',
    jsonb_build_object('amount', p_amount, 'lot_id', v_lot));
  return jsonb_build_object('balance', public.credit_available(p_user));
end $$;

-- Give back a delivered use (e.g. a wrong statement): plan credits to the Space, own credits to
-- whoever spent them. Audited.
create function public.console_credit_reverse(p_reservation uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text; v_op public.pricing_credit_operations;
begin
  v_role := public.console_assert('manage_credits');
  if char_length(btrim(coalesce(p_reason, ''))) not between 10 and 500 then raise exception 'reason_required' using errcode = '22023'; end if;
  select * into v_op from public.pricing_credit_operations where id = p_reservation;
  if not found then raise exception 'reservation_not_found' using errcode = '22023'; end if;
  perform 1 from public.workspace_plans where workspace_id = v_op.workspace_id for update;
  select * into v_op from public.pricing_credit_operations where id = p_reservation for update;
  if v_op.status <> 'committed' then raise exception 'reservation_not_committed' using errcode = '22023'; end if;
  update public.pricing_credit_operations set status = 'released', updated_at = now() where id = v_op.id;
  perform public.credit_restore_internal(v_op.id, 'reverse', auth.uid(), btrim(p_reason));
  perform public.console_audit_internal(v_role, 'credits.reversed', 'space', left(v_op.workspace_id::text, 8), 'success',
    jsonb_build_object('operation_id', v_op.id, 'credits', v_op.cost));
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
  public.console_credit_reward_save(text, integer, integer, boolean) from public, anon;
grant execute on function public.console_credit_overview(), public.console_credit_customer(uuid),
  public.console_credit_adjust(uuid, integer, text, timestamptz, text), public.console_credit_reverse(uuid, text),
  public.console_credit_reward_save(text, integer, integer, boolean) to authenticated;

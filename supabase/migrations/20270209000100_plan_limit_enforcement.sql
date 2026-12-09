-- Plan limits at the database boundary, written dark.
--
-- Refuses only the CREATION of one more active wallet, active budget or active savings goal
-- once a workspace is at its plan's allowance. It never deletes, hides or edits an existing
-- row, so a workspace already over a limit keeps everything and simply cannot add more.
-- Reading, export, deletion and account security are not touched (assessment section 7).
--
-- Off by default: plan_enforcement_controls.enforce is false, so applying this migration
-- changes nothing. A service-role write turns it on; setting it false turns it off again.
-- Enforced only for signed-in users (auth.uid() not null): system and service-role writes,
-- such as connection setup, are never refused here.
--
-- The limits are DATA (plan_limit_rules), not code. Only the Personal allowances in the
-- catalogue are seeded. 'free' has NO rule: the owner has not decided what Free gets, and
-- seeding Free more permissive than Personal would make upgrading reduce someone's
-- allowance. Do not enable enforcement until that decision is made and Free has rules.
-- Authorised-user limits (Business, 3) are not here: whether the owner counts is undecided.
--
-- Concurrency: each check first locks the workspace's plan row (FOR UPDATE), so two
-- simultaneous creates serialise and the second sees the first's committed row.

create table public.plan_enforcement_controls (
  singleton boolean primary key default true check (singleton),
  enforce boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.plan_enforcement_controls (singleton, enforce) values (true, false);
alter table public.plan_enforcement_controls enable row level security;
revoke all on public.plan_enforcement_controls from anon, authenticated;

create table public.plan_limit_rules (
  plan text not null check (plan in ('free', 'personal_plus', 'household', 'business')),
  kind text not null check (kind in ('wallets', 'budgets', 'goals')),
  max_count integer not null check (max_count >= 0),
  primary key (plan, kind)
);
alter table public.plan_limit_rules enable row level security;
revoke all on public.plan_limit_rules from anon, authenticated;

-- personal_plus is the stored tier read as the commercial Personal plan.
insert into public.plan_limit_rules (plan, kind, max_count) values
  ('personal_plus', 'wallets', 5),
  ('personal_plus', 'budgets', 5),
  ('personal_plus', 'goals', 3);

comment on table public.plan_limit_rules is
  'Per stored tier: the most active wallets, budgets or goals. A missing row means unlimited. Service-role writes only.';

create or replace function public.check_plan_limit(p_workspace uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_plan text;
  v_max integer;
  v_count integer;
begin
  if auth.uid() is null then return; end if;
  if not (select enforce from public.plan_enforcement_controls) then return; end if;

  select plan into v_plan from public.workspace_plans where workspace_id = p_workspace for update;
  if v_plan is null then return; end if;
  select max_count into v_max from public.plan_limit_rules where plan = v_plan and kind = p_kind;
  if v_max is null then return; end if;

  if p_kind = 'wallets' then
    select count(*) into v_count from public.accounts
      where workspace_id = p_workspace and is_active and archived_at is null;
  elsif p_kind = 'budgets' then
    select count(*) into v_count from public.budgets where workspace_id = p_workspace and status = 'active';
  else
    select count(*) into v_count from public.financial_goals where workspace_id = p_workspace and status = 'active';
  end if;

  if v_count >= v_max then
    raise exception 'plan_limit_reached:%', p_kind
      using errcode = '23514', detail = format('The %s plan allows %s active %s.', v_plan, v_max, p_kind);
  end if;
end;
$$;

create or replace function public.trg_plan_limit_wallets() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if new.is_active and new.archived_at is null then perform public.check_plan_limit(new.workspace_id, 'wallets'); end if;
  elsif (new.is_active and new.archived_at is null) and not (old.is_active and old.archived_at is null) then
    perform public.check_plan_limit(new.workspace_id, 'wallets');
  end if;
  return new;
end $$;

create or replace function public.trg_plan_limit_budgets() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    perform public.check_plan_limit(new.workspace_id, 'budgets');
  end if;
  return new;
end $$;

create or replace function public.trg_plan_limit_goals() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    perform public.check_plan_limit(new.workspace_id, 'goals');
  end if;
  return new;
end $$;

revoke all on function public.check_plan_limit(uuid, text) from public, anon, authenticated;
revoke all on function public.trg_plan_limit_wallets() from public, anon, authenticated;
revoke all on function public.trg_plan_limit_budgets() from public, anon, authenticated;
revoke all on function public.trg_plan_limit_goals() from public, anon, authenticated;

create trigger plan_limit_wallets before insert or update on public.accounts
  for each row execute function public.trg_plan_limit_wallets();
create trigger plan_limit_budgets before insert or update of status on public.budgets
  for each row execute function public.trg_plan_limit_budgets();
create trigger plan_limit_goals before insert or update of status on public.financial_goals
  for each row execute function public.trg_plan_limit_goals();

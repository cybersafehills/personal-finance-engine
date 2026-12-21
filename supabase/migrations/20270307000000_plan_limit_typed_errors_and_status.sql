-- Plan limits, part 2: one typed refusal and a read-only status. Still DARK.
--
-- Changes nothing about WHEN something is refused. plan_enforcement_controls.enforce stays
-- false (this migration never touches it), so applying it changes no behaviour for anyone.
-- What it adds:
--   1. Every refusal now carries a machine-readable hint 'limit=<n>;plan=<stored tier>' beside
--      the unchanged message 'plan_limit_reached:<kind>' and SQLSTATE 23514, so the web and the
--      app can say "Your plan includes up to N wallets" (web/shared/plan-limits.ts).
--   2. One counting helper, plan_limit_used(), used by the wallet/budget/goal guard, the member
--      guard and the status function, so the three can never disagree about what counts.
--   3. plan_limit_status(workspace): what the caller's Space is allowed and has used. Read-only,
--      members only. Works whether or not enforcement is on.
--
-- The guards still only ever refuse the CREATION of one more. They never delete, hide or edit a
-- row, so a Space already over a limit (a downgrade, or data from before limits) keeps
-- everything: it can read, edit, archive and export, and simply cannot add more.
--
-- Counting rules (unchanged, now in one place):
--   wallets  active, not archived accounts
--   budgets  budgets with status 'active' (a draft does not count until activated)
--   goals    goals with status 'active'
--   members  active memberships + unexpired pending invites (the owner is a member)
--
-- ROLLBACK (this migration is additive; nothing depends on it except the hint text):
--   drop function public.plan_limit_status(uuid);
--   then restore the previous bodies of check_plan_limit(uuid,text) from
--   20270209000100_plan_limit_enforcement.sql and trg_business_member_limit() from
--   20270211000000_growth_v2_continuity.sql with `create or replace`, and
--   drop function public.plan_limit_used(uuid,text,uuid);
--   Callers that parse the hint treat a missing hint as "limit unknown" and still refuse.

create or replace function public.plan_limit_used(p_workspace uuid, p_kind text, p_exclude_invite uuid default null)
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  if p_kind = 'wallets' then
    select count(*) into v_count from public.accounts
      where workspace_id = p_workspace and is_active and archived_at is null;
  elsif p_kind = 'budgets' then
    select count(*) into v_count from public.budgets where workspace_id = p_workspace and status = 'active';
  elsif p_kind = 'goals' then
    select count(*) into v_count from public.financial_goals where workspace_id = p_workspace and status = 'active';
  elsif p_kind = 'members' then
    select count(*) into v_count from public.workspace_memberships
      where workspace_id = p_workspace and status = 'active';
    v_count := v_count + (select count(*) from public.workspace_invites
      where workspace_id = p_workspace and status = 'pending' and expires_at > now()
        and (p_exclude_invite is null or id <> p_exclude_invite));
  else
    raise exception 'unknown plan limit kind %', p_kind using errcode = '22023';
  end if;
  return v_count;
end;
$$;
revoke all on function public.plan_limit_used(uuid, text, uuid) from public, anon, authenticated;

create or replace function public.check_plan_limit(p_workspace uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_plan text;
  v_max integer;
begin
  if auth.uid() is null then return; end if;
  if not (select enforce from public.plan_enforcement_controls) then return; end if;

  -- Serialises concurrent creates in one workspace: the second waits here until the first has
  -- committed, then counts a row that now exists.
  select plan into v_plan from public.workspace_plans where workspace_id = p_workspace for update;
  if v_plan is null then return; end if;
  select max_count into v_max from public.plan_limit_rules where plan = v_plan and kind = p_kind;
  if v_max is null then return; end if;

  if public.plan_limit_used(p_workspace, p_kind) >= v_max then
    raise exception 'plan_limit_reached:%', p_kind
      using errcode = '23514',
            detail = format('The %s plan allows %s active %s.', v_plan, v_max, p_kind),
            hint = format('limit=%s;plan=%s', v_max, v_plan);
  end if;
end;
$$;
revoke all on function public.check_plan_limit(uuid, text) from public, anon, authenticated;

create or replace function public.trg_business_member_limit() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare tier text; cap integer; used integer;
begin
  if auth.uid() is null or not (select enforce from public.plan_enforcement_controls) then return new; end if;
  if tg_table_name = 'workspace_invites' then
    if new.status <> 'pending' or new.expires_at <= now() then return new; end if;
    -- Re-sending or editing an invite that already holds a seat takes no new seat.
    if tg_op = 'UPDATE' and old.status = 'pending' and old.workspace_id = new.workspace_id and old.expires_at > now() then return new; end if;
  else
    if new.status <> 'active' then return new; end if;
    -- A role change on someone already active takes no new seat; (re-)adding a removed member does.
    if tg_op = 'UPDATE' and old.status = 'active' and old.workspace_id = new.workspace_id then return new; end if;
  end if;
  select plan into tier from public.workspace_plans where workspace_id = new.workspace_id for update;
  select max_count into cap from public.plan_limit_rules where plan = tier and kind = 'members';
  if cap is null then return new; end if;
  if tg_table_name = 'workspace_invites' then
    used := public.plan_limit_used(new.workspace_id, 'members', new.id);
  else
    -- Accepting an invite adds the membership while that invite is still pending: its own seat
    -- is already counted as an invite, so only active members are counted here.
    select count(*) into used from public.workspace_memberships
      where workspace_id = new.workspace_id and status = 'active';
  end if;
  if used >= cap then
    raise exception 'plan_limit_reached:members' using errcode = '23514',
      detail = format('The %s plan allows %s people, including the owner. Existing members remain available.', tier, cap),
      hint = format('limit=%s;plan=%s', cap, tier);
  end if;
  return new;
end $$;
revoke all on function public.trg_business_member_limit() from public, anon, authenticated;

create or replace function public.plan_limit_status(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_plan text;
  r record;
  v_limits jsonb := '{}'::jsonb;
  v_used integer;
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace_id) then
    raise exception 'plan_limit_status: not a member of this workspace' using errcode = '42501';
  end if;
  select plan into v_plan from public.workspace_plans where workspace_id = p_workspace_id;
  for r in select kind, max_count from public.plan_limit_rules where plan = v_plan order by kind collate "C" loop
    v_used := public.plan_limit_used(p_workspace_id, r.kind);
    v_limits := v_limits || jsonb_build_object(r.kind, jsonb_build_object(
      'limit', r.max_count, 'used', v_used, 'over', v_used > r.max_count, 'can_create', v_used < r.max_count));
  end loop;
  return jsonb_build_object(
    'plan', coalesce(v_plan, 'free'),
    'enforced', (select enforce from public.plan_enforcement_controls),
    'limits', v_limits);
end;
$$;
revoke all on function public.plan_limit_status(uuid) from public, anon;
grant execute on function public.plan_limit_status(uuid) to authenticated;

-- "Shared Space with a partner or family" is sold as VIP and Business only, so a Space on the
-- stored Free or Personal Plus tier holds one person (its owner): no further invites, and no
-- accepting one. Household (read as VIP) has no members rule and Business keeps its 3. Data
-- only, and dark with the rest: nothing is refused until plan_enforcement_controls.enforce is
-- turned on, and Spaces that already have more people keep every one of them.
-- ROLLBACK for this part: delete from public.plan_limit_rules where kind = 'members' and plan in ('free','personal_plus');
insert into public.plan_limit_rules (plan, kind, max_count) values
  ('free', 'members', 1),
  ('personal_plus', 'members', 1);

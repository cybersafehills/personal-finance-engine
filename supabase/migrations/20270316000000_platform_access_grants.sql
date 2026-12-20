-- Platform access grants: free premium access given to a Space by the Platform Owner.
--
-- An entitlement override, NOT billing. No payment, price, subscription or stored plan changes:
--   * workspace_plans.plan stays what billing (or the default) says it is. A renewal, refund or
--     expiry from Apple, Google or Irembo rewrites that row and never touches a grant.
--   * The grant lives in its own table. workspace_effective_plan() combines the two and returns
--     the HIGHER tier; workspace_plan_limit() gives the more generous allowance of the two (Business
--     caps people, VIP does not), so a grant never takes anything from a paying customer.
--   * Revenue and plan counts keep reading the stored plan, so granted Spaces are never
--     counted as paying.
-- Expiry is decided when the plan is read, so nothing has to run for a grant to end.
--
-- The only contact with the purchase path is a guard on subscription_purchase_intents: a Space
-- is not sold what it already has for free. apply_verified_subscription_event is unchanged.
--
-- ROLLBACK: restore check_plan_limit, trg_business_member_limit and plan_limit_status from
--   20270307000000, then drop trigger refuse_purchase_of_granted_access on
--   public.subscription_purchase_intents; drop the functions created here and
--   table public.platform_access_grants; delete permission 'grant_platform_access'.
--   The web and app read get_space_plan(), so roll those back first.

insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'grant_platform_access')
on conflict do nothing;

create table public.platform_access_grants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  plan text not null check (plan in ('personal_plus', 'household', 'business')),
  status text not null default 'active' check (status in ('active', 'replaced', 'revoked')),
  -- Staff only: never returned to the customer.
  reason text not null check (char_length(reason) between 10 and 500),
  -- null = no end date, which the caller has to ask for explicitly.
  expires_at timestamptz,
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  ended_by uuid references auth.users (id) on delete set null,
  ended_at timestamptz,
  end_reason text check (end_reason is null or char_length(end_reason) <= 500),
  constraint access_grant_end_recorded check ((status = 'active') = (ended_at is null))
);
comment on table public.platform_access_grants is
  'Free premium access given to a Space by the Platform Owner. Separate from billing and never counted as revenue. A row past expires_at is expired even while status is active.';
create unique index uq_platform_access_grant_active
  on public.platform_access_grants (workspace_id) where status = 'active';
create index idx_platform_access_grants_history
  on public.platform_access_grants (workspace_id, created_at desc);
alter table public.platform_access_grants enable row level security;
select public.enforce_session_assurance_on('public.platform_access_grants');
revoke all on public.platform_access_grants from anon, authenticated, service_role;
grant select on public.platform_access_grants to service_role;

-- ---------------------------------------------------------------------------
-- The one resolver
-- ---------------------------------------------------------------------------
create function public.plan_rank(p_plan text) returns integer
language sql immutable set search_path = public, pg_temp as $$
  select array_position(array['free', 'personal_plus', 'household', 'business'], p_plan);
$$;

create function public.workspace_effective_plan(p_workspace uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select t.plan from (
    select plan from public.workspace_plans where workspace_id = p_workspace
    union all
    select plan from public.platform_access_grants
      where workspace_id = p_workspace and status = 'active' and (expires_at is null or expires_at > now())
  ) t order by public.plan_rank(t.plan) desc limit 1;
$$;
-- The allowance for one kind; null = no limit. A plan with no rule has no limit.
create function public.workspace_plan_limit(p_workspace uuid, p_kind text) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select case when bool_or(r.max_count is null) then null else max(r.max_count) end
  from (
    select plan from public.workspace_plans where workspace_id = p_workspace
    union all
    select plan from public.platform_access_grants
      where workspace_id = p_workspace and status = 'active' and (expires_at is null or expires_at > now())
  ) t left join public.plan_limit_rules r on r.plan = t.plan and r.kind = p_kind;
$$;
revoke all on function public.plan_rank(text), public.workspace_effective_plan(uuid),
  public.workspace_plan_limit(uuid, text) from public, anon, authenticated;

-- What web and the app read. Any member may; the reason and the staff member are not included.
create function public.get_space_plan(p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare p public.workspace_plans; g public.platform_access_grants;
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  select * into p from public.workspace_plans where workspace_id = p_workspace;
  select * into g from public.platform_access_grants
    where workspace_id = p_workspace and status = 'active' and (expires_at is null or expires_at > now());
  return jsonb_build_object(
    'plan', coalesce(public.workspace_effective_plan(p_workspace), 'free'),
    'stored_plan', coalesce(p.plan, 'free'),
    'trial_ends_at', p.trial_ends_at,
    'granted_plan', g.plan,
    'grant_expires_at', g.expires_at);
end $$;
revoke all on function public.get_space_plan(uuid) from public, anon;
grant execute on function public.get_space_plan(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Plan limits: bodies are 20270307000000's, reading the effective plan. The stored row is still
-- locked first, which is what serialises concurrent creates.
-- ---------------------------------------------------------------------------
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
  v_plan := public.workspace_effective_plan(p_workspace);
  v_max := public.workspace_plan_limit(p_workspace, p_kind);
  if v_max is null then return; end if;

  if public.plan_limit_used(p_workspace, p_kind) >= v_max then
    raise exception 'plan_limit_reached:%', p_kind
      using errcode = '23514',
            detail = format('The %s plan allows %s active %s.', v_plan, v_max, p_kind),
            hint = format('limit=%s;plan=%s', v_max, v_plan);
  end if;
end;
$$;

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
  tier := public.workspace_effective_plan(new.workspace_id);
  cap := public.workspace_plan_limit(new.workspace_id, 'members');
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
  v_plan := public.workspace_effective_plan(p_workspace_id);
  for r in select k.kind, public.workspace_plan_limit(p_workspace_id, k.kind) as max_count
      from (select distinct kind from public.plan_limit_rules) k
      where public.workspace_plan_limit(p_workspace_id, k.kind) is not null order by k.kind collate "C" loop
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

-- ---------------------------------------------------------------------------
-- Never sell a Space what it already has for free
-- ---------------------------------------------------------------------------
-- A higher plan can still be bought, and a Space with a current subscription can still change it.
create function public.refuse_purchase_of_granted_access() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare granted text; wanted text;
begin
  select plan into granted from public.platform_access_grants
    where workspace_id = new.workspace_id and status = 'active' and (expires_at is null or expires_at > now());
  if granted is null or exists (select 1 from public.verified_subscriptions
      where workspace_id = new.workspace_id and status in ('trialing', 'active', 'past_due', 'cancelled')) then
    return new;
  end if;
  select case plan_code when 'personal' then 'personal_plus' when 'vip' then 'household' else 'business' end
    into wanted from public.subscription_products where id = new.product_id;
  if public.plan_rank(wanted) <= public.plan_rank(granted) then
    raise exception 'access_already_granted' using errcode = '23505';
  end if;
  return new;
end $$;
revoke all on function public.refuse_purchase_of_granted_access() from public, anon, authenticated;
create trigger refuse_purchase_of_granted_access before insert on public.subscription_purchase_intents
  for each row execute function public.refuse_purchase_of_granted_access();

-- ---------------------------------------------------------------------------
-- Console: Platform Owner only (grant_platform_access), two-step sign-in, audited
-- ---------------------------------------------------------------------------
create function public.console_access_grants(p_customer_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.console_assert('grant_platform_access');
  return jsonb_build_object(
    'spaces', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id, 'ref', left(w.id::text, 8), 'name', w.name, 'kind', w.kind,
        'stored_plan', wp.plan, 'effective_plan', public.workspace_effective_plan(w.id),
        'subscription', (select jsonb_build_object('provider', s.provider, 'status', s.status, 'period_end', s.period_end)
          from public.verified_subscriptions s
          where s.workspace_id = w.id and s.status in ('trialing', 'active', 'past_due', 'cancelled')
          order by s.updated_at desc limit 1)
      ) order by w.created_at)
      from public.workspace_memberships m
      join public.workspaces w on w.id = m.workspace_id
      left join public.workspace_plans wp on wp.workspace_id = w.id
      where m.user_id = p_customer_id and m.status = 'active' and m.role = 'owner'), '[]'::jsonb),
    'grants', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc) from (
        select g.id, g.workspace_id, w.name as space_name, g.plan, g.reason, g.expires_at, g.created_at, g.ended_at, g.end_reason,
               case when g.status = 'active' and g.expires_at <= now() then 'expired' else g.status end as status,
               (select u.email from auth.users u where u.id = g.granted_by) as granted_by_email
        from public.platform_access_grants g
        join public.workspaces w on w.id = g.workspace_id
        join public.workspace_memberships m on m.workspace_id = g.workspace_id
          and m.user_id = p_customer_id and m.status = 'active' and m.role = 'owner'
        order by g.created_at desc limit 50) r), '[]'::jsonb));
end $$;

-- Grants access, or replaces the current grant (to extend it or change the plan).
create function public.console_access_grant(p_customer_id uuid, p_workspace uuid, p_plan text,
  p_expires_at timestamptz, p_no_expiry boolean, p_reason text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text; v_id uuid;
begin
  v_role := public.console_assert('grant_platform_access');
  if p_plan is null or p_plan not in ('personal_plus', 'household', 'business') then
    raise exception 'invalid_plan' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 10 and 500 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  -- "No end date" has to be asked for; a missing date is an error, never forever.
  if (p_expires_at is null) is distinct from coalesce(p_no_expiry, false)
    or p_expires_at <= now() or p_expires_at > now() + interval '10 years' then
    raise exception 'invalid_access_end' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspace_memberships
      where workspace_id = p_workspace and user_id = p_customer_id and status = 'active' and role = 'owner') then
    raise exception 'not_space_owner' using errcode = '22023';
  end if;
  -- Serialises with another grant, plan-limit checks and the purchase guard.
  perform 1 from public.workspace_plans where workspace_id = p_workspace for update;
  update public.platform_access_grants set status = 'replaced', ended_at = now(), ended_by = auth.uid()
    where workspace_id = p_workspace and status = 'active';
  insert into public.platform_access_grants (workspace_id, plan, reason, expires_at, granted_by)
    values (p_workspace, p_plan, btrim(p_reason), p_expires_at, auth.uid()) returning id into v_id;
  perform public.console_audit_internal(v_role, 'platform_access.granted', 'workspace', left(p_workspace::text, 8), 'success',
    jsonb_build_object('grant_id', v_id, 'plan', p_plan, 'expires_at', p_expires_at));
  return v_id;
end $$;

create function public.console_access_revoke(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text; v_ws uuid;
begin
  v_role := public.console_assert('grant_platform_access');
  if char_length(btrim(coalesce(p_reason, ''))) not between 10 and 500 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  select workspace_id into v_ws from public.platform_access_grants where id = p_id;
  perform 1 from public.workspace_plans where workspace_id = v_ws for update;
  update public.platform_access_grants
    set status = 'revoked', ended_at = now(), ended_by = auth.uid(), end_reason = btrim(p_reason)
    where id = p_id and status = 'active' and (expires_at is null or expires_at > now());
  if not found then raise exception 'access_not_active' using errcode = '22023'; end if;
  perform public.console_audit_internal(v_role, 'platform_access.revoked', 'workspace', left(v_ws::text, 8), 'success',
    jsonb_build_object('grant_id', p_id));
end $$;

revoke all on function public.console_access_grants(uuid),
  public.console_access_grant(uuid, uuid, text, timestamptz, boolean, text),
  public.console_access_revoke(uuid, text) from public, anon;
grant execute on function public.console_access_grants(uuid),
  public.console_access_grant(uuid, uuid, text, timestamptz, boolean, text),
  public.console_access_revoke(uuid, text) to authenticated;

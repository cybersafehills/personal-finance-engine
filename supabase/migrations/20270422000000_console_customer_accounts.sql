-- Platform Console: customer emails, and pausing, suspending or deleting customer accounts.
--
-- Owner decisions (29 December 2026):
--   * Emails and these actions are for the Platform Owner only. Other roles keep the directory as it
--     was: no email is returned, and an email search finds nothing, so a hit cannot confirm an address.
--   * Pause blocks sign-in until a date and lifts by itself. Suspend blocks until reactivated.
--   * Delete blocks at once and erases after 30 days through the existing account-deletion queue, and
--     can be undone until then. Delete now erases at once, for test accounts.
--
-- HOW THE BLOCK WORKS. profiles.status = 'suspended' was only a label. The block is
-- auth.users.banned_until, which Supabase Auth checks on sign-in and token refresh:
--   * sessions are removed, so no refresh, and phone alerts stop (they need a live session);
--   * an access token already issued lives up to an hour, so the API hook answers 401 to it, and
--     session_assurance_ok() refuses it for Storage and Realtime;
--   * a pause needs no job to end it: banned_until simply passes.
-- NOT stopped by a block: money messages from a paired phone are still recorded (so a pause leaves no
-- gap), and Apple or Google keep charging a store subscription until the customer cancels it.
--
-- ROLLBACK: update auth.users set banned_until = null for rows with an open customer_account_holds row;
--   restore require_second_factor_for_api and session_assurance_ok from 20270312000000,
--   console_customer_directory from 20270120000001 and console_customer_detail from 20270121000000;
--   drop the functions and table created here; delete the two permissions.

insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'view_customer_email'),
  ('platform_owner', 'manage_customer_accounts')
on conflict do nothing;

create table public.customer_account_holds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('paused', 'suspended', 'deleting')),
  -- Staff only: never returned to the customer.
  reason text not null check (char_length(reason) between 10 and 500),
  ends_at timestamptz,
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  lifted_by uuid references auth.users (id) on delete set null,
  lifted_at timestamptz,
  constraint customer_hold_end check ((kind = 'paused') = (ends_at is not null))
);
comment on table public.customer_account_holds is
  'Why a customer account is blocked, written by the Platform Console. The block itself is auth.users.banned_until. A pause past ends_at is over even while lifted_at is null.';
create unique index uq_customer_account_hold_open on public.customer_account_holds (user_id) where lifted_at is null;
create index idx_customer_account_holds_user on public.customer_account_holds (user_id, set_at desc);
alter table public.customer_account_holds enable row level security;
select public.enforce_session_assurance_on('public.customer_account_holds');
revoke all on public.customer_account_holds from public, anon, authenticated, service_role;
grant select on public.customer_account_holds to service_role;

-- ---------------------------------------------------------------------------
-- The block, for access tokens that were issued before it
-- ---------------------------------------------------------------------------
create function public.caller_account_blocked() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and u.banned_until > now())
$$;
revoke all on function public.caller_account_blocked() from public, anon, authenticated;

-- Same as 20270312000000, plus the block. The kill switch still turns off only the second-factor part.
create or replace function public.session_assurance_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.caller_account_blocked() and not (
    coalesce(
      (select c.enabled from public.security_enforcement_controls c
        where c.control = 'database_mfa_enforcement'),
      true)
    and public.mfa_second_factor_owed()
  )
$$;

-- Same as 20270312000000, plus the block, which comes before every exception but signing a phone out.
create or replace function public.require_second_factor_for_api()
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_path text := current_setting('request.path', true);
begin
  if v_path = '/rpc/unregister_push_device' then
    return;
  end if;
  if public.caller_account_blocked() then
    raise sqlstate 'PT401' using message = 'account_blocked';
  end if;
  if not public.recovery_gate_ok() then
    raise sqlstate 'PT401' using message = 'mfa_reenrollment_required';
  end if;
  if v_path in (
    '/rpc/console_my_access',
    '/rpc/invite_preview',
    '/rpc/resolve_payment_request',
    '/rpc/resolve_payment_request_with_details'
  ) then
    return;
  end if;
  if not public.session_assurance_ok() then
    raise sqlstate 'PT401' using message = 'mfa_required';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- What the console shows
-- ---------------------------------------------------------------------------
create function public.customer_account_status(p_user uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select h.kind from public.customer_account_holds h
      where h.user_id = p_user and h.lifted_at is null and (h.ends_at is null or h.ends_at > now())),
    (select p.status from public.profiles p where p.id = p_user));
$$;
-- A store keeps charging whatever we do to the account, so staff are told first.
create function public.customer_store_subscription(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.verified_subscriptions s
      join public.workspace_memberships m on m.workspace_id = s.workspace_id
     where m.user_id = p_user and m.role = 'owner' and m.status = 'active'
       and s.status in ('trialing', 'active', 'past_due'));
$$;
revoke all on function public.customer_account_status(uuid), public.customer_store_subscription(uuid)
  from public, anon, authenticated;

create or replace function public.console_customer_directory(
  p_search text default null,
  p_status text default null,
  p_limit integer default 25,
  p_before_created timestamptz default null,
  p_before_id uuid default null
)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_search text := nullif(btrim(p_search), '');
  v_like text := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_role text;
  v_emails boolean;
  v_result jsonb;
begin
  v_role := public.console_assert('view_customer_metadata');
  v_emails := exists (
    select 1 from public.console_role_permissions rp
     where rp.role = v_role and rp.permission = 'view_customer_email');

  if p_status is not null and p_status not in ('active', 'paused', 'suspended', 'deleting') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(
    case when v_emails then to_jsonb(c) else to_jsonb(c) - 'email' - 'store_subscription' - 'is_staff' end
    order by c.created_at desc, c.id desc), '[]'::jsonb)
  into v_result
  from (
    select
      p.id,
      left(p.id::text, 8) as customer_ref,
      p.display_name,
      u.email,
      public.customer_account_status(p.id) as status,
      p.created_at,
      (select count(*) from public.workspace_memberships m
        where m.user_id = p.id and m.status = 'active') as workspaces,
      (select wp.plan
         from public.workspace_memberships m
         join public.workspace_plans wp on wp.workspace_id = m.workspace_id
        where m.user_id = p.id and m.status = 'active'
        order by case wp.plan
                   when 'business' then 4 when 'household' then 3
                   when 'personal_plus' then 2 else 1 end desc
        limit 1) as top_plan,
      (select max(t.created_at)
         from public.workspace_memberships m
         join public.transactions t on t.workspace_id = m.workspace_id
        where m.user_id = p.id and m.status = 'active') as last_activity,
      public.customer_store_subscription(p.id) as store_subscription,
      exists (select 1 from public.console_staff s where s.user_id = p.id) as is_staff
    from public.profiles p
    left join auth.users u on u.id = p.id
    where (p_status is null or public.customer_account_status(p.id) = p_status)
      and (v_search is null
           or p.id::text like lower(replace(replace(v_search, '%', ''), '_', '')) || '%'
           or p.display_name ilike v_like
           or (v_emails and u.email ilike v_like))
      and (p_before_created is null
           or (p.created_at, p.id) < (p_before_created, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by p.created_at desc, p.id desc
    limit v_limit
  ) c;
  return v_result;
end;
$$;

-- The detail page keeps its function; email, the block and its history are a separate, owner-only read.
create function public.console_customer_account(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.console_assert('view_customer_email');
  perform public.console_assert('manage_customer_accounts');
  return (
    select jsonb_build_object(
      'email', u.email,
      'status', public.customer_account_status(p.id),
      'is_staff', exists (select 1 from public.console_staff s where s.user_id = p.id),
      'store_subscription', public.customer_store_subscription(p.id),
      'erase_on', (select d.scheduled_for from public.account_deletion_requests d
                    where d.user_id = p.id and d.status = 'scheduled'),
      'holds', coalesce((
        select jsonb_agg(to_jsonb(h) order by h.set_at desc) from (
          select q.id, q.kind, q.reason, q.ends_at, q.set_at, q.lifted_at,
                 (select s.email from auth.users s where s.id = q.set_by) as set_by_email
          from public.customer_account_holds q where q.user_id = p.id
          order by q.set_at desc limit 20) h), '[]'::jsonb))
    from public.profiles p join auth.users u on u.id = p.id where p.id = p_id);
end $$;

-- ---------------------------------------------------------------------------
-- The actions. One customer per call: the console loops over a selection, so one refusal
-- neither stops nor hides the others.
-- ---------------------------------------------------------------------------
create function public.console_customer_action(p_id uuid, p_action text, p_reason text, p_until timestamptz default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_role text;
  v_now_status text;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  v_role := public.console_assert('manage_customer_accounts');
  if p_action is null or p_action not in ('pause', 'suspend', 'reactivate', 'delete', 'delete_now') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  -- Lifting a block must never be harder than setting one.
  if p_action <> 'reactivate' then perform public.console_assert_recent_mfa(); end if;
  if char_length(v_reason) not between 10 and 500 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  if p_action = 'pause' and (p_until is null or p_until <= now() or p_until > now() + interval '1 year 1 day') then
    raise exception 'invalid_pause_end' using errcode = '22023';
  end if;
  if p_id = auth.uid() then raise exception 'own_account' using errcode = '22023'; end if;
  if exists (select 1 from public.console_staff where user_id = p_id) then
    raise exception 'staff_customer' using errcode = '22023';
  end if;
  -- Serialises two staff members, or a double click, on one customer.
  perform 1 from auth.users where id = p_id for update;
  if not found then raise exception 'customer_not_found' using errcode = 'P0002'; end if;
  v_now_status := public.customer_account_status(p_id);

  if p_action = 'reactivate' then
    if v_now_status = 'active' then raise exception 'already_active' using errcode = '22023'; end if;
    -- Only the deletion this console scheduled is withdrawn, never one the customer asked for.
    if v_now_status = 'deleting' then
      update public.account_deletion_requests set status = 'cancelled', cancelled_at = now()
        where user_id = p_id and status = 'scheduled';
    end if;
    update public.customer_account_holds set lifted_at = now(), lifted_by = auth.uid()
      where user_id = p_id and lifted_at is null;
    update auth.users set banned_until = null where id = p_id;
    update public.profiles set status = 'active' where id = p_id;
    perform public.console_audit_internal(v_role, 'customer.reactivated', 'customer', left(p_id::text, 8), 'success',
      jsonb_build_object('from', v_now_status));
    return;
  end if;

  if v_now_status = 'deleting' and p_action <> 'delete_now' then
    raise exception 'deletion_scheduled' using errcode = '22023';
  end if;

  if p_action in ('delete', 'delete_now') then
    -- The rules execute_account_deletion enforces, checked now so a refusal is not found in 30 days.
    if exists (
      select 1 from public.workspaces w
        join public.workspace_memberships m on m.workspace_id = w.id
       where w.kind <> 'personal' and m.user_id = p_id and m.role = 'owner' and m.status = 'active'
         and exists (select 1 from public.workspace_memberships o
                      where o.workspace_id = w.id and o.status = 'active' and o.user_id <> p_id)) then
      raise exception 'owns_shared_space' using errcode = '22023';
    end if;
    if exists (
      select 1 from public.source_space_links l
        join public.financial_sources s on s.id = l.financial_source_id
        join public.workspace_memberships o on o.workspace_id = l.workspace_id
       where s.owner_user_id = p_id and l.status in ('active', 'paused')
         and o.status = 'active' and o.user_id <> p_id) then
      raise exception 'shares_wallet' using errcode = '22023';
    end if;
  end if;

  if p_action = 'delete_now' then
    -- The staff reason stays out of the permanent log, which outlives the person's data.
    insert into public.account_deletion_requests (user_id, reason, scheduled_for)
      values (p_id, 'Erased from the Platform Console', now())
      on conflict (user_id) do update set status = 'scheduled', reason = excluded.reason, requested_at = now(),
        scheduled_for = now(), cancelled_at = null, completed_at = null;
    perform public.erase_account(p_id);
    perform public.console_audit_internal(v_role, 'customer.erased', 'customer', left(p_id::text, 8));
    return;
  end if;

  if p_action = 'delete' then
    if exists (select 1 from public.account_deletion_requests where user_id = p_id and status = 'scheduled') then
      raise exception 'customer_asked_deletion' using errcode = '22023';
    end if;
    insert into public.account_deletion_requests (user_id, reason, scheduled_for)
      values (p_id, 'Scheduled from the Platform Console', now() + interval '30 days')
      on conflict (user_id) do update set status = 'scheduled', reason = excluded.reason, requested_at = now(),
        scheduled_for = excluded.scheduled_for, cancelled_at = null, completed_at = null;
  end if;

  update public.customer_account_holds set lifted_at = now(), lifted_by = auth.uid()
    where user_id = p_id and lifted_at is null;
  insert into public.customer_account_holds (user_id, kind, reason, ends_at, set_by)
    values (p_id, case p_action when 'pause' then 'paused' when 'suspend' then 'suspended' else 'deleting' end,
            v_reason, case when p_action = 'pause' then p_until end, auth.uid());
  -- A real date, not 'infinity': Supabase Auth cannot read that.
  update auth.users set banned_until = case when p_action = 'pause' then p_until else now() + interval '100 years' end
    where id = p_id;
  delete from auth.sessions where user_id = p_id;
  -- The label other console pages read. A pause ends without a job, so it never sets the label.
  update public.profiles set status = case when p_action = 'pause' then 'active' else 'suspended' end where id = p_id;
  perform public.console_audit_internal(v_role,
    case p_action when 'pause' then 'customer.paused' when 'suspend' then 'customer.suspended' else 'customer.deletion_scheduled' end,
    'customer', left(p_id::text, 8), 'success', jsonb_strip_nulls(jsonb_build_object('until', p_until)));
end $$;

revoke all on function public.console_customer_account(uuid),
  public.console_customer_action(uuid, text, text, timestamptz) from public, anon;
grant execute on function public.console_customer_account(uuid),
  public.console_customer_action(uuid, text, text, timestamptz) to authenticated;

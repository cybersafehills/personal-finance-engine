-- Account recovery hardening. The owner's rule stands: one authorised staff
-- member can approve an ordinary reset. This adds:
--   * a recent two-step check for the approving staff member
--   * separate permissions to grant, withdraw and second-approve
--   * a recorded identity check, ticket scope and rate limits
--   * a one-time code emailed to the address on file, needed to complete
--   * a second approver for privileged or suspicious accounts only
--   * a 24-hour approval (the support ticket can stay open longer)
--   * customer notices, audit rows for customer steps, and
--   * two-step set-up required again before data can be read after recovery.
--
-- Deploy order: the web app and console that match this must be deployed right
-- after it. Until then the old console cannot grant and the old web app cannot
-- complete a Support reset (both fail closed); recovery codes keep working.

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'revoke_mfa_reset'),
  ('platform_admin', 'revoke_mfa_reset'),
  ('support_agent', 'revoke_mfa_reset'),
  ('security_admin', 'revoke_mfa_reset'),
  ('platform_owner', 'approve_escalated_mfa_reset'),
  ('security_admin', 'approve_escalated_mfa_reset');

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
-- Approvals made under the old rules carry no identity record: withdraw them.
update public.mfa_reset_requests set status = 'cancelled' where status = 'approved';

alter table public.mfa_reset_requests
  drop constraint mfa_reset_requests_status_check,
  add constraint mfa_reset_requests_status_check
    check (status in ('pending_approval', 'approved', 'cancelled', 'used', 'expired')),
  alter column expires_at set default now() + interval '24 hours',
  add column verification_methods text[] not null default '{}',
  add column escalation_reasons text[] not null default '{}',
  add column customer_email text,
  add column approved_by uuid,
  add column approved_at timestamptz,
  add column code_hash text,
  add column code_expires_at timestamptz,
  add column code_sent_at timestamptz,
  add column code_sends integer not null default 0,
  add column code_failures integer not null default 0;

drop index public.mfa_reset_requests_one_open;
create unique index mfa_reset_requests_one_open
  on public.mfa_reset_requests (user_id) where status in ('pending_approval', 'approved');

-- ---------------------------------------------------------------------------
-- Customer notices, sent by the web app (the console has no mail access)
-- ---------------------------------------------------------------------------
create table public.mfa_security_notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('reset_requested', 'reset_approved', 'reset_withdrawn')),
  -- The address on file when it happened, so a later change cannot redirect it.
  email text not null,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  attempts integer not null default 0
);
alter table public.mfa_security_notices enable row level security;
revoke all on public.mfa_security_notices from anon, authenticated;
grant select, insert, update on public.mfa_security_notices to service_role;

create function public.claim_mfa_security_notices(p_limit integer default 25)
returns table (id uuid, kind text, email text)
language sql security definer set search_path = public as $$
  update public.mfa_security_notices n
     set claimed_at = now(), attempts = n.attempts + 1
   where n.id in (
     select q.id from public.mfa_security_notices q
      where q.sent_at is null and q.attempts < 5
        and (q.claimed_at is null or q.claimed_at < now() - interval '10 minutes')
      order by q.created_at
      limit greatest(1, least(p_limit, 100))
      for update skip locked)
  returning n.id, n.kind, n.email;
$$;

create function public.mark_mfa_security_notice_sent(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.mfa_security_notices set sent_at = now() where id = p_id;
$$;

-- Customer-side recovery steps in the same append-only trail as staff actions.
create function public.mfa_audit_customer(p_user uuid, p_action text, p_outcome text default 'success')
returns void language sql security definer set search_path = public as $$
  insert into public.console_audit_events (actor_user_id, actor_role, action, target_type, target_id, outcome)
  values (p_user, 'customer', p_action, 'customer', left(p_user::text, 8), p_outcome);
$$;

-- ---------------------------------------------------------------------------
-- Staff side
-- ---------------------------------------------------------------------------
-- A two-step code entered within the last 15 minutes, not merely a session that
-- once had one.
create function public.console_assert_recent_mfa()
returns void language plpgsql security definer set search_path = public stable as $$
begin
  if not exists (
    select 1 from jsonb_array_elements(
      case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
     where a ->> 'method' in ('totp', 'mfa/totp', 'mfa/phone', 'mfa/webauthn')
       and (a ->> 'timestamp')::bigint > extract(epoch from now())::bigint - 900
  ) then
    raise exception 'mfa_stale' using errcode = '42501';
  end if;
end $$;
revoke all on function public.console_assert_recent_mfa() from public, anon, authenticated;

-- Why this account needs a second approver. Empty for an ordinary account.
create function public.mfa_reset_escalation_reasons(p_user uuid)
returns text[] language sql stable security definer set search_path = public as $$
  select array_remove(array[
    case when exists (
      select 1 from public.workspace_memberships m
        join public.workspaces w on w.id = m.workspace_id
       where m.user_id = p_user and m.status = 'active' and m.role in ('owner', 'admin')
         and w.kind = 'organization'
         and exists (select 1 from public.workspace_memberships o
                      where o.workspace_id = w.id and o.user_id <> p_user and o.status = 'active')
    ) then 'manages_others' end,
    case when exists (select 1 from public.mfa_reset_requests
                       where user_id = p_user and status = 'used' and used_at > now() - interval '30 days')
    then 'recent_reset' end,
    case when exists (select 1 from public.mfa_recovery_attempts
                       where user_id = p_user and failed >= 5 and window_start > now() - interval '7 days')
    then 'recovery_code_guessing' end,
    case when exists (select 1 from auth.users
                       where id = p_user
                         and (recovery_sent_at > now() - interval '72 hours'
                              or email_change_sent_at > now() - interval '7 days'))
    then 'recent_password_or_email_change' end
  ], null);
$$;
revoke all on function public.mfa_reset_escalation_reasons(uuid) from public, anon, authenticated;

drop function public.console_mfa_reset_grant(uuid, uuid, text);
create function public.console_mfa_reset_grant(
  p_customer_id uuid, p_ticket_id uuid, p_reason text,
  p_methods text[], p_suspicious boolean default false
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_id uuid;
  v_email text;
  v_methods text[];
  v_reasons text[];
  v_status text;
begin
  v_role := public.console_assert('reset_customer_mfa');
  perform public.console_assert_recent_mfa();
  if p_customer_id = auth.uid() then
    raise exception 'cannot_target_self' using errcode = '42501';
  end if;
  if exists (select 1 from public.console_staff where user_id = p_customer_id) then
    raise exception 'staff_account' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.mfa_factors where user_id = p_customer_id and status = 'verified') then
    raise exception 'mfa_not_enrolled' using errcode = '22023';
  end if;
  -- The ticket must be this customer's, about access, still open, and not
  -- somebody else's to work.
  if not exists (
    select 1 from public.console_support_tickets
     where id = p_ticket_id and customer_id = p_customer_id
       and category in ('account_access', 'security_concern')
       and status in ('open', 'in_progress', 'waiting', 'escalated')
       and (assigned_to is null or assigned_to = auth.uid())
  ) then
    raise exception 'ticket_required' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 10 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct m), '{}') into v_methods
    from unnest(coalesce(p_methods, '{}')) m
   where m in ('registered_email_reply', 'registered_phone_callback',
               'account_history_questions', 'video_identity_check', 'in_person_identity_check');
  -- Two independent checks, at least one of which reaches the person themself.
  if cardinality(v_methods) < 2
     or not v_methods && array['registered_phone_callback', 'video_identity_check', 'in_person_identity_check'] then
    raise exception 'verification_required' using errcode = '22023';
  end if;
  select email into v_email from auth.users
   where id = p_customer_id and email_confirmed_at is not null;
  if v_email is null then
    raise exception 'email_unverified' using errcode = '22023';
  end if;

  -- Serialise grants per staff member so the limit cannot be raced.
  perform pg_advisory_xact_lock(hashtextextended('mfa_reset_grant:' || auth.uid()::text, 0));
  if (select count(*) from public.mfa_reset_requests
       where requested_by = auth.uid() and created_at > now() - interval '24 hours') >= 5
     or (select count(*) from public.mfa_reset_requests
          where user_id = p_customer_id and created_at > now() - interval '7 days') >= 3 then
    raise exception 'rate_limited' using errcode = '22023';
  end if;

  update public.mfa_reset_requests q set status = 'expired'
   where q.user_id = p_customer_id and q.status in ('pending_approval', 'approved')
     and (q.expires_at <= now()
          or exists (select 1 from auth.mfa_factors f
                      where f.user_id = p_customer_id and f.status = 'verified' and f.created_at > q.created_at));

  v_reasons := public.mfa_reset_escalation_reasons(p_customer_id);
  if p_suspicious then v_reasons := v_reasons || 'flagged_by_staff'::text; end if;
  v_status := case when cardinality(v_reasons) = 0 then 'approved' else 'pending_approval' end;

  insert into public.mfa_reset_requests
      (user_id, ticket_id, reason, requested_by, status, verification_methods, escalation_reasons, customer_email)
    values (p_customer_id, p_ticket_id, btrim(p_reason), auth.uid(), v_status, v_methods, v_reasons, v_email)
    returning id into v_id;
  insert into public.mfa_security_notices (user_id, kind, email)
    values (p_customer_id, case v_status when 'approved' then 'reset_approved' else 'reset_requested' end, v_email);
  perform public.console_audit_internal(v_role,
    case v_status when 'approved' then 'mfa_reset.granted' else 'mfa_reset.escalated' end,
    'customer', left(p_customer_id::text, 8));
  return jsonb_build_object('id', v_id, 'status', v_status, 'escalation_reasons', to_jsonb(v_reasons));
exception when unique_violation then
  raise exception 'already_approved' using errcode = '22023';
end $$;

-- The second approver for privileged or suspicious accounts.
create function public.console_mfa_reset_approve(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_req public.mfa_reset_requests%rowtype;
begin
  v_role := public.console_assert('approve_escalated_mfa_reset');
  perform public.console_assert_recent_mfa();
  select * into v_req from public.mfa_reset_requests where id = p_id for update;
  if v_req.id is null or v_req.status <> 'pending_approval' or v_req.expires_at <= now()
     or exists (select 1 from auth.mfa_factors f
                 where f.user_id = v_req.user_id and f.status = 'verified' and f.created_at > v_req.created_at) then
    raise exception 'not_open' using errcode = '22023';
  end if;
  if v_req.requested_by = auth.uid() then
    raise exception 'self_approval_forbidden' using errcode = '42501';
  end if;
  if v_req.user_id = auth.uid()
     or exists (select 1 from public.console_staff where user_id = v_req.user_id) then
    raise exception 'staff_account' using errcode = '42501';
  end if;
  update public.mfa_reset_requests
     set status = 'approved', approved_by = auth.uid(), approved_at = now(),
         expires_at = now() + interval '24 hours'
   where id = p_id;
  insert into public.mfa_security_notices (user_id, kind, email)
    values (v_req.user_id, 'reset_approved', v_req.customer_email);
  perform public.console_audit_internal(v_role, 'mfa_reset.approved', 'customer', left(v_req.user_id::text, 8));
end $$;

-- Withdrawing takes effect at once and needs no fresh code: stopping a reset
-- must never be harder than starting one.
create or replace function public.console_mfa_reset_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_req public.mfa_reset_requests%rowtype;
begin
  v_role := public.console_assert('revoke_mfa_reset');
  update public.mfa_reset_requests set status = 'cancelled', code_hash = null
   where id = p_id and status in ('pending_approval', 'approved') returning * into v_req;
  if v_req.id is null then raise exception 'not_open' using errcode = '22023'; end if;
  if v_req.customer_email is not null then
    insert into public.mfa_security_notices (user_id, kind, email)
      values (v_req.user_id, 'reset_withdrawn', v_req.customer_email);
  end if;
  perform public.console_audit_internal(v_role, 'mfa_reset.cancelled', 'customer', left(v_req.user_id::text, 8));
end $$;

-- With a customer: that customer's history. Without: everything waiting for a
-- second approver.
create or replace function public.console_mfa_reset_list(p_customer_id uuid)
returns jsonb language plpgsql security definer set search_path = public stable as $$
begin
  if p_customer_id is null then
    perform public.console_assert('approve_escalated_mfa_reset');
  else
    begin
      perform public.console_assert('reset_customer_mfa');
    exception when insufficient_privilege then
      perform public.console_assert('revoke_mfa_reset');
    end;
  end if;
  return jsonb_build_object(
    'viewer_id', auth.uid(),
    'rows', coalesce((
      select jsonb_agg(row_to_json(r) order by r.created_at desc)
      from (
        select q.id, left(q.user_id::text, 8) as customer_ref,
               'T-' || lpad(t.ticket_no::text, 5, '0') as ticket_ref, q.reason,
               -- An approval is void once a newer authenticator exists.
               case when q.status in ('approved', 'pending_approval') and (q.expires_at <= now() or exists (
                      select 1 from auth.mfa_factors f
                       where f.user_id = q.user_id and f.status = 'verified' and f.created_at > q.created_at))
                    then 'expired' else q.status end as status,
               q.verification_methods, q.escalation_reasons,
               q.requested_by,
               (select u.email from auth.users u where u.id = q.requested_by) as requested_by_email,
               (select u.email from auth.users u where u.id = q.approved_by) as approved_by_email,
               q.created_at, q.expires_at, q.used_at
        from public.mfa_reset_requests q
        join public.console_support_tickets t on t.id = q.ticket_id
        where case when p_customer_id is null then q.status = 'pending_approval' and q.expires_at > now()
                     and not exists (select 1 from auth.mfa_factors f
                                      where f.user_id = q.user_id and f.status = 'verified' and f.created_at > q.created_at)
                   else q.user_id = p_customer_id end
        order by q.created_at desc
        limit 50
      ) r
    ), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------------
-- Customer side, server only
-- ---------------------------------------------------------------------------
-- The one approval this account may complete now, if any.
create function public.mfa_reset_usable(p_user uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select q.id from public.mfa_reset_requests q
    join auth.users u on u.id = q.user_id
   where q.user_id = p_user and q.status = 'approved' and q.expires_at > now()
     -- Bound to the account and to the address that was checked.
     and u.email = q.customer_email and u.email_confirmed_at is not null
     -- Not against an authenticator set up after the approval.
     and not exists (select 1 from auth.mfa_factors f
                      where f.user_id = p_user and f.status = 'verified' and f.created_at > q.created_at)
     and not exists (select 1 from public.console_staff s where s.user_id = p_user);
$$;
revoke all on function public.mfa_reset_usable(uuid) from public, anon, authenticated;

create or replace function public.mfa_reset_available(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.mfa_reset_usable(p_user) is not null;
$$;

-- A new emailed code. The plain code is returned to the server only, to send.
create function public.issue_mfa_reset_code(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_req public.mfa_reset_requests%rowtype;
  v_code text;
begin
  select * into v_req from public.mfa_reset_requests
   where id = public.mfa_reset_usable(p_user) for update;
  if v_req.id is null then return jsonb_build_object('status', 'unavailable'); end if;
  if v_req.code_sends >= 3 then return jsonb_build_object('status', 'limit'); end if;
  if v_req.code_sent_at > now() - interval '60 seconds' then return jsonb_build_object('status', 'wait'); end if;
  -- 8 digits from 4 random bytes.
  v_code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 100000000)::text, 8, '0');
  update public.mfa_reset_requests
     set code_hash = encode(extensions.digest(v_req.id::text || v_code, 'sha256'), 'hex'),
         code_expires_at = now() + interval '10 minutes',
         code_sent_at = now(), code_sends = code_sends + 1
   where id = v_req.id;
  perform public.mfa_audit_customer(p_user, 'mfa_reset.code_issued');
  return jsonb_build_object('status', 'ok', 'code', v_code, 'email', v_req.customer_email);
end $$;

-- Single use. Returns a status and never raises for a wrong code, so the
-- failure is kept. The old one-argument claim is removed: an app that does not
-- ask for the emailed code cannot complete a reset.
drop function public.claim_mfa_reset(uuid);
create function public.claim_mfa_reset(p_user uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_req public.mfa_reset_requests%rowtype;
  v_hash text;
begin
  select * into v_req from public.mfa_reset_requests
   where id = public.mfa_reset_usable(p_user) for update;
  -- Re-check after the lock: a concurrent claim or withdrawal may have won.
  if v_req.id is null or v_req.status <> 'approved' then
    return jsonb_build_object('status', 'unavailable');
  end if;
  if v_req.code_hash is null or v_req.code_expires_at <= now() then
    return jsonb_build_object('status', 'code_expired');
  end if;
  v_hash := encode(extensions.digest(
    v_req.id::text || regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g'), 'sha256'), 'hex');
  if v_hash <> v_req.code_hash then
    update public.mfa_reset_requests
       set code_failures = code_failures + 1,
           status = case when code_failures + 1 >= 5 then 'cancelled' else status end
     where id = v_req.id;
    perform public.mfa_audit_customer(p_user, 'mfa_reset.code_refused', 'failed');
    return jsonb_build_object('status', case when v_req.code_failures + 1 >= 5 then 'cancelled' else 'invalid' end);
  end if;
  update public.mfa_reset_requests set status = 'used', used_at = now(), code_hash = null where id = v_req.id;
  perform public.mfa_audit_customer(p_user, 'mfa_reset.completed');
  return jsonb_build_object('status', 'ok', 'id', v_req.id);
end $$;

-- As 20270224000000, plus an audit row for each outcome.
create or replace function public.redeem_mfa_recovery_code(p_user uuid, p_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_hash text := encode(extensions.digest(
    lower(regexp_replace(coalesce(p_code, ''), '[^0-9a-fA-F]', '', 'g')), 'sha256'), 'hex');
  v_failed integer;
begin
  insert into public.mfa_recovery_attempts (user_id) values (p_user) on conflict (user_id) do nothing;
  -- The row lock serialises concurrent guesses.
  update public.mfa_recovery_attempts
     set failed = case when window_start < now() - interval '1 hour' then 0 else failed end,
         window_start = case when window_start < now() - interval '1 hour' then now() else window_start end
   where user_id = p_user
   returning failed into v_failed;
  if v_failed >= 5 then
    perform public.mfa_audit_customer(p_user, 'mfa_recovery.locked', 'denied');
    return 'locked';
  end if;

  delete from public.mfa_recovery_codes where user_id = p_user and code_hash = v_hash;
  if found then
    delete from public.mfa_recovery_attempts where user_id = p_user;
    perform public.mfa_audit_customer(p_user, 'mfa_recovery.code_used');
    return 'ok';
  end if;
  update public.mfa_recovery_attempts set failed = failed + 1 where user_id = p_user;
  perform public.mfa_audit_customer(p_user, 'mfa_recovery.code_refused', 'failed');
  return 'invalid';
end $$;

-- ---------------------------------------------------------------------------
-- Two-step set-up is required again after a recovery
-- ---------------------------------------------------------------------------
create table public.mfa_recovery_gates (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Sessions started before this are refused, including unexpired access
  -- tokens that signing out cannot take back.
  required_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table public.mfa_recovery_gates enable row level security;
revoke all on public.mfa_recovery_gates from anon, authenticated;
grant select, insert, update on public.mfa_recovery_gates to service_role;

create function public.require_mfa_reenrollment(p_user uuid)
returns void language sql security definer set search_path = public as $$
  insert into public.mfa_recovery_gates (user_id) values (p_user)
  on conflict (user_id) do update set required_at = now(), completed_at = null;
$$;

create function public.recovery_gate_ok()
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_gate public.mfa_recovery_gates%rowtype;
begin
  select * into v_gate from public.mfa_recovery_gates where user_id = auth.uid();
  if v_gate.user_id is null then return true; end if;
  if not exists (
    select 1 from auth.sessions s
     where s.id::text = auth.jwt() ->> 'session_id' and s.user_id = v_gate.user_id
       and s.created_at >= v_gate.required_at
  ) then
    return false;
  end if;
  return v_gate.completed_at is not null or coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
end $$;
revoke all on function public.recovery_gate_ok() from public, anon;
grant execute on function public.recovery_gate_ok() to authenticated, service_role;

-- The person's own call, once the new authenticator is verified.
create function public.complete_mfa_reenrollment()
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
     or not public.recovery_gate_ok() then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  update public.mfa_recovery_gates set completed_at = now()
   where user_id = auth.uid() and completed_at is null;
  if not found then return false; end if;
  perform public.mfa_audit_customer(auth.uid(), 'mfa.reenrolled');
  return true;
end $$;

-- Runs before every data API request. An error, never an empty result: the
-- phones' sync reads "no rows" as records that went away, and a 401 as "sign in
-- again" with queued changes kept (403 would drop them).
--
-- Any later change to this hook must keep the recovery_gate_ok() check.
create function public.require_second_factor_for_api()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  -- Signing out must still stop this phone's notifications.
  if current_setting('request.path', true) = '/rpc/unregister_push_device' then
    return;
  end if;
  if not public.recovery_gate_ok() then
    raise sqlstate 'PT401' using message = 'mfa_reenrollment_required';
  end if;
end $$;
revoke all on function public.require_second_factor_for_api() from public;
grant execute on function public.require_second_factor_for_api() to anon, authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_pre_request = 'public.require_second_factor_for_api';
  end if;
end $$;
notify pgrst, 'reload config';

-- Live updates bypass the data API and are filtered by row policies alone.
do $$
declare t text;
begin
  foreach t in array array[
    'transactions', 'accounts', 'transaction_splits', 'transfer_links', 'budgets',
    'budget_allocations', 'budget_category_mappings', 'financial_goals', 'goal_contributions'
  ] loop
    execute format(
      'create policy require_recovery_gate on public.%I as restrictive for select to authenticated using ((select public.recovery_gate_ok()))',
      t
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Execution rights
-- ---------------------------------------------------------------------------
revoke all on function public.console_mfa_reset_grant(uuid, uuid, text, text[], boolean) from public, anon;
revoke all on function public.console_mfa_reset_approve(uuid) from public, anon;
grant execute on function public.console_mfa_reset_grant(uuid, uuid, text, text[], boolean) to authenticated;
grant execute on function public.console_mfa_reset_approve(uuid) to authenticated;
revoke all on function public.complete_mfa_reenrollment() from public, anon;
grant execute on function public.complete_mfa_reenrollment() to authenticated;

revoke all on function public.claim_mfa_security_notices(integer) from public, anon, authenticated;
revoke all on function public.mark_mfa_security_notice_sent(uuid) from public, anon, authenticated;
revoke all on function public.mfa_audit_customer(uuid, text, text) from public, anon, authenticated;
revoke all on function public.issue_mfa_reset_code(uuid) from public, anon, authenticated;
revoke all on function public.claim_mfa_reset(uuid, text) from public, anon, authenticated;
revoke all on function public.require_mfa_reenrollment(uuid) from public, anon, authenticated;
grant execute on function public.claim_mfa_security_notices(integer) to service_role;
grant execute on function public.mark_mfa_security_notice_sent(uuid) to service_role;
grant execute on function public.issue_mfa_reset_code(uuid) to service_role;
grant execute on function public.claim_mfa_reset(uuid, text) to service_role;
grant execute on function public.require_mfa_reenrollment(uuid) to service_role;

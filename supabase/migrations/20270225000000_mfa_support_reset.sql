-- Support reset for someone who has lost both their authenticator and their
-- recovery codes. Two people are needed: one requests it against a support
-- ticket, a different one approves. The approval changes nothing by itself: the
-- customer signs in with their password within 72 hours and completes it, and
-- the web server then removes their authenticators.
--
-- Console staff accounts are refused: after a reset a password alone could
-- enrol a new authenticator and reach the console.

create table public.mfa_reset_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  ticket_id uuid not null references public.console_support_tickets (id),
  reason text not null check (char_length(reason) between 10 and 500),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled', 'used', 'expired')),
  requested_by uuid not null,
  decided_by uuid,
  decision_note text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  expires_at timestamptz,
  used_at timestamptz
);
create unique index mfa_reset_requests_one_open
  on public.mfa_reset_requests (user_id) where status in ('pending', 'approved');
alter table public.mfa_reset_requests enable row level security;
revoke all on public.mfa_reset_requests from anon, authenticated;
grant select, insert, update on public.mfa_reset_requests to service_role;

insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'request_mfa_reset'),
  ('platform_admin', 'request_mfa_reset'),
  ('support_agent', 'request_mfa_reset'),
  ('platform_owner', 'approve_mfa_reset'),
  ('security_admin', 'approve_mfa_reset');

create or replace function public.console_mfa_reset_request(
  p_customer_id uuid, p_ticket_id uuid, p_reason text
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_id uuid;
begin
  v_role := public.console_assert('request_mfa_reset');
  if p_customer_id = auth.uid() then
    raise exception 'cannot_target_self' using errcode = '42501';
  end if;
  if exists (select 1 from public.console_staff where user_id = p_customer_id) then
    raise exception 'staff_account' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.mfa_factors where user_id = p_customer_id and status = 'verified') then
    raise exception 'mfa_not_enrolled' using errcode = '22023';
  end if;
  if not exists (select 1 from public.console_support_tickets
                  where id = p_ticket_id and customer_id = p_customer_id) then
    raise exception 'ticket_required' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 10 then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  update public.mfa_reset_requests set status = 'expired'
   where user_id = p_customer_id and status = 'approved' and expires_at <= now();
  insert into public.mfa_reset_requests (user_id, ticket_id, reason, requested_by)
    values (p_customer_id, p_ticket_id, btrim(p_reason), auth.uid())
    returning id into v_id;
  perform public.console_audit_internal(v_role, 'mfa_reset.requested', 'customer', left(p_customer_id::text, 8));
  return v_id;
exception when unique_violation then
  raise exception 'already_pending' using errcode = '22023';
end $$;

create or replace function public.console_mfa_reset_decide(
  p_id uuid, p_decision text, p_note text default null
)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_req public.mfa_reset_requests%rowtype;
  v_status text;
begin
  v_role := public.console_assert('approve_mfa_reset');
  if p_decision not in ('approve', 'reject') then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;
  select * into v_req from public.mfa_reset_requests where id = p_id for update;
  if v_req.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_req.status <> 'pending' then raise exception 'not_pending' using errcode = '22023'; end if;
  if v_req.requested_by = auth.uid() then
    raise exception 'self_approval_forbidden' using errcode = '42501';
  end if;
  if v_req.user_id = auth.uid()
     or exists (select 1 from public.console_staff where user_id = v_req.user_id) then
    raise exception 'staff_account' using errcode = '42501';
  end if;

  v_status := case p_decision when 'approve' then 'approved' else 'rejected' end;
  update public.mfa_reset_requests
     set status = v_status, decided_by = auth.uid(), decided_at = now(),
         decision_note = nullif(btrim(p_note), ''),
         expires_at = case when v_status = 'approved' then now() + interval '72 hours' end
   where id = p_id;
  perform public.console_audit_internal(v_role, 'mfa_reset.' || v_status, 'customer', left(v_req.user_id::text, 8));
  return v_status;
end $$;

-- Withdraws a waiting or unused approval.
create or replace function public.console_mfa_reset_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_user uuid;
begin
  begin
    v_role := public.console_assert('request_mfa_reset');
  exception when insufficient_privilege then
    v_role := public.console_assert('approve_mfa_reset');
  end;
  update public.mfa_reset_requests set status = 'cancelled'
   where id = p_id and status in ('pending', 'approved') returning user_id into v_user;
  if v_user is null then raise exception 'not_pending' using errcode = '22023'; end if;
  perform public.console_audit_internal(v_role, 'mfa_reset.cancelled', 'customer', left(v_user::text, 8));
end $$;

create or replace function public.console_mfa_reset_list(p_customer_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public stable as $$
begin
  begin
    perform public.console_assert('request_mfa_reset');
  exception when insufficient_privilege then
    perform public.console_assert('approve_mfa_reset');
  end;
  return jsonb_build_object(
    'viewer_id', auth.uid(),
    'rows', coalesce((
      select jsonb_agg(row_to_json(r) order by r.created_at desc)
      from (
        select q.id, q.user_id as customer_id, left(q.user_id::text, 8) as customer_ref,
               'T-' || lpad(t.ticket_no::text, 5, '0') as ticket_ref, q.reason,
               case when q.status = 'approved' and q.expires_at <= now() then 'expired' else q.status end as status,
               q.requested_by,
               (select u.email from auth.users u where u.id = q.requested_by) as requested_by_email,
               (select u.email from auth.users u where u.id = q.decided_by) as decided_by_email,
               q.created_at, q.expires_at, q.used_at
        from public.mfa_reset_requests q
        join public.console_support_tickets t on t.id = q.ticket_id
        where case when p_customer_id is null then q.status = 'pending' else q.user_id = p_customer_id end
        order by q.created_at desc
        limit 50
      ) r
    ), '[]'::jsonb)
  );
end $$;

-- Customer side, server only.
create or replace function public.mfa_reset_available(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.mfa_reset_requests
     where user_id = p_user and status = 'approved' and expires_at > now()
  ) and not exists (select 1 from public.console_staff where user_id = p_user);
$$;

create or replace function public.claim_mfa_reset(p_user uuid)
returns uuid language sql security definer set search_path = public as $$
  update public.mfa_reset_requests set status = 'used', used_at = now()
   where user_id = p_user and status = 'approved' and expires_at > now()
     and not exists (select 1 from public.console_staff where user_id = p_user)
  returning id;
$$;

-- If removing the authenticators failed, the approval can be used again.
create or replace function public.release_mfa_reset(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.mfa_reset_requests set status = 'approved', used_at = null
   where id = p_id and status = 'used';
$$;

revoke all on function public.console_mfa_reset_request(uuid, uuid, text) from public, anon;
revoke all on function public.console_mfa_reset_decide(uuid, text, text) from public, anon;
revoke all on function public.console_mfa_reset_cancel(uuid) from public, anon;
revoke all on function public.console_mfa_reset_list(uuid) from public, anon;
grant execute on function public.console_mfa_reset_request(uuid, uuid, text) to authenticated;
grant execute on function public.console_mfa_reset_decide(uuid, text, text) to authenticated;
grant execute on function public.console_mfa_reset_cancel(uuid) to authenticated;
grant execute on function public.console_mfa_reset_list(uuid) to authenticated;
revoke all on function public.mfa_reset_available(uuid) from public, anon, authenticated;
revoke all on function public.claim_mfa_reset(uuid) from public, anon, authenticated;
revoke all on function public.release_mfa_reset(uuid) from public, anon, authenticated;
grant execute on function public.mfa_reset_available(uuid) to service_role;
grant execute on function public.claim_mfa_reset(uuid) to service_role;
grant execute on function public.release_mfa_reset(uuid) to service_role;

-- One staff member can grant a two-step reset on their own (owner decision,
-- 2026-12-13). Replaces the request-then-approve steps of 20270225000000. The
-- grant still changes nothing by itself: the customer signs in with their
-- password within 72 hours and completes it.

update public.mfa_reset_requests set status = 'cancelled'
 where status in ('pending', 'rejected');
update public.mfa_reset_requests set expires_at = created_at + interval '72 hours'
 where expires_at is null;

alter table public.mfa_reset_requests
  drop constraint mfa_reset_requests_status_check,
  add constraint mfa_reset_requests_status_check
    check (status in ('approved', 'cancelled', 'used', 'expired')),
  alter column status set default 'approved',
  alter column expires_at set default now() + interval '72 hours',
  alter column expires_at set not null,
  drop column decided_by,
  drop column decided_at,
  drop column decision_note;

drop index public.mfa_reset_requests_one_open;
create unique index mfa_reset_requests_one_open
  on public.mfa_reset_requests (user_id) where status = 'approved';

delete from public.console_role_permissions
 where permission in ('request_mfa_reset', 'approve_mfa_reset');
insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'reset_customer_mfa'),
  ('platform_admin', 'reset_customer_mfa'),
  ('support_agent', 'reset_customer_mfa');

drop function public.console_mfa_reset_request(uuid, uuid, text);
drop function public.console_mfa_reset_decide(uuid, text, text);
drop function public.console_mfa_reset_cancel(uuid);
drop function public.console_mfa_reset_list(uuid);

create function public.console_mfa_reset_grant(
  p_customer_id uuid, p_ticket_id uuid, p_reason text
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_id uuid;
begin
  v_role := public.console_assert('reset_customer_mfa');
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
  perform public.console_audit_internal(v_role, 'mfa_reset.granted', 'customer', left(p_customer_id::text, 8));
  return v_id;
exception when unique_violation then
  raise exception 'already_approved' using errcode = '22023';
end $$;

-- Withdraws an unused grant.
create function public.console_mfa_reset_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_user uuid;
begin
  v_role := public.console_assert('reset_customer_mfa');
  update public.mfa_reset_requests set status = 'cancelled'
   where id = p_id and status = 'approved' returning user_id into v_user;
  if v_user is null then raise exception 'not_open' using errcode = '22023'; end if;
  perform public.console_audit_internal(v_role, 'mfa_reset.cancelled', 'customer', left(v_user::text, 8));
end $$;

create function public.console_mfa_reset_list(p_customer_id uuid)
returns jsonb language plpgsql security definer set search_path = public stable as $$
begin
  perform public.console_assert('reset_customer_mfa');
  return jsonb_build_object(
    'viewer_id', auth.uid(),
    'rows', coalesce((
      select jsonb_agg(row_to_json(r) order by r.created_at desc)
      from (
        select q.id, 'T-' || lpad(t.ticket_no::text, 5, '0') as ticket_ref, q.reason,
               case when q.status = 'approved' and q.expires_at <= now() then 'expired' else q.status end as status,
               q.requested_by,
               (select u.email from auth.users u where u.id = q.requested_by) as requested_by_email,
               q.created_at, q.expires_at, q.used_at
        from public.mfa_reset_requests q
        join public.console_support_tickets t on t.id = q.ticket_id
        where q.user_id = p_customer_id
        order by q.created_at desc
        limit 50
      ) r
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.console_mfa_reset_grant(uuid, uuid, text) from public, anon;
revoke all on function public.console_mfa_reset_cancel(uuid) from public, anon;
revoke all on function public.console_mfa_reset_list(uuid) from public, anon;
grant execute on function public.console_mfa_reset_grant(uuid, uuid, text) to authenticated;
grant execute on function public.console_mfa_reset_cancel(uuid) to authenticated;
grant execute on function public.console_mfa_reset_list(uuid) to authenticated;

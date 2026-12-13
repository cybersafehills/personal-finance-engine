-- A Support reset is for the authenticator that was lost. Until now it was tied
-- only to the account, so after the owner recovered another way and set up a
-- new authenticator, the unused approval could still remove that new one for
-- anyone who knew the password. An approval older than any verified factor on
-- the account is now void.

create or replace function public.mfa_reset_available(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.mfa_reset_requests q
     where q.user_id = p_user and q.status = 'approved' and q.expires_at > now()
       and not exists (select 1 from auth.mfa_factors f
                        where f.user_id = p_user and f.status = 'verified' and f.created_at > q.created_at)
  ) and not exists (select 1 from public.console_staff where user_id = p_user);
$$;

create or replace function public.claim_mfa_reset(p_user uuid)
returns uuid language sql security definer set search_path = public as $$
  update public.mfa_reset_requests q set status = 'used', used_at = now()
   where q.user_id = p_user and q.status = 'approved' and q.expires_at > now()
     and not exists (select 1 from auth.mfa_factors f
                      where f.user_id = p_user and f.status = 'verified' and f.created_at > q.created_at)
     and not exists (select 1 from public.console_staff where user_id = p_user)
  returning q.id;
$$;

-- Same as 20270226000000, except that an outdated approval no longer blocks a
-- new one.
create or replace function public.console_mfa_reset_grant(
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

  update public.mfa_reset_requests q set status = 'expired'
   where q.user_id = p_customer_id and q.status = 'approved'
     and (q.expires_at <= now()
          or exists (select 1 from auth.mfa_factors f
                      where f.user_id = p_customer_id and f.status = 'verified' and f.created_at > q.created_at));
  insert into public.mfa_reset_requests (user_id, ticket_id, reason, requested_by)
    values (p_customer_id, p_ticket_id, btrim(p_reason), auth.uid())
    returning id into v_id;
  perform public.console_audit_internal(v_role, 'mfa_reset.granted', 'customer', left(p_customer_id::text, 8));
  return v_id;
exception when unique_violation then
  raise exception 'already_approved' using errcode = '22023';
end $$;

-- An outdated approval reads as expired, so the console offers a new one.
create or replace function public.console_mfa_reset_list(p_customer_id uuid)
returns jsonb language plpgsql security definer set search_path = public stable as $$
begin
  perform public.console_assert('reset_customer_mfa');
  return jsonb_build_object(
    'viewer_id', auth.uid(),
    'rows', coalesce((
      select jsonb_agg(row_to_json(r) order by r.created_at desc)
      from (
        select q.id, 'T-' || lpad(t.ticket_no::text, 5, '0') as ticket_ref, q.reason,
               case when q.status = 'approved' and (q.expires_at <= now() or exists (
                      select 1 from auth.mfa_factors f
                       where f.user_id = q.user_id and f.status = 'verified' and f.created_at > q.created_at))
                    then 'expired' else q.status end as status,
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

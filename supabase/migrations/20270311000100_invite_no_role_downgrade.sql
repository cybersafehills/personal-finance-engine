-- accept_workspace_invite() upserted the membership with the invite's role,
-- so redeeming ANY pending invite link:
--   * demoted an existing member to the invite's role - e.g. the sole Owner
--     of a Space who opened a "member" invite link (their own test link, or
--     a stray one) became a plain member and the Space was left with no
--     Owner; an admin redeeming a viewer link lost their admin rights; and
--   * flipped a SUSPENDED membership straight back to active, which would
--     let a suspended person walk back in with any outstanding link.
-- An invite can only ever ADD access. For someone who is already an active
-- member, the higher of the two roles is kept; a suspended membership is
-- refused (an Owner/Admin must lift the suspension, not a link).
-- Everything else (audit event, activity row, notification, return value,
-- and the removed/invited -> active rejoin path) is unchanged from
-- 20261001000000_phase_v_notifications.sql.

create or replace function public.accept_workspace_invite(p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.workspace_invites%rowtype;
  v_existing public.workspace_memberships%rowtype;
  v_role text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;

  select * into v_invite
  from public.workspace_invites
  where token_hash = p_token_hash
    and status = 'pending'
    and expires_at > now()
  for update;

  if not found then
    raise exception 'Invite is invalid or has expired.';
  end if;

  select * into v_existing
  from public.workspace_memberships
  where workspace_id = v_invite.workspace_id and user_id = auth.uid();

  if found and v_existing.status = 'suspended' then
    raise exception 'Invite is invalid or has expired.';
  end if;

  v_role := v_invite.role;
  if found and v_existing.status = 'active'
     and (case v_existing.role when 'owner' then 4 when 'admin' then 3 when 'member' then 2 else 1 end)
       >= (case v_invite.role when 'owner' then 4 when 'admin' then 3 when 'member' then 2 else 1 end)
  then
    v_role := v_existing.role;
  end if;

  -- Already a member with at least this role: nothing to write. Writing anyway would look
  -- like a role change to guard_membership_change_assurance() (20270222000000), which
  -- recognises an acceptance by joined_at moving. Raising an active member's role is a
  -- role change, so it does need the second factor.
  if v_existing.status is distinct from 'active' or v_role is distinct from v_existing.role then
    insert into public.workspace_memberships
      (workspace_id, user_id, role, status, invited_by, joined_at)
    values
      (v_invite.workspace_id, auth.uid(), v_role, 'active', v_invite.invited_by, now())
    on conflict (workspace_id, user_id) do update
      set role = excluded.role,
          status = 'active',
          invited_by = case when v_existing.status = 'active'
                            then workspace_memberships.invited_by
                            else excluded.invited_by end,
          joined_at = case when v_existing.status = 'active'
                           then workspace_memberships.joined_at
                           else now() end,
          removed_at = null;
  end if;

  update public.workspace_invites
  set status = 'accepted', accepted_at = now(), accepted_by = auth.uid()
  where id = v_invite.id;

  perform public.record_space_audit_event(
    v_invite.workspace_id, 'member.joined_via_invite', 'workspace_membership', null,
    null, jsonb_build_object('role', v_role, 'invited_by', v_invite.invited_by));
  perform public.record_space_activity(
    v_invite.workspace_id, 'member.joined', 'A new member joined', 'workspace', v_invite.workspace_id);

  perform public.enqueue_notification(
    v_invite.workspace_id, null, auth.uid(),
    'member.joined', 'A new member joined this Space',
    null, 'workspace', v_invite.workspace_id,
    jsonb_build_object('role', v_role));

  return v_invite.workspace_id;
end;
$$;

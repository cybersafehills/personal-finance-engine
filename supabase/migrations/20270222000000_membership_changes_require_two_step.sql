-- Membership and invitation changes require the second factor, in the database.
--
-- The web app already asks for it (requireMfaForSensitiveAction) before
-- inviting, revoking, changing a role or removing a member, but the database
-- did not: the same writes were accepted straight from the data API with a
-- password-only (aal1) token. require_sensitive_assurance() keeps its
-- progressive meaning - accounts without a verified factor are unaffected.
--
-- Triggers rather than re-issued functions, so every path is covered whatever
-- the latest body of set_member_role / remove_member is. The service role
-- (auth.uid() is null: cron, account deletion) is not affected.

create or replace function public.guard_membership_change_assurance()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;

  if tg_table_name = 'workspace_invites' then
    -- Accepting an invitation marks it accepted; that stays open.
    if tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
      return new;
    end if;
  elsif tg_op = 'UPDATE' then
    -- Accepting an invitation rewrites one's own row, whether re-joining or
    -- already a member. Only that path moves joined_at; role changes and
    -- removals do not, and clients cannot write this table directly.
    if old.user_id = auth.uid() and new.joined_at is distinct from old.joined_at then
      return new;
    end if;
  end if;

  perform public.require_sensitive_assurance();
  return coalesce(new, old);
end;
$$;

revoke all on function public.guard_membership_change_assurance() from public, anon, authenticated;

drop trigger if exists workspace_invites_require_assurance on public.workspace_invites;
create trigger workspace_invites_require_assurance
  before insert or update on public.workspace_invites
  for each row execute function public.guard_membership_change_assurance();

drop trigger if exists workspace_memberships_require_assurance on public.workspace_memberships;
create trigger workspace_memberships_require_assurance
  before update or delete on public.workspace_memberships
  for each row execute function public.guard_membership_change_assurance();

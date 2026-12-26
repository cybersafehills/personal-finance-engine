-- A Space's type can never change, and signed-in users cannot edit workspaces directly.
--
-- 20260910000000 says there is "no conversion path between any two" kinds. This makes the
-- database keep to that.
--
--  1. authenticated loses UPDATE on the table. No app writes it: the website, the phone
--     app and the console only read it, and the currency and timezone chosen during setup
--     go through save_onboarding_preferences (security definer). A future setting should
--     go through a function too, or grant only its own column. The owner policy stays, so
--     such a grant is still limited to owners.
--  2. A trigger refuses a change of kind for every role, including service_role and
--     security definer functions, which grants do not stop.
--
-- ROLLBACK: grant update on public.workspaces to authenticated; drop the trigger and function.

revoke update on public.workspaces from authenticated;

create function public.guard_workspace_kind() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.kind is distinct from old.kind then
    raise exception 'workspace_kind_is_fixed' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_workspace_kind() from public, anon, authenticated;

create trigger guard_workspace_kind before update on public.workspaces
  for each row execute function public.guard_workspace_kind();

-- Which financial sources' BALANCES may p_user_id see in a Space?
--
-- The scheduled report runs with the service role, which bypasses the rule on
-- transaction_balances (20270204000000). This is the auth.uid()-free twin of
-- can_view_source_balance_in_space() for it: an active member sees the balance
-- of sources they own, or that are shared into the Space as share_account.
-- visible_source_ids_for_user() is not enough: it includes share_transactions.
--
-- Rollback: drop the function.
create function public.balance_visible_source_ids_for_user(
  p_workspace_id uuid,
  p_user_id uuid
)
returns setof uuid
language sql
security definer
set search_path = public
stable
as $$
  select fs.id
  from public.financial_sources fs
  where exists (
      select 1 from public.workspace_memberships m
      where m.workspace_id = p_workspace_id
        and m.user_id = p_user_id
        and m.status = 'active'
    )
    and (
      fs.owner_user_id = p_user_id
      or exists (
        select 1 from public.source_space_links l
        where l.financial_source_id = fs.id
          and l.workspace_id = p_workspace_id
          and l.status = 'active'
          and l.visibility_mode = 'share_account'
      )
    );
$$;

comment on function public.balance_visible_source_ids_for_user is
  'Service-role only: the financial_sources whose BALANCE p_user_id may see in p_workspace_id (active member; owner, or an active share_account link). For the scheduled-report generator.';

revoke all on function public.balance_visible_source_ids_for_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.balance_visible_source_ids_for_user(uuid, uuid) to service_role;

-- The report reads household balances through this view. Granted explicitly
-- rather than left to the project's default privileges.
grant select on public.financial_activity_v to service_role;

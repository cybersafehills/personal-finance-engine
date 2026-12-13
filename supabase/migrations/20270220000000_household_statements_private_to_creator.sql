-- Household statements are private to the person who made them.
--
-- A statement, pack, schedule or uploaded provider document is a frozen copy
-- of ONE person's view of the ledger. Their read rules asked only "are you a
-- member of this Space?", which in a household is wider than the rule on the
-- underlying transactions (can_view_source_in_space). In a household they are
-- now limited to their creator, while that person is still an active member
-- and can still see every account the statement covers. Personal and
-- organization Spaces are unchanged.
--
-- Rollback: restore the *_select_member / *_delete_member / *_insert_member /
-- *_update_member policies of 20261210000000, 20261212000000, 20261213000000
-- and 20261218000000, then drop the two functions.

create function public.can_read_statement_record(
  p_workspace_id uuid,
  p_created_by uuid,
  p_account_ids uuid[]
)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select
    public.is_workspace_member(p_workspace_id)
    and (
      coalesce((select kind from public.workspaces where id = p_workspace_id), '') <> 'household'
      or (
        p_created_by = auth.uid()
        and not exists (
          select 1 from unnest(p_account_ids) as a(id)
          where not public.can_view_source_in_space(a.id, p_workspace_id)
        )
      )
    );
$$;

comment on function public.can_read_statement_record is
  'Authorization primitive for saved financial documents. Personal/organization: any active member. Household: only the creator, and only while they can still see every account in p_account_ids. SECURITY DEFINER + STABLE.';

revoke all on function public.can_read_statement_record(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.can_read_statement_record(uuid, uuid, uuid[]) to authenticated, service_role;

-- A pack is a ZIP of its statements, so it is readable only while each of
-- them is. SECURITY DEFINER so that rows hidden from the caller count against
-- them instead of silently dropping out of the check.
create function public.can_read_statement_pack_items(p_statement_ids uuid[])
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select not exists (
    select 1 from public.statements s
    where s.id = any (p_statement_ids)
      and not public.can_read_statement_record(s.workspace_id, s.created_by, s.account_ids)
  );
$$;

revoke all on function public.can_read_statement_pack_items(uuid[]) from public, anon;
grant execute on function public.can_read_statement_pack_items(uuid[]) to authenticated, service_role;

-- statements and their lines --------------------------------------------------
drop policy statements_select_member on public.statements;
create policy statements_select_member on public.statements
  for select to authenticated
  using (public.can_read_statement_record(workspace_id, created_by, account_ids));

drop policy statements_delete_member on public.statements;
create policy statements_delete_member on public.statements
  for delete to authenticated
  using (
    public.is_workspace_member(workspace_id, 'member')
    and public.can_read_statement_record(workspace_id, created_by, account_ids)
  );

-- The subquery runs under the caller's rule on statements.
drop policy statement_transactions_select_member on public.statement_transactions;
create policy statement_transactions_select_member on public.statement_transactions
  for select to authenticated
  using (
    exists (
      select 1 from public.statements s
      where s.id = statement_transactions.statement_id
    )
  );

-- packs -----------------------------------------------------------------------
drop policy statement_packs_select_member on public.statement_packs;
create policy statement_packs_select_member on public.statement_packs
  for select to authenticated
  using (
    public.can_read_statement_record(workspace_id, created_by, '{}')
    and public.can_read_statement_pack_items(statement_ids)
  );

drop policy statement_packs_delete_member on public.statement_packs;
create policy statement_packs_delete_member on public.statement_packs
  for delete to authenticated
  using (
    public.is_workspace_member(workspace_id, 'member')
    and public.can_read_statement_record(workspace_id, created_by, '{}')
  );

-- schedules -------------------------------------------------------------------
-- Seeing and deleting do not depend on the accounts, so a creator can always
-- remove a schedule whose accounts they have since lost. Writing does.
drop policy statement_schedules_select_member on public.statement_schedules;
create policy statement_schedules_select_member on public.statement_schedules
  for select to authenticated
  using (public.can_read_statement_record(workspace_id, created_by, '{}'));

drop policy statement_schedules_insert_member on public.statement_schedules;
create policy statement_schedules_insert_member on public.statement_schedules
  for insert to authenticated
  with check (
    public.is_workspace_member(workspace_id, 'member')
    and created_by = auth.uid()
    and public.can_read_statement_record(workspace_id, created_by, account_ids)
  );

drop policy statement_schedules_update_member on public.statement_schedules;
create policy statement_schedules_update_member on public.statement_schedules
  for update to authenticated
  using (
    public.is_workspace_member(workspace_id, 'member')
    and public.can_read_statement_record(workspace_id, created_by, '{}')
  )
  with check (
    public.is_workspace_member(workspace_id, 'member')
    and public.can_read_statement_record(workspace_id, created_by, account_ids)
  );

drop policy statement_schedules_delete_member on public.statement_schedules;
create policy statement_schedules_delete_member on public.statement_schedules
  for delete to authenticated
  using (
    public.is_workspace_member(workspace_id, 'member')
    and public.can_read_statement_record(workspace_id, created_by, '{}')
  );

-- uploaded provider documents -------------------------------------------------
drop policy provider_statements_select_member on public.provider_statements;
create policy provider_statements_select_member on public.provider_statements
  for select to authenticated
  using (public.can_read_statement_record(workspace_id, uploaded_by, '{}'));

-- A statement, pack or schedule holds, or produces, what one person may see. In
-- a household that differs between members, so these rows, and uploaded
-- provider documents, belong to the person who made them. Personal and
-- organisation Spaces are unchanged. Restrictive policies: they narrow the
-- existing member policies and fail closed if the Space cannot be read.
-- statement_transactions follows statements through its existing policy.

create policy statements_household_creator_only on public.statements
  as restrictive for all to authenticated
  using (
    created_by = auth.uid()
    or exists (select 1 from public.workspaces w
               where w.id = statements.workspace_id and w.kind <> 'household')
  );

create policy statement_packs_household_creator_only on public.statement_packs
  as restrictive for all to authenticated
  using (
    created_by = auth.uid()
    or exists (select 1 from public.workspaces w
               where w.id = statement_packs.workspace_id and w.kind <> 'household')
  );

create policy statement_schedules_household_creator_only on public.statement_schedules
  as restrictive for all to authenticated
  using (
    created_by = auth.uid()
    or exists (select 1 from public.workspaces w
               where w.id = statement_schedules.workspace_id and w.kind <> 'household')
  );

create policy provider_statements_household_uploader_only on public.provider_statements
  as restrictive for all to authenticated
  using (
    uploaded_by = auth.uid()
    or exists (select 1 from public.workspaces w
               where w.id = provider_statements.workspace_id and w.kind <> 'household')
  );

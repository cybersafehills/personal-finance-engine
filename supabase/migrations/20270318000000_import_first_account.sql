-- Let a statement be imported into the account every new person starts with.
--
-- Setup (app and web) inserts only an accounts row. Import works on financial_sources, and until now
-- only pairing a phone gave that first account one, so a new person saw "No franc account yet".
--
-- This gives the caller's own franc accounts their source when they open the import page, with the
-- same helper pairing uses. It covers people who already signed up, and running it again does nothing.
--
-- Personal Spaces only: there the caller is the one owner. In an organisation, whoever opened the page
-- first would become the source's owner and lock the other owners out of importing.
--
-- ROLLBACK: drop function public.prepare_personal_import_accounts(). Sources already made stay valid.
create function public.prepare_personal_import_accounts()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  perform public.require_sensitive_assurance();
  for r in
    select a.id, a.workspace_id
    from public.accounts a
    join public.workspaces w on w.id = a.workspace_id and w.kind = 'personal'
    where a.financial_source_id is null and a.currency = 'RWF'
      and a.is_active and a.archived_at is null
      and public.is_workspace_member(a.workspace_id, 'owner')
    order by a.id
  loop
    perform public._ensure_account_financial_source(auth.uid(), r.workspace_id, r.id);
  end loop;
end; $$;
revoke all on function public.prepare_personal_import_accounts() from public, anon;
grant execute on function public.prepare_personal_import_accounts() to authenticated;

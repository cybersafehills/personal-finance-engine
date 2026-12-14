-- Account erasure must remove uploaded files too. execute_account_deletion
-- deletes rows only; the bytes in Storage (profile photo, bill documents,
-- statements, reports, imports, exports, workbooks) were left behind.
--
-- erase_account() lists the files and erases the account in ONE
-- transaction, so a refused erasure queues nothing and a committed one
-- cannot lose the list. Storage objects can only be removed through the
-- Storage API, so the account-deletion cron drains the queue afterwards
-- and retries whatever failed.

create table public.storage_purge_queue (
  bucket_id text not null,
  object_path text not null,
  queued_at timestamptz not null default now(),
  primary key (bucket_id, object_path)
);

comment on table public.storage_purge_queue is
  'Files of erased accounts still to be removed through the Storage API. Service-role only.';

alter table public.storage_purge_queue enable row level security;
revoke all on public.storage_purge_queue from anon, authenticated;
grant select, delete on public.storage_purge_queue to service_role;

create function public.erase_account(p_user_id uuid)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_solo_ws uuid[];
begin
  if p_user_id is null then
    raise exception 'p_user_id required' using errcode = '22004';
  end if;

  -- The same "only active member" rule execute_account_deletion applies.
  select coalesce(array_agg(w.id), '{}')
    into v_solo_ws
  from public.workspaces w
  where not exists (
    select 1 from public.workspace_memberships m
    where m.workspace_id = w.id and m.status = 'active' and m.user_id <> p_user_id
  )
  and exists (
    select 1 from public.workspace_memberships m
    where m.workspace_id = w.id and m.user_id = p_user_id
  );

  insert into public.storage_purge_queue (bucket_id, object_path)
  -- Objects filed under the Space id (<ws>/... or ws/<ws>/...).
  select o.bucket_id, o.name
    from storage.objects o
   where o.bucket_id not in ('profile-avatars', 'partner-creatives', 'directory-evidence')
     and (
       (storage.foldername(o.name))[1] = any (v_solo_ws::text[])
       or ((storage.foldername(o.name))[1] = 'ws'
           and (storage.foldername(o.name))[2] = any (v_solo_ws::text[]))
     )
  union
  select o.bucket_id, o.name
    from storage.objects o
   where o.bucket_id = 'profile-avatars'
     and (storage.foldername(o.name))[1] = p_user_id::text
  -- Files whose path does not name the Space: found through their rows.
  union
  select 'report-artifacts', a.storage_path
    from public.report_artifacts a
    join public.report_runs r on r.id = a.report_run_id
   where r.workspace_id = any (v_solo_ws) or r.user_id = p_user_id
  union
  select 'statement-artifacts', a.storage_path
    from public.statement_artifacts a
    join public.statements s on s.id = a.statement_id
   where s.workspace_id = any (v_solo_ws)
  union
  select 'statement-artifacts', p.storage_path
    from public.statement_packs p
   where p.workspace_id = any (v_solo_ws) and p.storage_path is not null
  union
  select a.bucket, a.storage_path
    from public.bill_document_artifacts a
   where a.workspace_id = any (v_solo_ws)
  union
  select 'bill-documents', d.storage_key
    from public.bill_documents d
   where d.workspace_id = any (v_solo_ws)
  on conflict do nothing;

  -- Re-checks the guards and raises if the account may not be erased,
  -- which also rolls the queue rows back.
  perform public.execute_account_deletion(p_user_id);
end;
$$;

comment on function public.erase_account is
  'Queues the account''s stored files for removal, then runs execute_account_deletion, atomically. Service-role only.';

revoke all on function public.erase_account(uuid) from public;
revoke all on function public.erase_account(uuid) from anon, authenticated;
grant execute on function public.erase_account(uuid) to service_role;

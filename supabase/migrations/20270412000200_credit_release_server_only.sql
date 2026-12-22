-- Only the server can give a credit hold back (audit finding 045).
--
-- A paid service holds credits, runs, then charges. credit_release (20270325000000) could be called by
-- any signed-in member, so a person could give their own hold back while the service was still running.
-- The charge that followed was then refused as "not open" and the result had already been delivered free.
--
-- Now a signed-in person can hold and be charged, but only the server, which knows whether the service
-- was delivered, can give a hold back. The website calls credit_release_for with the person it verified.
--
-- Older website versions still call credit_release. They are refused, write one log line, and
-- credit_release_stale gives the hold back after an hour, so nobody loses credits.

create function public.credit_release_for(p_user uuid, p_reservation uuid, p_reason text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.pricing_credit_operations;
begin
  -- Same scope as credit_finish_internal, and only the person who opened the hold.
  select * into o from public.pricing_credit_operations where id = p_reservation and spender = p_user
    and (starts_with(operation_key, 'ai_assessment:') or starts_with(operation_key, 'specialized_report:'));
  if not found then raise exception 'reservation_not_found' using errcode = '22023'; end if;
  perform 1 from public.workspace_plans where workspace_id = o.workspace_id for update;
  select * into o from public.pricing_credit_operations where id = p_reservation;
  if o.status = 'released' then return 'released'; end if;
  if o.status <> 'reserved' then raise exception 'reservation_not_open' using errcode = '22023'; end if;
  perform public.pricing_finish_credit(o.workspace_id, o.kind, o.operation_key, false);
  return 'released';
end $$;
comment on function public.credit_release_for(uuid, uuid, text) is
  'Gives back a credit hold for a service that was not delivered. Service role only: p_user must be the person the server has verified.';

revoke all on function public.credit_release_for(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.credit_release_for(uuid, uuid, text) to service_role;
revoke execute on function public.credit_release(uuid, text) from authenticated;

-- ---------------------------------------------------------------------------------------------
-- Account erasure also removes the person's email address (audit finding 016). Found by the
-- deletion rehearsal: sign-in attempts, Space invites and the launch list hold an email and no
-- account id, so they stayed after the account was erased. Same function as 20270304000000, plus
-- the three deletes at the end. It is in this file because no other migration number was free.
-- ---------------------------------------------------------------------------------------------
create or replace function public.erase_account(p_user_id uuid)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_solo_ws uuid[];
  v_email text;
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

  select lower(email) into v_email from auth.users where id = p_user_id;
  -- Re-checks the guards and raises if the account may not be erased,
  -- which also rolls the queue rows back.
  perform public.execute_account_deletion(p_user_id);

  -- Rows that name the person only by email, so no link to the account removes them.
  delete from public.auth_login_attempts where lower(email) = v_email;
  delete from public.workspace_invites where lower(email) = v_email;
  delete from public.waitlist_signups where lower(email) = v_email;
end;
$$;

-- Two-step verification enforced by the DATABASE (security review finding N7).
--
-- Before this migration the second factor was enforced only by the web proxy
-- and the mobile API layer. A password-only session (JWT aal = 'aal1') that
-- belongs to a user with a VERIFIED authenticator could still call PostgREST
-- or Storage directly with the public anon key and read or write that user's
-- data under ordinary RLS. Now the database refuses it: every RLS-protected
-- table in public, and storage.objects, carries a RESTRICTIVE policy that
-- ANDs "this session has met the account's second factor" onto whatever the
-- ordinary (permissive) policies say. Restrictive policies can only narrow
-- access, so no existing rule is weakened.
--
-- TWO LAYERS, ONE RULE. Row policies alone are not enough: they answer a refused
-- read with "no rows" (the phone's offline sync replaces its saved account list
-- with whatever it is given, so an empty answer would erase it), and they do not
-- apply inside SECURITY DEFINER functions. So the data API also runs
-- public.require_second_factor_for_api() before every request and answers
-- 401 mfa_required. The row policies still matter: they cover Storage and
-- Realtime, which the API hook never sees, and stand behind the hook.
-- Both layers, and the kill switch, use public.session_assurance_ok().
-- This replaces the separate migration proposed in PR #428.
--
-- THE RULE (public.session_assurance_ok()):
--   true  when the kill switch is off (see below), OR
--   true  when the caller has no VERIFIED row in auth.mfa_factors
--         (unverified = mid-enrolment, so nobody is locked out while enrolling), OR
--   true  when the JWT claim aal is 'aal2'.
--   Otherwise false: a verified factor exists and this session has not used it.
-- service_role bypasses RLS (and the policies are TO authenticated only), so
-- server-side jobs and the web's privileged client are unaffected. anon is not
-- affected either: anon has no table privileges to protect.
--
-- KILL SWITCH (no migration needed). One row, default ENFORCING, writable only
-- by service_role / the database owner. Run in the Supabase SQL editor:
--   -- ROLLBACK (stop enforcing, instantly, for every session):
--   update public.security_enforcement_controls
--      set enabled = false, changed_at = now(), note = 'rolled back: <why>'
--    where control = 'database_mfa_enforcement';
--   -- RE-ENABLE:
--   update public.security_enforcement_controls
--      set enabled = true, changed_at = now(), note = null
--    where control = 'database_mfa_enforcement';
-- A missing row is read as ENFORCING (fail closed), so deleting the row does not
-- switch it off. Switching it off restores exactly the pre-migration behaviour
-- (proxy and API-layer checks still apply); step-up for sensitive actions
-- (require_sensitive_assurance) is independent of this switch and stays on.
-- Full removal (not normally needed): see docs/mfa-database-enforcement.md.
--
-- EXCEPTIONS (tables that deliberately do NOT get the policy). The full list and
-- the reasoning are kept in docs/mfa-database-enforcement.md and mirrored in the
-- guard test supabase/migrations/tests/mfa_database_enforcement.sh; a table that
-- is neither covered nor in that allowlist FAILS CI.
--   security_enforcement_controls  the kill switch itself: no client access at all.
--   regulatory_authorities         pure public reference data, policy is `true`.
--   service_operators              pure public reference data, policy is `true`.
--   provider_tariffs               published, verified tariff catalogue; no user data,
--                                  no admin-only branch in its read policy.
--   provider_tariff_tiers          child rows of the above; same reasoning.
-- Everything else is covered, including the rest of the USSD / pay directory
-- (those policies have admin branches that a password-only session must not use).
-- Nothing the second-factor screens need is an exception: the web /auth/mfa page and
-- the mobile mfa screen use only the Auth API, and recovery / Support-reset go through
-- service_role RPCs. Sign-up and email verification happen before any factor exists.
-- Pre-auth anon traffic never touches these tables (anon has no table privileges).
--
-- KNOWN LIMIT. SECURITY DEFINER functions bypass row policies. Through the data API
-- they are stopped by the hook in section 7; sensitive ones also check for themselves
-- with require_sensitive_assurance(), which does not depend on the hook.

-- 1. The kill switch. Same convention as plan_enforcement_controls: RLS on, no
--    client policy, default privileges revoked.
create table public.security_enforcement_controls (
  control text primary key check (control in ('database_mfa_enforcement')),
  enabled boolean not null default true,
  changed_at timestamptz not null default now(),
  note text
);
insert into public.security_enforcement_controls (control, enabled)
values ('database_mfa_enforcement', true);
alter table public.security_enforcement_controls enable row level security;
revoke all on public.security_enforcement_controls from public, anon, authenticated;
grant select, update on public.security_enforcement_controls to service_role;
comment on table public.security_enforcement_controls is
  'Operator switches for security controls. database_mfa_enforcement = true (default) makes the database refuse password-only sessions of users who have a verified second factor. Service-role only.';

-- 2. The shared predicate: a verified factor exists and this session has not used it.
--    Also reused by require_sensitive_assurance() below so the two cannot drift.
create or replace function public.mfa_second_factor_owed()
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' then false
    else exists (
      select 1 from auth.mfa_factors f
      where f.user_id = auth.uid() and f.status = 'verified'
    )
  end
$$;
revoke all on function public.mfa_second_factor_owed() from public, anon, authenticated;
grant execute on function public.mfa_second_factor_owed() to service_role;

-- 3. The policy helper.
create or replace function public.session_assurance_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select not (
    coalesce(
      (select c.enabled from public.security_enforcement_controls c
        where c.control = 'database_mfa_enforcement'),
      true)
    and public.mfa_second_factor_owed()
  )
$$;
revoke all on function public.session_assurance_ok() from public, anon;
grant execute on function public.session_assurance_ok() to authenticated, service_role;
comment on function public.session_assurance_ok() is
  'True unless the caller has a verified second factor and an aal1 session (or the kill switch is off). Used by the RESTRICTIVE policy mfa_assurance_required; always call as (select public.session_assurance_ok()) so it runs once per statement.';

-- Same behaviour as before (20270107): refuse sensitive actions to an aal1 session
-- that owes a second factor. Now expressed through the shared predicate. Deliberately
-- NOT subject to the kill switch.
create or replace function public.require_sensitive_assurance()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if public.mfa_second_factor_owed() then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
end; $$;
revoke all on function public.require_sensitive_assurance() from public, anon;
grant execute on function public.require_sensitive_assurance() to authenticated;

-- 4. One call per table, so a future migration that adds a table can write
--    `select public.enforce_session_assurance_on('public.new_table');`
--    (the CI guard test names exactly this when a table is missing the policy).
create or replace function public.enforce_session_assurance_on(p_table regclass)
returns void language plpgsql set search_path = '' as $$
begin
  execute format('drop policy if exists mfa_assurance_required on %s', p_table);
  execute format(
    'create policy mfa_assurance_required on %s as restrictive for all to authenticated '
    || 'using ((select public.session_assurance_ok())) '
    || 'with check ((select public.session_assurance_ok()))',
    p_table);
end; $$;
revoke all on function public.enforce_session_assurance_on(regclass) from public, anon, authenticated;

-- 5. Apply to every RLS-enabled table in public except the documented allowlist.
do $$
declare
  v_allowlist constant text[] := array[
    'security_enforcement_controls',
    'regulatory_authorities',
    'service_operators',
    'provider_tariffs',
    'provider_tariff_tiers'
  ];
  r record;
begin
  for r in
    select c.oid::regclass as tbl
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and c.relrowsecurity
      and c.relname <> all (v_allowlist)
    order by c.relname
  loop
    perform public.enforce_session_assurance_on(r.tbl);
  end loop;
end $$;

-- 6. Storage: every bucket (profile avatars, receipts, statements, bills, integration
--    imports/exports, report and partner artifacts, ...). Private buckets are mostly
--    reached with service-role signed URLs, but any bucket that has, or later gets,
--    a user-facing policy is covered. The public partner-creatives bucket is served
--    to everyone through its public URL, which does not go through this policy.
drop policy if exists mfa_assurance_required on storage.objects;
create policy mfa_assurance_required on storage.objects
  as restrictive for all to authenticated
  using ((select public.session_assurance_ok()))
  with check ((select public.session_assurance_ok()));

-- 7. The data API check. PostgREST runs this before every request, as the caller's
--    role, so every API role needs EXECUTE. PT401 makes the API answer 401, which the
--    phone's sync treats as "sign in again" and keeps queued changes.
--    Exceptions are exact paths, and each function is SECURITY DEFINER (the row
--    policies would otherwise empty it) and gives away nothing before the code:
--      unregister_push_device   sign-out must still stop this phone's notifications;
--      console_my_access        the staff console asks who it is talking to before it
--                               asks for the code (answers only "staff, code needed");
--      invite_preview, resolve_payment_request(_with_details)   open to anyone anyway.
--    This extends the hook from 20270228000000_mfa_recovery_hardening. Its recovery check
--    stays first and keeps its own, narrower exception: after an account recovery only
--    unregister_push_device is answered until two-step verification is set up again. The
--    kill switch above turns off the second-factor check only, never the recovery check.
create or replace function public.require_second_factor_for_api()
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_path text := current_setting('request.path', true);
begin
  if v_path = '/rpc/unregister_push_device' then
    return;
  end if;
  if not public.recovery_gate_ok() then
    raise sqlstate 'PT401' using message = 'mfa_reenrollment_required';
  end if;
  if v_path in (
    '/rpc/console_my_access',
    '/rpc/invite_preview',
    '/rpc/resolve_payment_request',
    '/rpc/resolve_payment_request_with_details'
  ) then
    return;
  end if;
  if not public.session_assurance_ok() then
    raise sqlstate 'PT401' using message = 'mfa_required';
  end if;
end $$;
revoke all on function public.require_second_factor_for_api() from public;
grant execute on function public.require_second_factor_for_api() to anon, authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_pre_request = 'public.require_second_factor_for_api';
  end if;
end $$;
notify pgrst, 'reload config';

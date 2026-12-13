-- A person with two-step verification must enter the code to read their data,
-- not only to change it. Until now a password-only (aal1) token could read
-- everything through the data API.
--
-- DEPLOY ORDER: apply only after the web app that sends such sessions to the
-- code prompt is live (and ideally the matching mobile build is out).

create or replace function public.second_factor_satisfied()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    or not exists (
      select 1 from auth.mfa_factors f
       where f.user_id = auth.uid() and f.status = 'verified'
    );
$$;
-- Signed-in users need it for the row policies below; nobody else calls it.
revoke all on function public.second_factor_satisfied() from public, anon;
grant execute on function public.second_factor_satisfied() to authenticated;

-- Runs before every data API request. An error, never an empty result: the
-- apps' offline sync would read "no rows" as records that went away. PT401
-- makes the API answer 401, which the sync treats as "sign in again" and keeps
-- queued changes. Every API role runs it, so each needs EXECUTE.
create or replace function public.require_second_factor_for_api()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  -- Exact paths a session may call before the code. Each gives away nothing:
  -- sign-out must still stop this phone's notifications; the staff console asks
  -- who it is talking to before it asks for the code (the function reports
  -- only "staff, code needed" until then); and the rest are open to anyone.
  if current_setting('request.path', true) in (
    '/rpc/unregister_push_device',
    '/rpc/console_my_access',
    '/rpc/invite_preview',
    '/rpc/resolve_payment_request',
    '/rpc/resolve_payment_request_with_details'
  ) then
    return;
  end if;
  if not public.second_factor_satisfied() then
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

-- Live updates bypass the data API and are filtered by row policies alone.
do $$
declare t text;
begin
  foreach t in array array[
    'transactions', 'accounts', 'transaction_splits', 'transfer_links', 'budgets',
    'budget_allocations', 'budget_category_mappings', 'financial_goals', 'goal_contributions'
  ] loop
    execute format(
      'create policy require_second_factor on public.%I as restrictive for select to authenticated using ((select public.second_factor_satisfied()))',
      t
    );
  end loop;
end $$;

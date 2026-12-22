-- Manual launch switch.
--
-- The pre-launch hold (web/lib/prelaunch.ts, PRELAUNCH_HOLD_ENABLED) used to
-- lift itself at a fixed date. It now lifts only when a person flips this
-- switch in the platform console (Platform > Launch). Until then everyone
-- sees "Launching soon", sign-ups stay held and the waitlist stays open.
--
-- One row. The web app reads it with the service role (cached for a few
-- seconds, and a failed read counts as NOT launched). The console changes it
-- only through console_launch_set, audited in console_audit_events.
--
-- What applying this changes for anyone today: NOTHING. The row starts
-- launched = false, which is what the hold already does before the old date.
--
-- ROLLBACK: drop the three console_launch_* functions and the table, and
-- delete the view_launch / manage_launch rows from console_role_permissions.

create table public.platform_launch_state (
  singleton boolean primary key default true check (singleton),
  launched boolean not null default false,
  launched_at timestamptz,
  launched_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.platform_launch_state (singleton, launched) values (true, false);
comment on table public.platform_launch_state is 'Manual launch switch. launched = false keeps the pre-launch hold on. Changed only by console_launch_set; read by the web app with the service role.';

alter table public.platform_launch_state enable row level security;
revoke all on public.platform_launch_state from anon, authenticated;
grant select on public.platform_launch_state to service_role;
-- For an operator's emergency SQL and the e2e suite; the console uses console_launch_set.
grant update (launched, launched_at, launched_by, updated_at, updated_by) on public.platform_launch_state to service_role;
-- Every RLS table carries the two-step policy (docs/mfa-database-enforcement.md).
select public.enforce_session_assurance_on('public.platform_launch_state');

-- Owners may launch; owners and administrators may look.
insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'view_launch'), ('platform_owner', 'manage_launch'),
  ('platform_admin', 'view_launch')
on conflict do nothing;

create function public.console_launch_overview() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.console_assert('view_launch');
  return (select jsonb_build_object('launched', s.launched, 'launched_at', s.launched_at, 'updated_at', s.updated_at)
            from public.platform_launch_state s);
end $$;

-- p_confirm must be the word typed in the console: LAUNCH to open, HOLD to go back.
create function public.console_launch_set(p_launched boolean, p_confirm text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text; v_was boolean;
begin
  v_role := public.console_assert('manage_launch');
  if p_launched is null or p_confirm is distinct from (case when p_launched then 'LAUNCH' else 'HOLD' end) then
    raise exception 'confirmation_mismatch' using errcode = '22023';
  end if;
  select launched into v_was from public.platform_launch_state for update;
  update public.platform_launch_state
     set launched = p_launched,
         launched_at = case when p_launched and not v_was then now() when p_launched then launched_at else null end,
         launched_by = case when p_launched and not v_was then auth.uid() when p_launched then launched_by else null end,
         updated_at = now(), updated_by = auth.uid();
  perform public.console_audit_internal(v_role, case when p_launched then 'launch.opened' else 'launch.held' end,
    'platform_launch', 'launch', 'success', jsonb_build_object('was_launched', v_was));
  return public.console_launch_overview();
end $$;

-- Asked by the web app before it emails held accounts on staff's behalf.
-- A dry run (count only) needs view_launch; sending needs manage_launch and a
-- launched platform. Sending is audited.
create function public.console_launch_opening_begin(p_dry_run boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text; v_launched boolean;
begin
  v_role := public.console_assert(case when coalesce(p_dry_run, true) then 'view_launch' else 'manage_launch' end);
  select launched into v_launched from public.platform_launch_state;
  if not coalesce(p_dry_run, true) then
    if not coalesce(v_launched, false) then raise exception 'not_launched' using errcode = '22023'; end if;
    perform public.console_audit_internal(v_role, 'launch.opening_batch', 'platform_launch', 'launch', 'success', '{}'::jsonb);
  end if;
  return jsonb_build_object('launched', coalesce(v_launched, false));
end $$;

revoke all on function public.console_launch_overview(), public.console_launch_set(boolean, text),
  public.console_launch_opening_begin(boolean) from public, anon;
grant execute on function public.console_launch_overview(), public.console_launch_set(boolean, text),
  public.console_launch_opening_begin(boolean) to authenticated;

-- App Experience (docs/app-experiences/03_TECHNICAL_ARCHITECTURE.md).
--
-- 1. profiles.app_experience: the account-wide choice of where OneLedger
--    opens ('classic' = financial dashboard, 'express' = Pay). NULL means
--    "never chosen" and is treated as Classic everywhere, so every existing
--    person keeps exactly the behaviour they have today without any backfill.
--    Per-person, not per-Space: switching Space never changes how the app opens.
--    Presentation only - never an authorization input.
--
-- 2. user_feature_discovery: a small, reusable record of which in-app
--    announcements a person has seen, deferred, dismissed or completed, so a
--    prompt is never shown again after dismissal, on any device.
--
-- Additive and backward compatible: one nullable column + one new table.
-- No existing row, policy or grant changes. Rollback: drop the column and
-- the table (no other object depends on them).

alter table public.profiles
  add column if not exists app_experience text
    constraint profiles_app_experience_valid check (app_experience in ('classic', 'express')),
  add column if not exists app_experience_updated_at timestamptz;

comment on column public.profiles.app_experience is
  'Where OneLedger opens for this person: classic (financial dashboard) or express (Pay). NULL = never chosen = classic. Presentation preference only; never an authorization input.';
comment on column public.profiles.app_experience_updated_at is
  'When app_experience was last changed (server time), used for last-write-wins between devices.';

-- Server-stamped write path, so concurrent devices resolve deterministically
-- (the later server write wins) and a client cannot forge the timestamp.
-- SECURITY INVOKER: it runs under the caller's own RLS (profiles_update_own).
create or replace function public.set_app_experience(p_experience text)
returns table (app_experience text, app_experience_updated_at timestamptz)
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_experience is null or p_experience not in ('classic', 'express') then
    raise exception 'invalid_app_experience' using errcode = '22023';
  end if;
  return query
    update public.profiles p
       set app_experience = p_experience,
           app_experience_updated_at = now()
     where p.id = auth.uid()
    returning p.app_experience, p.app_experience_updated_at;
end;
$$;

revoke all on function public.set_app_experience(text) from public, anon;
grant execute on function public.set_app_experience(text) to authenticated;

create table if not exists public.user_feature_discovery (
  user_id uuid not null references auth.users (id) on delete cascade,
  feature_key text not null
    constraint user_feature_discovery_key_shape check (feature_key ~ '^[a-z][a-z0-9_]{1,47}$'),
  state text not null
    constraint user_feature_discovery_state_valid check (state in ('presented', 'deferred', 'dismissed', 'completed')),
  version integer not null default 1 check (version between 1 and 1000),
  shown_count integer not null default 0 check (shown_count between 0 and 99),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, feature_key)
);

comment on table public.user_feature_discovery is
  'Per-person state of in-app feature announcements (presented/deferred/dismissed/completed). Holds no financial data. Deleted with the account (cascade from auth.users).';

create trigger set_user_feature_discovery_updated_at
  before update on public.user_feature_discovery
  for each row execute function public.set_updated_at();

alter table public.user_feature_discovery enable row level security;

create policy user_feature_discovery_select_own on public.user_feature_discovery
  for select to authenticated using (user_id = auth.uid());
create policy user_feature_discovery_insert_own on public.user_feature_discovery
  for insert to authenticated with check (user_id = auth.uid());
create policy user_feature_discovery_update_own on public.user_feature_discovery
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.user_feature_discovery from anon;
grant select, insert, update on public.user_feature_discovery to authenticated;
grant select, insert, update, delete on public.user_feature_discovery to service_role;

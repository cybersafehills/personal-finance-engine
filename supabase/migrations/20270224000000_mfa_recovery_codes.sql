-- One-time codes for someone who has lost their authenticator.
--
-- A code cannot produce a two-step session: redeeming one lets the server
-- remove the account's authenticators, after which the password is enough and
-- the person sets up two-step verification again. Only hashes are stored.

create table public.mfa_recovery_codes (
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, code_hash)
);

create table public.mfa_recovery_attempts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  failed integer not null default 0,
  window_start timestamptz not null default now()
);

alter table public.mfa_recovery_codes enable row level security;
alter table public.mfa_recovery_attempts enable row level security;
revoke all on public.mfa_recovery_codes, public.mfa_recovery_attempts from anon, authenticated;

-- Replaces any earlier set and returns the new codes, this once.
create or replace function public.generate_mfa_recovery_codes()
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_codes text[] := '{}';
  v_raw text;
begin
  if v_uid is null
     or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
     or not exists (select 1 from auth.mfa_factors f where f.user_id = v_uid and f.status = 'verified') then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  delete from public.mfa_recovery_codes where user_id = v_uid;
  for i in 1..10 loop
    v_raw := encode(extensions.gen_random_bytes(8), 'hex'); -- 64 bits
    insert into public.mfa_recovery_codes (user_id, code_hash)
    values (v_uid, encode(extensions.digest(v_raw, 'sha256'), 'hex'));
    v_codes := v_codes || (substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4) || '-' ||
                           substr(v_raw, 9, 4) || '-' || substr(v_raw, 13, 4));
  end loop;
  return v_codes;
end $$;

create or replace function public.count_mfa_recovery_codes()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.mfa_recovery_codes where user_id = auth.uid();
$$;

-- Server only. Returns a status and never raises for a wrong code, so the
-- failed attempt is kept.
create or replace function public.redeem_mfa_recovery_code(p_user uuid, p_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_hash text := encode(extensions.digest(
    lower(regexp_replace(coalesce(p_code, ''), '[^0-9a-fA-F]', '', 'g')), 'sha256'), 'hex');
  v_failed integer;
begin
  insert into public.mfa_recovery_attempts (user_id) values (p_user) on conflict (user_id) do nothing;
  -- The row lock serialises concurrent guesses.
  update public.mfa_recovery_attempts
     set failed = case when window_start < now() - interval '1 hour' then 0 else failed end,
         window_start = case when window_start < now() - interval '1 hour' then now() else window_start end
   where user_id = p_user
   returning failed into v_failed;
  if v_failed >= 5 then return 'locked'; end if;

  delete from public.mfa_recovery_codes where user_id = p_user and code_hash = v_hash;
  if found then
    delete from public.mfa_recovery_attempts where user_id = p_user;
    return 'ok';
  end if;
  update public.mfa_recovery_attempts set failed = failed + 1 where user_id = p_user;
  return 'invalid';
end $$;

-- Server only, once the authenticators are gone: the rest of the set is void.
create or replace function public.clear_mfa_recovery_codes(p_user uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.mfa_recovery_codes where user_id = p_user;
$$;

revoke all on function public.generate_mfa_recovery_codes() from public, anon;
revoke all on function public.count_mfa_recovery_codes() from public, anon;
revoke all on function public.redeem_mfa_recovery_code(uuid, text) from public, anon, authenticated;
revoke all on function public.clear_mfa_recovery_codes(uuid) from public, anon, authenticated;
grant execute on function public.generate_mfa_recovery_codes() to authenticated;
grant execute on function public.count_mfa_recovery_codes() to authenticated;
grant execute on function public.redeem_mfa_recovery_code(uuid, text) to service_role;
grant execute on function public.clear_mfa_recovery_codes(uuid) to service_role;

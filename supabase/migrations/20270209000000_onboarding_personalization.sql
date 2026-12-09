-- Growth and subscription experience, step 1: where the first-run answers live.
--
-- Challenges, goals, current habits and account kinds have no home today (only the
-- personal/household/business intent does). They are stored per person as stable ids,
-- never free text, together with first-touch marketing attribution.
--
-- Additive only: one new table and one function. It stores no plan, price, entitlement or
-- payment detail, grants nothing, and is not an authorisation boundary. Written, not applied
-- to production.

create table public.onboarding_personalization (
  user_id uuid primary key references auth.users (id) on delete cascade,
  flow_version integer not null check (flow_version between 1 and 1000),
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) <= 2048),
  acquisition jsonb not null default '{}'::jsonb check (jsonb_typeof(acquisition) = 'object' and pg_column_size(acquisition) <= 1024),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.onboarding_personalization enable row level security;

-- A person reads only their own row. There is no insert/update policy: writes go through
-- save_onboarding_personalization, which validates the shape.
create policy onboarding_personalization_select_own on public.onboarding_personalization
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.onboarding_personalization from anon, authenticated;
grant select on public.onboarding_personalization to authenticated;

-- Saves (or replaces) the caller's answers. Idempotent: a repeat with the same input changes
-- nothing but updated_at. Accepts only the five answer keys, each a short list of
-- lower-case identifiers, and only the five attribution keys with safe token values.
create or replace function public.save_onboarding_personalization(
  p_flow_version integer,
  p_answers jsonb,
  p_acquisition jsonb
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_key text;
  v_val jsonb;
  v_item text;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_flow_version is null or p_flow_version < 1 or p_flow_version > 1000 then
    raise exception 'invalid flow version' using errcode = '22023';
  end if;
  p_answers := coalesce(p_answers, '{}'::jsonb);
  p_acquisition := coalesce(p_acquisition, '{}'::jsonb);
  if jsonb_typeof(p_answers) <> 'object' or jsonb_typeof(p_acquisition) <> 'object' then
    raise exception 'answers and acquisition must be objects' using errcode = '22023';
  end if;

  for v_key, v_val in select * from jsonb_each(p_answers) loop
    if v_key = 'intent' then
      if jsonb_typeof(v_val) <> 'string' or (v_val #>> '{}') !~ '^[a-z_]{1,40}$' then
        raise exception 'invalid intent' using errcode = '22023';
      end if;
    elsif v_key in ('challenges', 'goals', 'habits', 'providers') then
      if jsonb_typeof(v_val) <> 'array' or jsonb_array_length(v_val) > 12 then
        raise exception 'invalid % list', v_key using errcode = '22023';
      end if;
      for v_item in select jsonb_array_elements_text(v_val) loop
        if v_item !~ '^[a-z_]{1,40}$' then raise exception 'invalid % value', v_key using errcode = '22023'; end if;
      end loop;
    else
      raise exception 'unknown answer key' using errcode = '22023';
    end if;
  end loop;

  for v_key, v_val in select * from jsonb_each(p_acquisition) loop
    if v_key not in ('source', 'medium', 'campaign', 'referral', 'entry')
       or jsonb_typeof(v_val) <> 'string' or (v_val #>> '{}') !~ '^[A-Za-z0-9_.-]{1,64}$' then
      raise exception 'invalid acquisition field' using errcode = '22023';
    end if;
  end loop;

  insert into public.onboarding_personalization (user_id, flow_version, answers, acquisition)
  values (v_uid, p_flow_version, p_answers, p_acquisition)
  on conflict (user_id) do update
    set flow_version = excluded.flow_version,
        answers = excluded.answers,
        -- first touch is kept: a later save fills what is missing but never replaces it
        acquisition = excluded.acquisition || public.onboarding_personalization.acquisition,
        updated_at = now();
end;
$$;

revoke all on function public.save_onboarding_personalization(integer, jsonb, jsonb) from public, anon;
grant execute on function public.save_onboarding_personalization(integer, jsonb, jsonb) to authenticated;

comment on table public.onboarding_personalization is
  'First-run answers (stable ids) and first-touch attribution, one row per person. Not an entitlement and not an authorisation boundary.';

-- Pre-launch waitlist: public sign-ups from the marketing site, read in the
-- Platform Console.
--
-- Writes: only join_waitlist(), granted to service_role and called by the web
-- app's POST /api/waitlist. Reads: only the console_waitlist_* RPCs below.
-- Neither table has a grant to anon or authenticated.
--
-- PRIVACY EXCEPTION, deliberate: console RPCs otherwise return no email or
-- contact data. A waitlist exists to be contacted, so these return the address
-- the person typed in for that purpose. It is limited to its own permissions
-- (view_waitlist / manage_waitlist), every list view, export and removal is
-- audited, and no waitlist row is linked to a customer account.

create table public.waitlist_signups (
  id uuid primary key default gen_random_uuid(),
  email text not null unique
    check (
      email = lower(btrim(email))
      and length(email) <= 254
      and email ~ '^[^[:space:]@,;<>"]+@[^[:space:]@,;<>"]+\.[^[:space:]@,;<>"]+$'
    ),
  heard_from text not null
    check (heard_from in ('website', 'instagram', 'x', 'threads', 'whatsapp', 'friend', 'other')),
  main_goal text not null
    check (main_goal in ('one_view', 'spending', 'fees', 'savings', 'get_paid')),
  phone text not null
    check (phone in ('iphone', 'android', 'other')),
  -- Optional link tag (?src= / ?utm_source=), independent of what they answered.
  campaign text check (campaign ~ '^[a-z0-9_-]{1,40}$'),
  created_at timestamptz not null default now()
);

create index waitlist_signups_created on public.waitlist_signups (created_at desc, id desc);

comment on table public.waitlist_signups is
  'Pre-launch waitlist. Written only by join_waitlist() (service role); read and removed only through console_waitlist_* RPCs. email is contact data given for the launch announcement.';

-- Fixed one-hour windows. bucket is 'all' or a salted hash of the client
-- address (never the address itself).
create table public.waitlist_rate_buckets (
  bucket text not null,
  window_start timestamptz not null,
  request_count integer not null default 0,
  primary key (bucket, window_start)
);

alter table public.waitlist_signups enable row level security;
alter table public.waitlist_rate_buckets enable row level security;
revoke all on public.waitlist_signups, public.waitlist_rate_buckets from anon, authenticated;
grant select, insert, update, delete on public.waitlist_signups, public.waitlist_rate_buckets to service_role;

-- Returns 'joined' or 'rate_limited'. A repeat address also returns 'joined'
-- and keeps the first answers: the caller is unauthenticated, so it must not
-- learn who is listed, nor rewrite someone else's row.
create function public.join_waitlist(
  p_email text,
  p_heard_from text,
  p_main_goal text,
  p_phone text,
  p_campaign text,
  p_client_hash text
)
  returns text
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_window timestamptz := date_trunc('hour', clock_timestamp());
  v_count integer;
begin
  delete from public.waitlist_rate_buckets where window_start < v_window - interval '1 day';

  -- Per client first, so one noisy source does not use up the shared cap.
  -- Generous: mobile carriers put many people behind one address.
  insert into public.waitlist_rate_buckets (bucket, window_start, request_count)
  values (coalesce(nullif(p_client_hash, ''), 'unknown'), v_window, 1)
  on conflict (bucket, window_start)
  do update set request_count = public.waitlist_rate_buckets.request_count + 1
  returning request_count into v_count;
  if v_count > 30 then return 'rate_limited'; end if;

  insert into public.waitlist_rate_buckets (bucket, window_start, request_count)
  values ('all', v_window, 1)
  on conflict (bucket, window_start)
  do update set request_count = public.waitlist_rate_buckets.request_count + 1
  returning request_count into v_count;
  if v_count > 2000 then return 'rate_limited'; end if;

  insert into public.waitlist_signups (email, heard_from, main_goal, phone, campaign)
  values (lower(btrim(p_email)), p_heard_from, p_main_goal, p_phone, p_campaign)
  on conflict (email) do nothing;

  return 'joined';
end;
$$;

insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'view_waitlist'), ('platform_admin', 'view_waitlist'),
  ('platform_owner', 'manage_waitlist'), ('platform_admin', 'manage_waitlist')
on conflict do nothing;

-- Counts only. Days are Africa/Kigali calendar days.
create function public.console_waitlist_overview(p_days integer default 30)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
declare
  v_days integer := greatest(7, least(coalesce(p_days, 30), 90));
  v_today date := (now() at time zone 'Africa/Kigali')::date;
begin
  perform public.console_assert('view_waitlist');
  return (
    with s as (
      select heard_from, main_goal, phone, campaign,
             (created_at at time zone 'Africa/Kigali')::date as day
      from public.waitlist_signups
    )
    select jsonb_build_object(
      'total', (select count(*) from s),
      'today', (select count(*) from s where day = v_today),
      'last_7', (select count(*) from s where day > v_today - 7),
      'previous_7', (select count(*) from s where day <= v_today - 7 and day > v_today - 14),
      'before_window', (select count(*) from s where day <= v_today - v_days),
      'daily', (
        select jsonb_agg(jsonb_build_object('day', d.day, 'count', coalesce(c.n, 0)) order by d.day)
        from (select v_today - g as day from generate_series(0, v_days - 1) g) d
        left join (select day, count(*) as n from s group by day) c using (day)
      ),
      'heard_from', coalesce((select jsonb_agg(jsonb_build_object('key', heard_from, 'count', n, 'last_7', r) order by n desc, heard_from)
        from (select heard_from, count(*) as n, count(*) filter (where day > v_today - 7) as r from s group by heard_from) x), '[]'::jsonb),
      'main_goal', coalesce((select jsonb_agg(jsonb_build_object('key', main_goal, 'count', n) order by n desc, main_goal)
        from (select main_goal, count(*) as n from s group by main_goal) x), '[]'::jsonb),
      'phone', coalesce((select jsonb_agg(jsonb_build_object('key', phone, 'count', n) order by n desc, phone)
        from (select phone, count(*) as n from s group by phone) x), '[]'::jsonb),
      'campaigns', coalesce((select jsonb_agg(jsonb_build_object('key', campaign, 'count', n) order by n desc, campaign)
        from (select campaign, count(*) as n from s where campaign is not null group by campaign order by count(*) desc, campaign limit 10) x), '[]'::jsonb)
    )
  );
end;
$$;

-- Newest first, keyset paged. Audited here so no caller can skip it.
create function public.console_waitlist_list(
  p_heard_from text default null,
  p_search text default null,
  p_limit integer default 25,
  p_before_created timestamptz default null,
  p_before_id uuid default null
)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_search text := lower(nullif(btrim(p_search), ''));
  v_rows jsonb;
begin
  v_role := public.console_assert('view_waitlist');
  select coalesce(jsonb_agg(row_to_json(r) order by r.created_at desc, r.id desc), '[]'::jsonb)
  into v_rows
  from (
    select id, email, heard_from, main_goal, phone, campaign, created_at
    from public.waitlist_signups w
    where (p_heard_from is null or w.heard_from = p_heard_from)
      and (v_search is null or position(v_search in w.email) > 0)
      and (p_before_created is null or (w.created_at, w.id) < (p_before_created, p_before_id))
    order by w.created_at desc, w.id desc
    limit v_limit
  ) r;

  insert into public.console_audit_events (actor_user_id, actor_role, action, target_type, outcome, metadata)
  values (auth.uid(), v_role, 'waitlist.viewed', 'waitlist', 'success',
          jsonb_build_object('rows', jsonb_array_length(v_rows)));
  return v_rows;
end;
$$;

-- The whole list, oldest first, for the launch announcement.
create function public.console_waitlist_export()
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_rows jsonb;
begin
  v_role := public.console_assert('manage_waitlist');
  select coalesce(jsonb_agg(row_to_json(r) order by r.created_at, r.email), '[]'::jsonb)
  into v_rows
  from (select email, heard_from, main_goal, phone, campaign, created_at from public.waitlist_signups) r;

  insert into public.console_audit_events (actor_user_id, actor_role, action, target_type, outcome, metadata)
  values (auth.uid(), v_role, 'waitlist.exported', 'waitlist', 'success',
          jsonb_build_object('rows', jsonb_array_length(v_rows)));
  return v_rows;
end;
$$;

-- For "take me off the list" requests.
create function public.console_waitlist_remove(p_id uuid)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
begin
  v_role := public.console_assert('manage_waitlist');
  delete from public.waitlist_signups where id = p_id;
  if not found then raise exception 'signup_not_found' using errcode = 'P0002'; end if;
  insert into public.console_audit_events (actor_user_id, actor_role, action, target_type, target_id, outcome)
  values (auth.uid(), v_role, 'waitlist.removed', 'waitlist_signup', p_id::text, 'success');
end;
$$;

revoke all on function
  public.join_waitlist(text, text, text, text, text, text),
  public.console_waitlist_overview(integer),
  public.console_waitlist_list(text, text, integer, timestamptz, uuid),
  public.console_waitlist_export(),
  public.console_waitlist_remove(uuid)
from public, anon, authenticated;
grant execute on function public.join_waitlist(text, text, text, text, text, text) to service_role;
grant execute on function
  public.console_waitlist_overview(integer),
  public.console_waitlist_list(text, text, integer, timestamptz, uuid),
  public.console_waitlist_export(),
  public.console_waitlist_remove(uuid)
to authenticated, service_role;

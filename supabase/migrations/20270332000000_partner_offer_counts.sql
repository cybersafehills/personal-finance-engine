-- Anonymous counts for sponsored offers.
--
-- Partners need to know how an offer did. This adds daily TOTALS per offer and
-- per placement: how many times it was shown, how many times its sheet or page
-- was opened, and how many times someone tapped through to the brand. Nothing
-- here identifies a person:
--   * partner_offer_counts has no user, device, session or account column; the
--     app sends plain numbers and the database only adds them to a daily total
--   * the caller's identity is checked (signed-in users only) and then dropped;
--     it is never written anywhere, not even to a rate-limit table
--   * offers are still not chosen from anyone's records, and links still carry
--     no identifier
--
-- Counting has its own owner-only switch, OFF by default. Turn it on only after
-- the privacy policy, App Privacy answers and App Review notes say that offers
-- are counted (see docs/partner-offer-counts.md). While it is off, or while
-- delivery is off, partner_count() accepts the call and records nothing.
--
-- Known limit: because nothing is tied to a person, the database cannot tell a
-- real view from a modified app sending made-up numbers. Each call is capped,
-- offers must be live, and the console labels the figures "reported by the apps".
--
-- partner_feed() and console_partners_overview() are re-issued from their latest
-- bodies (20270215000000 and 20270126000000) with one field added each.
--
-- Also adds a sixth placement, 'more': a banner between the sections of the
-- More tab. console_partner_placement_set() is re-issued from its latest body
-- (20270127000000) with 'more' added to its allow-list; nothing else changes.

-- ---------------------------------------------------------------------------
-- The More placement
-- ---------------------------------------------------------------------------
alter table public.partner_placements drop constraint if exists partner_placements_id_check;
alter table public.partner_placements
  add constraint partner_placements_id_check
  check (id in ('home', 'pay-person', 'pay-merchant', 'plan', 'transactions', 'more'));
insert into public.partner_placements (id, format) values ('more', 'wide')
  on conflict (id) do nothing;

create or replace function public.console_partner_placement_set(
  p_id text,
  p_enabled boolean,
  p_format text,
  p_mode text,
  p_interval_sec integer,
  p_loop boolean,
  p_offer_ids uuid[] default '{}'
)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
begin
  v_role := public.console_assert('manage_partners');
  if p_id not in ('home','pay-person','pay-merchant','plan','transactions','more') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_format not in ('wide','square','tall','bar') or p_mode not in ('static','carousel')
     or p_interval_sec is null or p_interval_sec not between 3 and 30 then
    raise exception 'invalid_setting' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(coalesce(p_offer_ids, '{}')) x
             where not exists (select 1 from public.partner_offers where id = x and status = 'approved')) then
    raise exception 'offer_not_approved' using errcode = '22023';
  end if;
  update public.partner_placements
     set enabled = coalesce(p_enabled, enabled), format = p_format, mode = p_mode,
         interval_sec = p_interval_sec, loop = coalesce(p_loop, loop),
         offer_ids = coalesce(p_offer_ids, '{}'), updated_by = auth.uid(), updated_at = now()
   where id = p_id;
  perform public.console_audit_internal(v_role, 'partners.placement_updated', 'partner_placement', p_id, 'success',
    jsonb_build_object('enabled', p_enabled, 'format', p_format, 'mode', p_mode, 'interval_sec', p_interval_sec));
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.partner_measurement (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into public.partner_measurement (singleton) values (true);

create table public.partner_offer_counts (
  day date not null,
  offer_id uuid not null references public.partner_offers (id) on delete cascade,
  placement text not null
    check (placement in ('home', 'pay-person', 'pay-merchant', 'plan', 'transactions', 'more', 'offers')),
  views bigint not null default 0 check (views >= 0),
  opens bigint not null default 0 check (opens >= 0),
  visits bigint not null default 0 check (visits >= 0),
  updated_at timestamptz not null default now(),
  primary key (offer_id, day, placement)
);
create index idx_partner_offer_counts_day on public.partner_offer_counts (day);

alter table public.partner_measurement enable row level security;
alter table public.partner_offer_counts enable row level security;
revoke all on public.partner_measurement from anon, authenticated;
revoke all on public.partner_offer_counts from anon, authenticated;
grant select, update on public.partner_measurement to service_role;
grant select on public.partner_offer_counts to service_role;
select public.enforce_session_assurance_on('public.partner_measurement');
select public.enforce_session_assurance_on('public.partner_offer_counts');

-- ---------------------------------------------------------------------------
-- The app's counter. Any signed-in user may call it. Takes a small batch:
--   [{"offer": uuid, "placement": text, "views": n, "opens": n, "visits": n}, ...]
-- Rows for offers that are not live (paused, ended, unknown) are skipped
-- silently, so an app holding a stale feed never errors. Returns how many rows
-- were counted.
-- ---------------------------------------------------------------------------
create function public.partner_count(p_counts jsonb)
  returns integer
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_item jsonb;
  v_offer uuid;
  v_placement text;
  v_views integer;
  v_opens integer;
  v_visits integer;
  v_day date := (now() at time zone 'Africa/Kigali')::date;
  v_counted integer := 0;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_counts is null or jsonb_typeof(p_counts) <> 'array' or jsonb_array_length(p_counts) > 30 then
    raise exception 'invalid_counts' using errcode = '22023';
  end if;
  if not (select enabled from public.partner_measurement)
     or not (select enabled from public.partner_delivery) then
    return 0;
  end if;

  for v_item in select value from jsonb_array_elements(p_counts) loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item ->> 'offer', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(v_item ->> 'placement', '') not in ('home','pay-person','pay-merchant','plan','transactions','more','offers') then
      raise exception 'invalid_counts' using errcode = '22023';
    end if;
    begin
      v_views := coalesce((v_item ->> 'views')::integer, 0);
      v_opens := coalesce((v_item ->> 'opens')::integer, 0);
      v_visits := coalesce((v_item ->> 'visits')::integer, 0);
    exception when others then
      raise exception 'invalid_counts' using errcode = '22023';
    end;
    -- One device reports at most this much per offer and placement per call.
    if v_views not between 0 and 20 or v_opens not between 0 and 5 or v_visits not between 0 and 5 then
      raise exception 'invalid_counts' using errcode = '22023';
    end if;
    continue when v_views + v_opens + v_visits = 0;
    v_offer := (v_item ->> 'offer')::uuid;
    v_placement := v_item ->> 'placement';
    continue when not exists (
      select 1 from public.partner_offers o
       where o.id = v_offer and o.status = 'approved' and o.ends_on >= current_date);

    insert into public.partner_offer_counts as c (day, offer_id, placement, views, opens, visits)
      values (v_day, v_offer, v_placement, v_views, v_opens, v_visits)
    on conflict (offer_id, day, placement) do update
      set views = c.views + excluded.views,
          opens = c.opens + excluded.opens,
          visits = c.visits + excluded.visits,
          updated_at = now();
    v_counted := v_counted + 1;
  end loop;
  return v_counted;
end;
$$;

-- ---------------------------------------------------------------------------
-- Owner switch  (manage_partner_delivery: Platform Owner only)
-- ---------------------------------------------------------------------------
create function public.console_partner_measurement_set(p_enabled boolean)
  returns boolean
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
begin
  v_role := public.console_assert('manage_partner_delivery');
  if p_enabled is null then raise exception 'invalid_setting' using errcode = '22023'; end if;
  update public.partner_measurement
     set enabled = p_enabled, updated_by = auth.uid(), updated_at = now()
   where singleton;
  perform public.console_audit_internal(v_role,
    case when p_enabled then 'partners.measurement_enabled' else 'partners.measurement_disabled' end,
    'partner_measurement', 'global');
  return p_enabled;
end;
$$;

-- ---------------------------------------------------------------------------
-- Results for one offer  (view_partners)
-- ---------------------------------------------------------------------------
create function public.console_partner_offer_stats(p_id uuid, p_days integer default 30)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 366));
  v_from date := (now() at time zone 'Africa/Kigali')::date - (v_days - 1);
begin
  perform public.console_assert('view_partners');
  if not exists (select 1 from public.partner_offers where id = p_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'days', v_days,
    'from', v_from,
    'measurement_enabled', (select enabled from public.partner_measurement),
    'totals', (select jsonb_build_object(
        'views', coalesce(sum(views), 0), 'opens', coalesce(sum(opens), 0), 'visits', coalesce(sum(visits), 0))
      from public.partner_offer_counts where offer_id = p_id and day >= v_from),
    'all_time', (select jsonb_build_object(
        'views', coalesce(sum(views), 0), 'opens', coalesce(sum(opens), 0), 'visits', coalesce(sum(visits), 0),
        'first_day', min(day), 'last_day', max(day))
      from public.partner_offer_counts where offer_id = p_id),
    'by_placement', coalesce((
      select jsonb_agg(jsonb_build_object('placement', placement, 'views', v, 'opens', o, 'visits', t) order by v desc, placement)
      from (select placement, sum(views) as v, sum(opens) as o, sum(visits) as t
              from public.partner_offer_counts where offer_id = p_id and day >= v_from
             group by placement) x), '[]'::jsonb),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', day, 'views', v, 'opens', o, 'visits', t) order by day)
      from (select day, sum(views) as v, sum(opens) as o, sum(visits) as t
              from public.partner_offer_counts where offer_id = p_id and day >= v_from
             group by day) x), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Overview: adds the measurement switch and 30-day totals.
-- ---------------------------------------------------------------------------
create or replace function public.console_partners_overview()
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
declare
  v_from date := (now() at time zone 'Africa/Kigali')::date - 29;
begin
  perform public.console_assert('view_partners');
  return jsonb_build_object(
    'delivery_enabled', (select enabled from public.partner_delivery),
    'measurement_enabled', (select enabled from public.partner_measurement),
    'counts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
               from (select status, count(*) as n from public.partner_offers group by status) c),
    'advertisers', (select count(*) from public.partner_advertisers),
    'live_offers', (select count(*) from public.partner_offers where status = 'approved' and ends_on >= current_date),
    'last_30_days', (select jsonb_build_object(
        'views', coalesce(sum(views), 0), 'opens', coalesce(sum(opens), 0), 'visits', coalesce(sum(visits), 0))
      from public.partner_offer_counts where day >= v_from)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Feed: tells the app whether to count. Same body as 20270215000000 otherwise.
-- ---------------------------------------------------------------------------
create or replace function public.partner_feed()
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not (select enabled from public.partner_delivery) then
    return jsonb_build_object('enabled', false, 'measure', false, 'placements', '[]'::jsonb, 'offers', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'enabled', true,
    'measure', (select enabled from public.partner_measurement),
    'placements', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'enabled', enabled, 'format', format, 'mode', mode,
        'intervalSec', interval_sec, 'loop', loop, 'offerIds', to_jsonb(offer_ids)) order by id), '[]'::jsonb)
      from public.partner_placements),
    'offers', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', o.id, 'brandId', a.id, 'brand', a.name, 'category', o.category,
        'title', o.title, 'benefit', o.benefit, 'eligibility', o.eligibility, 'terms', o.terms,
        'destination', o.destination_url, 'endsOn', o.ends_on, 'country', o.country,
        'language', o.language, 'homeFeatured', o.home_featured,
        'financialDisclosure', o.financial_disclosure,
        'brandColour', a.brand_colour, 'brandColourAlt', a.brand_colour_alt, 'brandText', a.brand_text,
        'logo', a.logo_path, 'website', a.website_url, 'appUrl', a.app_url,
        'assets', coalesce((select jsonb_object_agg(x.slot, x.path) from public.partner_offer_assets x where x.offer_id = o.id), '{}'::jsonb)
        ) order by o.updated_at desc), '[]'::jsonb)
      from public.partner_offers o join public.partner_advertisers a on a.id = o.advertiser_id
      where o.status = 'approved' and o.ends_on >= current_date)
  );
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'partner_count(jsonb)',
    'console_partner_measurement_set(boolean)',
    'console_partner_offer_stats(uuid,integer)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

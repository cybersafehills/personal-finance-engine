-- Advertiser self-service: enquiries, private submission links, and drafts.
--
-- Until now staff typed every offer for the advertiser. This adds:
--   * partner_enquiries: "advertise with us" requests from the public websites
--   * partner_invites:   a private, expiring link staff issue to ONE advertiser.
--     With it the advertiser fills in the offer, brand look and banners and
--     submits. Only a SHA-256 digest of the link's token is stored.
--   * partner_offers.status 'draft' (being prepared, never in the review queue)
--     and submitted_via, so reviewers know who wrote an offer.
--
-- What a link can and cannot do:
--   * it acts only for the advertiser staff attached it to; staff, not the
--     visitor, choose the advertiser's name and type, so a financial provider
--     cannot slip past the Banking disclosure and Platform Owner approval
--   * it can only create or edit its own drafts and "changes requested" offers
--     and move them to in_review. It can never approve, pause or place an offer.
--   * brand colours, links and logo are shared by all of an advertiser's offers
--     and read live by the app, so they are locked while any offer is in review,
--     approved or paused
-- Every partner_portal_* function and partner_enquiry_submit is service_role
-- only: the web server calls them after its own checks and rate limits.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.partner_enquiries (
  id uuid primary key default gen_random_uuid(),
  enquiry_no bigint generated always as identity,
  company text not null check (char_length(btrim(company)) between 2 and 120),
  contact_name text not null check (char_length(btrim(contact_name)) between 2 and 120),
  email text not null check (char_length(email) between 5 and 254 and email ~ '^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$'),
  phone text check (phone is null or phone ~ '^[0-9+() .-]{6,30}$'),
  website text check (website is null or char_length(website) <= 300),
  kind text not null check (kind in ('brand', 'agency', 'organization', 'financial_provider')),
  wants_pricing boolean not null default false,
  message text check (message is null or char_length(message) <= 1500),
  source text not null check (source in ('oneledger', 'cybersafehills')),
  status text not null default 'new' check (status in ('new', 'contacted', 'invited', 'closed')),
  staff_note text check (staff_note is null or char_length(staff_note) <= 1000),
  handled_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_partner_enquiries_status on public.partner_enquiries (status, created_at desc);
comment on table public.partner_enquiries is
  'Advertising enquiries from the public websites. Contact data given so we can reply: written only by partner_enquiry_submit() (service role), read and removed only through console_partner_enquir* RPCs.';

create table public.partner_invites (
  id uuid primary key default gen_random_uuid(),
  advertiser_id uuid not null references public.partner_advertisers (id),
  enquiry_id uuid references public.partner_enquiries (id) on delete set null,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index idx_partner_invites_advertiser on public.partner_invites (advertiser_id, created_at desc);

alter table public.partner_enquiries enable row level security;
alter table public.partner_invites enable row level security;
revoke all on public.partner_enquiries, public.partner_invites from anon, authenticated;
grant select, insert, update, delete on public.partner_enquiries to service_role;
grant select, insert, update on public.partner_invites to service_role;
select public.enforce_session_assurance_on('public.partner_enquiries');
select public.enforce_session_assurance_on('public.partner_invites');

alter table public.partner_offers drop constraint partner_offers_status_check;
alter table public.partner_offers add constraint partner_offers_status_check
  check (status in ('draft', 'in_review', 'changes_requested', 'approved', 'paused', 'ended', 'rejected'));
alter table public.partner_offers
  add column submitted_via text not null default 'staff' check (submitted_via in ('staff', 'partner'));

-- ---------------------------------------------------------------------------
-- Public enquiry  (service_role)
-- ---------------------------------------------------------------------------
create function public.partner_enquiry_submit(
  p_company text, p_contact_name text, p_email text, p_phone text, p_website text,
  p_kind text, p_wants_pricing boolean, p_message text, p_source text
)
  returns text
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_no bigint;
begin
  -- A double click or a retry must not become two enquiries to answer.
  select enquiry_no into v_no from public.partner_enquiries
   where email = lower(btrim(p_email)) and lower(company) = lower(btrim(p_company))
     and source = p_source and created_at > now() - interval '10 minutes'
   order by created_at desc limit 1;
  if v_no is null then
    insert into public.partner_enquiries
      (company, contact_name, email, phone, website, kind, wants_pricing, message, source)
    values (btrim(p_company), btrim(p_contact_name), lower(btrim(p_email)), nullif(btrim(p_phone), ''),
            nullif(btrim(p_website), ''), p_kind, coalesce(p_wants_pricing, false), nullif(btrim(p_message), ''), p_source)
    returning enquiry_no into v_no;
  end if;
  return 'E-' || lpad(v_no::text, 5, '0');
end;
$$;

-- ---------------------------------------------------------------------------
-- The advertiser's link  (service_role)
-- ---------------------------------------------------------------------------
-- Which advertiser a link acts for. Raises link_unavailable for unknown,
-- expired and withdrawn links alike, so a guess learns nothing.
create function public.partner_invite_advertiser(p_token_hash text)
  returns uuid
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_adv uuid;
begin
  update public.partner_invites set last_used_at = now()
   where token_hash = p_token_hash and revoked_at is null and expires_at > now()
  returning advertiser_id into v_adv;
  if v_adv is null then raise exception 'link_unavailable' using errcode = 'P0002'; end if;
  return v_adv;
end;
$$;

create function public.partner_brand_locked(p_advertiser_id uuid)
  returns boolean
  language sql
  security definer
  set search_path = public
  stable
as $$
  select exists (select 1 from public.partner_offers
    where advertiser_id = p_advertiser_id
      and (status = 'in_review' or (status in ('approved', 'paused') and ends_on >= current_date)));
$$;

-- Everything the advertiser's page shows. Only offers sent through a link are
-- listed; staff-entered ones and internal approval notes stay private. The
-- reviewer's note is shared only where the advertiser has to act on it.
create function public.partner_portal_view(p_token_hash text)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_adv uuid := public.partner_invite_advertiser(p_token_hash);
begin
  return (
    select jsonb_build_object(
      'advertiser_id', a.id, 'advertiser', a.name, 'kind', a.kind,
      'expires_at', (select expires_at from public.partner_invites where token_hash = p_token_hash),
      'website_url', a.website_url, 'app_url', a.app_url, 'brand_colour', a.brand_colour,
      'brand_colour_alt', a.brand_colour_alt, 'brand_text', a.brand_text, 'logo_path', a.logo_path,
      'brand_locked', public.partner_brand_locked(a.id),
      'offers', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', o.id, 'ref', 'P-' || lpad(o.offer_no::text, 5, '0'), 'status', o.status,
          'category', o.category, 'title', o.title, 'benefit', o.benefit, 'eligibility', o.eligibility,
          'terms', o.terms, 'destination_url', o.destination_url, 'ends_on', o.ends_on,
          'home_featured', o.home_featured, 'financial_disclosure', o.financial_disclosure,
          'expired', o.ends_on < current_date, 'updated_at', o.updated_at,
          'review_note', case when o.status in ('changes_requested', 'rejected') then o.review_note end,
          'assets', coalesce((
            select jsonb_object_agg(x.slot, jsonb_build_object('path', x.path, 'width', x.width, 'height', x.height, 'bytes', x.bytes))
            from public.partner_offer_assets x where x.offer_id = o.id), '{}'::jsonb)
        ) order by o.updated_at desc)
        from public.partner_offers o where o.advertiser_id = a.id and o.submitted_via = 'partner'), '[]'::jsonb))
    from public.partner_advertisers a where a.id = v_adv);
end;
$$;

-- The offer this link may edit right now, locked for the rest of the call.
create function public.partner_portal_editable_offer(p_token_hash text, p_offer_id uuid)
  returns uuid
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_adv uuid := public.partner_invite_advertiser(p_token_hash);
  v_status text;
begin
  select status into v_status from public.partner_offers
   where id = p_offer_id and advertiser_id = v_adv and submitted_via = 'partner' for update;
  if v_status is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_status not in ('draft', 'changes_requested') then
    raise exception 'offer_locked' using errcode = '22023';
  end if;
  return v_adv;
end;
$$;

-- Create a draft (p_offer_id null) or change one that is still editable.
create function public.partner_portal_offer_save(
  p_token_hash text, p_offer_id uuid, p_category text, p_title text, p_benefit text,
  p_eligibility text, p_terms text, p_destination_url text, p_ends_on date,
  p_home_featured boolean, p_financial_disclosure text
)
  returns uuid
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_adv uuid;
  v_id uuid := p_offer_id;
begin
  if v_id is null then
    v_adv := public.partner_invite_advertiser(p_token_hash);
    -- Serialises creation per advertiser, so the cap below cannot be raced.
    perform 1 from public.partner_advertisers where id = v_adv for update;
    if (select count(*) from public.partner_offers where advertiser_id = v_adv and submitted_via = 'partner'
          and status in ('draft', 'in_review', 'changes_requested')) >= 10 then
      raise exception 'too_many_open' using errcode = '22023';
    end if;
  else
    v_adv := public.partner_portal_editable_offer(p_token_hash, v_id);
  end if;
  if p_ends_on is null or p_ends_on < current_date then
    raise exception 'invalid_end_date' using errcode = '22023';
  end if;
  if ((select kind from public.partner_advertisers where id = v_adv) = 'financial_provider') <> (p_category = 'Banking') then
    raise exception 'financial_pairing' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.partner_offers
      (advertiser_id, category, title, benefit, eligibility, terms, destination_url, ends_on,
       home_featured, financial_disclosure, status, submitted_via)
    values (v_adv, p_category, btrim(p_title), btrim(p_benefit), btrim(p_eligibility), btrim(p_terms),
            btrim(p_destination_url), p_ends_on, coalesce(p_home_featured, false),
            nullif(btrim(p_financial_disclosure), ''), 'draft', 'partner')
    returning id into v_id;
  else
    update public.partner_offers
       set category = p_category, title = btrim(p_title), benefit = btrim(p_benefit),
           eligibility = btrim(p_eligibility), terms = btrim(p_terms), destination_url = btrim(p_destination_url),
           ends_on = p_ends_on, home_featured = coalesce(p_home_featured, false),
           financial_disclosure = nullif(btrim(p_financial_disclosure), ''), updated_at = now()
     where id = v_id;
  end if;
  return v_id;
end;
$$;

-- Brand look. Returns the logo path that is no longer used, if any, so the
-- server can delete the old file.
create function public.partner_portal_brand_set(
  p_token_hash text, p_website_url text, p_app_url text, p_brand_colour text,
  p_brand_colour_alt text, p_brand_text text, p_logo_path text default null
)
  returns text
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_adv uuid := public.partner_invite_advertiser(p_token_hash);
  v_old text;
begin
  select logo_path into v_old from public.partner_advertisers where id = v_adv for update;
  if public.partner_brand_locked(v_adv) then raise exception 'brand_locked' using errcode = '22023'; end if;
  if p_logo_path is not null and split_part(p_logo_path, '/', 1) <> v_adv::text then
    raise exception 'invalid_setting' using errcode = '22023';
  end if;
  update public.partner_advertisers
     set website_url = nullif(btrim(p_website_url), ''), app_url = nullif(btrim(p_app_url), ''),
         brand_colour = nullif(btrim(p_brand_colour), ''), brand_colour_alt = nullif(btrim(p_brand_colour_alt), ''),
         brand_text = p_brand_text, logo_path = coalesce(p_logo_path, logo_path)
   where id = v_adv;
  perform public.console_audit_internal('partner', 'partners.brand_updated', 'partner_advertiser', v_adv::text, 'success',
    jsonb_build_object('logo_changed', p_logo_path is not null));
  return case when p_logo_path is not null and v_old is distinct from p_logo_path then v_old end;
end;
$$;

-- One banner for one size; p_path null removes it. Returns the replaced path.
create function public.partner_portal_asset_set(
  p_token_hash text, p_offer_id uuid, p_slot text, p_path text default null,
  p_width integer default null, p_height integer default null, p_bytes integer default null
)
  returns text
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_old text;
  v_ratio numeric;
begin
  perform public.partner_portal_editable_offer(p_token_hash, p_offer_id);
  select path into v_old from public.partner_offer_assets where offer_id = p_offer_id and slot = p_slot;
  if p_path is null then
    delete from public.partner_offer_assets where offer_id = p_offer_id and slot = p_slot;
  else
    -- Same proportions as console_partner_asset_set.
    v_ratio := case p_slot when 'wide' then 1284.0 / 600 when 'square' then 1 when 'bar' then 1200.0 / 188
                           when 'tall' then 0.8 when 'hero' then 16.0 / 9 end;
    if v_ratio is null or p_width is null or p_height is null or p_bytes is null or p_height = 0
       or abs((p_width::numeric / p_height) / v_ratio - 1) > 0.03 then
      raise exception 'invalid_setting' using errcode = '22023';
    end if;
    insert into public.partner_offer_assets (offer_id, slot, path, width, height, bytes)
    values (p_offer_id, p_slot, p_path, p_width, p_height, p_bytes)
    on conflict (offer_id, slot) do update
      set path = excluded.path, width = excluded.width, height = excluded.height, bytes = excluded.bytes,
          updated_by = null, updated_at = now();
  end if;
  update public.partner_offers set updated_at = now() where id = p_offer_id;
  return v_old;
end;
$$;

-- Send a draft, or one that needed changes, to the review queue.
create function public.partner_portal_submit(p_token_hash text, p_offer_id uuid)
  returns text
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_from text;
  v_no bigint;
  v_end date;
  v_cat text;
begin
  perform public.partner_portal_editable_offer(p_token_hash, p_offer_id);
  select status, offer_no, ends_on, category into v_from, v_no, v_end, v_cat from public.partner_offers where id = p_offer_id;
  if v_end < current_date then raise exception 'invalid_end_date' using errcode = '22023'; end if;
  update public.partner_offers set status = 'in_review', updated_at = now() where id = p_offer_id;
  insert into public.partner_offer_events (offer_id, kind, actor_role, from_status, to_status)
    values (p_offer_id, 'submitted', 'partner', v_from, 'in_review');
  perform public.console_audit_internal('partner', 'partners.offer_submitted', 'partner_offer',
    'P-' || lpad(v_no::text, 5, '0'), 'success', jsonb_build_object('category', v_cat, 'via', 'partner_link'));
  return 'P-' || lpad(v_no::text, 5, '0');
end;
$$;

-- ---------------------------------------------------------------------------
-- Console: enquiries and links  (manage_partners: these show contact details)
-- ---------------------------------------------------------------------------
create function public.console_partner_enquiry_list(p_status text default null, p_limit integer default 100)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
begin
  perform public.console_assert('manage_partners');
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.created_at desc)
    from (
      select e.id, 'E-' || lpad(e.enquiry_no::text, 5, '0') as ref, e.company, e.contact_name, e.email, e.phone,
             e.website, e.kind, e.wants_pricing, e.message, e.source, e.status, e.staff_note, e.created_at
      from public.partner_enquiries e
      where p_status is null or e.status = p_status or (p_status = 'open' and e.status in ('new', 'contacted'))
      order by e.created_at desc
      limit greatest(1, least(coalesce(p_limit, 100), 200))
    ) t), '[]'::jsonb);
end;
$$;

create function public.console_partner_enquiry_update(p_id uuid, p_status text, p_note text default null)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_no bigint;
begin
  v_role := public.console_assert('manage_partners');
  if p_status is null or p_status not in ('new', 'contacted', 'invited', 'closed') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  update public.partner_enquiries
     set status = p_status, staff_note = nullif(btrim(p_note), ''), handled_by = auth.uid(), updated_at = now()
   where id = p_id returning enquiry_no into v_no;
  if v_no is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.console_audit_internal(v_role, 'partners.enquiry_updated', 'partner_enquiry',
    'E-' || lpad(v_no::text, 5, '0'), 'success', jsonb_build_object('status', p_status));
end;
$$;

-- Permanently removes someone's contact details, e.g. when they ask.
create function public.console_partner_enquiry_delete(p_id uuid)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_no bigint;
begin
  v_role := public.console_assert('manage_partners');
  delete from public.partner_enquiries where id = p_id returning enquiry_no into v_no;
  if v_no is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.console_audit_internal(v_role, 'partners.enquiry_deleted', 'partner_enquiry', 'E-' || lpad(v_no::text, 5, '0'));
end;
$$;

create function public.console_partner_invite_create(
  p_advertiser_name text, p_advertiser_kind text, p_token_hash text, p_days integer, p_enquiry_id uuid default null
)
  returns uuid
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_adv uuid;
  v_kind text;
  v_id uuid;
begin
  v_role := public.console_assert('manage_partners');
  if p_days is null or p_days not between 1 and 180 then raise exception 'invalid_setting' using errcode = '22023'; end if;
  select id, kind into v_adv, v_kind from public.partner_advertisers where lower(btrim(name)) = lower(btrim(p_advertiser_name));
  if v_adv is null then
    insert into public.partner_advertisers (name, kind) values (btrim(p_advertiser_name), p_advertiser_kind) returning id into v_adv;
  elsif v_kind <> p_advertiser_kind then
    raise exception 'advertiser_kind_mismatch' using errcode = '22023';
  end if;
  insert into public.partner_invites (advertiser_id, enquiry_id, token_hash, expires_at, created_by)
    values (v_adv, p_enquiry_id, p_token_hash, now() + make_interval(days => p_days), auth.uid()) returning id into v_id;
  if p_enquiry_id is not null then
    update public.partner_enquiries set status = 'invited', handled_by = auth.uid(), updated_at = now() where id = p_enquiry_id;
  end if;
  perform public.console_audit_internal(v_role, 'partners.link_created', 'partner_advertiser', v_adv::text, 'success',
    jsonb_build_object('days', p_days));
  return v_id;
end;
$$;

create function public.console_partner_invite_list()
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
begin
  perform public.console_assert('manage_partners');
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.created_at desc)
    from (
      select i.id, a.name as advertiser, a.kind, i.created_at, i.expires_at, i.last_used_at,
             case when i.revoked_at is not null then 'withdrawn' when i.expires_at <= now() then 'expired' else 'active' end as state,
             (select count(*) from public.partner_offers o where o.advertiser_id = a.id and o.submitted_via = 'partner' and o.status = 'draft') as drafts
      from public.partner_invites i join public.partner_advertisers a on a.id = i.advertiser_id
      order by i.created_at desc limit 100
    ) t), '[]'::jsonb);
end;
$$;

create function public.console_partner_invite_revoke(p_id uuid)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_adv uuid;
begin
  v_role := public.console_assert('manage_partners');
  update public.partner_invites set revoked_at = coalesce(revoked_at, now()) where id = p_id returning advertiser_id into v_adv;
  if v_adv is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.console_audit_internal(v_role, 'partners.link_withdrawn', 'partner_advertiser', v_adv::text);
end;
$$;

-- ---------------------------------------------------------------------------
-- Re-issued readers, from their latest bodies, with the new fields added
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
    'new_enquiries', (select count(*) from public.partner_enquiries where status = 'new'),
    'last_30_days', (select jsonb_build_object(
        'views', coalesce(sum(views), 0), 'opens', coalesce(sum(opens), 0), 'visits', coalesce(sum(visits), 0))
      from public.partner_offer_counts where day >= v_from)
  );
end;
$$;

create or replace function public.console_partner_offer_list(p_status text default null, p_limit integer default 50)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 100));
begin
  perform public.console_assert('view_partners');
  if p_status is not null and p_status not in
     ('in_review','changes_requested','approved','paused','ended','rejected','active') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.updated_at desc)
    from (
      select o.id, 'P-' || lpad(o.offer_no::text, 5, '0') as ref, o.title, o.category, o.status,
             a.name as advertiser, a.kind as advertiser_kind, o.ends_on, o.home_featured, o.submitted_via,
             (o.ends_on < current_date) as expired, o.updated_at
      from public.partner_offers o
      join public.partner_advertisers a on a.id = o.advertiser_id
      where (p_status is null
             or (p_status = 'active' and o.status in ('in_review','changes_requested','approved','paused'))
             or o.status = p_status)
      order by o.updated_at desc
      limit v_limit
    ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.console_partner_offer_get(p_id uuid)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
declare
  v jsonb;
begin
  perform public.console_assert('view_partners');
  select jsonb_build_object(
    'id', o.id, 'ref', 'P-' || lpad(o.offer_no::text, 5, '0'),
    'advertiser', a.name, 'advertiser_kind', a.kind,
    'category', o.category, 'title', o.title, 'benefit', o.benefit,
    'eligibility', o.eligibility, 'terms', o.terms, 'destination_url', o.destination_url,
    'country', o.country, 'language', o.language, 'ends_on', o.ends_on,
    'home_featured', o.home_featured, 'financial_disclosure', o.financial_disclosure,
    'submitted_via', o.submitted_via, 'status', o.status, 'review_note', o.review_note, 'expired', (o.ends_on < current_date),
    'created_at', o.created_at, 'updated_at', o.updated_at,
    'advertiser_id', a.id, 'website_url', a.website_url, 'app_url', a.app_url,
    'brand_colour', a.brand_colour, 'brand_colour_alt', a.brand_colour_alt,
    'brand_text', a.brand_text, 'logo_path', a.logo_path,
    'assets', coalesce((
      select jsonb_object_agg(x.slot, jsonb_build_object('path', x.path, 'width', x.width, 'height', x.height, 'bytes', x.bytes))
      from public.partner_offer_assets x where x.offer_id = o.id), '{}'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'kind', e.kind, 'actor_role', e.actor_role,
        'actor_email', (select u.email from auth.users u where u.id = e.actor_user_id),
        'note', e.note, 'from_status', e.from_status, 'to_status', e.to_status,
        'created_at', e.created_at) order by e.created_at, e.id)
      from public.partner_offer_events e where e.offer_id = o.id), '[]'::jsonb)
  ) into v
  from public.partner_offers o join public.partner_advertisers a on a.id = o.advertiser_id
  where o.id = p_id;
  if v is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'partner_enquiry_submit(text,text,text,text,text,text,boolean,text,text)',
    'partner_invite_advertiser(text)', 'partner_brand_locked(uuid)', 'partner_portal_view(text)',
    'partner_portal_editable_offer(text,uuid)',
    'partner_portal_offer_save(text,uuid,text,text,text,text,text,text,date,boolean,text)',
    'partner_portal_brand_set(text,text,text,text,text,text,text)',
    'partner_portal_asset_set(text,uuid,text,text,integer,integer,integer)', 'partner_portal_submit(text,uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array[
    'console_partner_enquiry_list(text,integer)', 'console_partner_enquiry_update(uuid,text,text)',
    'console_partner_enquiry_delete(uuid)',
    'console_partner_invite_create(text,text,text,integer,uuid)', 'console_partner_invite_list()',
    'console_partner_invite_revoke(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

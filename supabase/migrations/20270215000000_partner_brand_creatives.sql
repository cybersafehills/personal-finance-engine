-- Brand look-and-feel and brand-supplied banners for sponsored offers.
--
-- Until now every sponsored card was drawn by the app from a category palette.
-- This lets the platform console carry each advertiser's own identity:
--   * advertiser profile: brand colours, logo, website, app link
--   * per-offer creatives: the banner the brand designed, one per placement
--     size (wide, square, bar, tall) plus a hero image for the offer sheet/page
-- Images live in a PUBLIC storage bucket (sponsored content is shown to every
-- signed-in user, and carries nothing about them). Only console staff holding
-- manage_partners can write to it. Object names are immutable (a replacement is
-- a new object), and the DB row, not the bucket, decides what is live.
-- partner_feed() and console_partner_offer_get() are re-issued from their
-- latest bodies (20270126000000) with the new fields added; nothing else changes.

-- ---------------------------------------------------------------------------
-- Advertiser identity
-- ---------------------------------------------------------------------------
alter table public.partner_advertisers
  add column website_url text check (website_url is null or (website_url ~ '^https://[^\s]+$' and char_length(website_url) <= 500)),
  add column app_url text check (app_url is null or (app_url ~ '^https://[^\s]+$' and char_length(app_url) <= 500)),
  add column brand_colour text check (brand_colour is null or brand_colour ~ '^#[0-9A-Fa-f]{6}$'),
  add column brand_colour_alt text check (brand_colour_alt is null or brand_colour_alt ~ '^#[0-9A-Fa-f]{6}$'),
  add column brand_text text not null default 'light' check (brand_text in ('light', 'dark')),
  add column logo_path text check (logo_path is null or logo_path ~ '^[0-9a-f-]{36}/logo-[0-9a-f-]{36}\.(png|jpg|webp)$');

-- ---------------------------------------------------------------------------
-- Per-offer creatives
-- ---------------------------------------------------------------------------
create table public.partner_offer_assets (
  offer_id uuid not null references public.partner_offers (id) on delete cascade,
  slot text not null check (slot in ('wide', 'square', 'bar', 'tall', 'hero')),
  path text not null check (path ~ '^[0-9a-f-]{36}/(wide|square|bar|tall|hero)-[0-9a-f-]{36}\.(png|jpg|webp)$'),
  width integer not null check (width between 100 and 4000),
  height integer not null check (height between 100 and 4000),
  bytes integer not null check (bytes between 1 and 2097152),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (offer_id, slot),
  constraint partner_offer_assets_path_matches check (split_part(path, '/', 1) = offer_id::text and split_part(split_part(path, '/', 2), '-', 1) = slot)
);
alter table public.partner_offer_assets enable row level security;
revoke all on public.partner_offer_assets from anon, authenticated;
grant select, insert, update, delete on public.partner_offer_assets to service_role;

-- ---------------------------------------------------------------------------
-- Storage: public-read bucket, staff-write
-- ---------------------------------------------------------------------------
create function public.console_can_manage_partners()
  returns boolean
  language sql
  security definer
  set search_path = public
  stable
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    and exists (
      select 1
      from public.console_staff s
      join public.console_role_permissions rp on rp.role = s.role
      where s.user_id = auth.uid() and s.status = 'active' and rp.permission = 'manage_partners');
$$;
revoke all on function public.console_can_manage_partners() from public;
grant execute on function public.console_can_manage_partners() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('partner-creatives', 'partner-creatives', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy partner_creatives_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'partner-creatives');
create policy partner_creatives_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'partner-creatives' and public.console_can_manage_partners()
    and name ~ '^[0-9a-f-]{36}/(logo|wide|square|bar|tall|hero)-[0-9a-f-]{36}\.(png|jpg|webp)$');
create policy partner_creatives_delete on storage.objects for delete to authenticated
  using (bucket_id = 'partner-creatives' and public.console_can_manage_partners());

-- ---------------------------------------------------------------------------
-- Console RPCs
-- ---------------------------------------------------------------------------
-- Brand profile. Colours, links and logo are cosmetic/identity fields on the
-- advertiser; every change is audited. p_logo_path null keeps the current logo.
create function public.console_partner_brand_set(
  p_advertiser_id uuid,
  p_website_url text,
  p_app_url text,
  p_brand_colour text,
  p_brand_colour_alt text,
  p_brand_text text,
  p_logo_path text default null,
  p_clear_logo boolean default false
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
  if not exists (select 1 from public.partner_advertisers where id = p_advertiser_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_brand_text not in ('light', 'dark')
     or (nullif(btrim(p_brand_colour), '') is not null and p_brand_colour !~ '^#[0-9A-Fa-f]{6}$')
     or (nullif(btrim(p_brand_colour_alt), '') is not null and p_brand_colour_alt !~ '^#[0-9A-Fa-f]{6}$')
     or (nullif(btrim(p_website_url), '') is not null and p_website_url !~ '^https://[^\s]+$')
     or (nullif(btrim(p_app_url), '') is not null and p_app_url !~ '^https://[^\s]+$')
     or (p_logo_path is not null and (p_logo_path !~ '^[0-9a-f-]{36}/logo-[0-9a-f-]{36}\.(png|jpg|webp)$'
                                      or split_part(p_logo_path, '/', 1) <> p_advertiser_id::text)) then
    raise exception 'invalid_setting' using errcode = '22023';
  end if;
  update public.partner_advertisers
     set website_url = nullif(btrim(p_website_url), ''),
         app_url = nullif(btrim(p_app_url), ''),
         brand_colour = nullif(btrim(p_brand_colour), ''),
         brand_colour_alt = nullif(btrim(p_brand_colour_alt), ''),
         brand_text = p_brand_text,
         logo_path = case when p_clear_logo then null else coalesce(p_logo_path, logo_path) end
   where id = p_advertiser_id;
  perform public.console_audit_internal(v_role, 'partners.brand_updated', 'partner_advertiser', p_advertiser_id::text, 'success',
    jsonb_build_object('brand_colour', p_brand_colour, 'brand_text', p_brand_text, 'logo_changed', (p_logo_path is not null or p_clear_logo)));
end;
$$;

-- One creative for one slot of one offer. Locked while the offer is live
-- (approved): pause it first, change the creative, then resume, so a changed
-- image is always seen by a reviewer before users see it.
create function public.console_partner_asset_set(
  p_offer_id uuid,
  p_slot text,
  p_path text,
  p_width integer,
  p_height integer,
  p_bytes integer
)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_status text;
  v_ratio numeric;
begin
  v_role := public.console_assert('manage_partners');
  select status into v_status from public.partner_offers where id = p_offer_id;
  if v_status is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_status = 'approved' then raise exception 'offer_locked' using errcode = '22023'; end if;
  v_ratio := case p_slot when 'wide' then 1284.0 / 600 when 'square' then 1 when 'bar' then 1200.0 / 188
                         when 'tall' then 0.8 when 'hero' then 16.0 / 9 end;
  if v_ratio is null or p_width is null or p_height is null or p_bytes is null or p_height = 0
     or abs((p_width::numeric / p_height) / v_ratio - 1) > 0.03
     or p_path is null or p_path !~ ('^' || p_offer_id::text || '/' || p_slot || '-[0-9a-f-]{36}\.(png|jpg|webp)$') then
    raise exception 'invalid_setting' using errcode = '22023';
  end if;
  insert into public.partner_offer_assets (offer_id, slot, path, width, height, bytes, updated_by, updated_at)
  values (p_offer_id, p_slot, p_path, p_width, p_height, p_bytes, auth.uid(), now())
  on conflict (offer_id, slot) do update
    set path = excluded.path, width = excluded.width, height = excluded.height, bytes = excluded.bytes,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  update public.partner_offers set updated_at = now() where id = p_offer_id;
  perform public.console_audit_internal(v_role, 'partners.creative_set', 'partner_offer', p_offer_id::text, 'success',
    jsonb_build_object('slot', p_slot, 'width', p_width, 'height', p_height));
end;
$$;

create function public.console_partner_asset_clear(p_offer_id uuid, p_slot text)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_status text;
begin
  v_role := public.console_assert('manage_partners');
  select status into v_status from public.partner_offers where id = p_offer_id;
  if v_status is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_status = 'approved' then raise exception 'offer_locked' using errcode = '22023'; end if;
  delete from public.partner_offer_assets where offer_id = p_offer_id and slot = p_slot;
  update public.partner_offers set updated_at = now() where id = p_offer_id;
  perform public.console_audit_internal(v_role, 'partners.creative_cleared', 'partner_offer', p_offer_id::text, 'success',
    jsonb_build_object('slot', p_slot));
end;
$$;

-- ---------------------------------------------------------------------------
-- Re-issued readers: same bodies as 20270126000000 plus the new fields
-- ---------------------------------------------------------------------------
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
    'status', o.status, 'review_note', o.review_note, 'expired', (o.ends_on < current_date),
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
    return jsonb_build_object('enabled', false, 'placements', '[]'::jsonb, 'offers', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'enabled', true,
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

revoke all on function public.console_partner_brand_set(uuid,text,text,text,text,text,text,boolean) from public;
revoke all on function public.console_partner_asset_set(uuid,text,text,integer,integer,integer) from public;
revoke all on function public.console_partner_asset_clear(uuid,text) from public;
grant execute on function public.console_partner_brand_set(uuid,text,text,text,text,text,text,boolean) to authenticated;
grant execute on function public.console_partner_asset_set(uuid,text,text,integer,integer,integer) to authenticated;
grant execute on function public.console_partner_asset_clear(uuid,text) to authenticated;

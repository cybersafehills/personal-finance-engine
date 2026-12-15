-- Provider logos for the USSD directory and every place a provider is shown.
--
-- Nothing stored a logo for a provider before this: `service_providers` had no
-- logo/icon column and no bucket existed for one (the only logo mechanism in the
-- database is partner_brand_creatives, which belongs to advertisers). The app
-- (oneledger-mobile/src/features/ussd/provider-logos.ts) reads `logo_path`, builds
-- a URL inside the public `provider-logos` bucket of this project only, and falls
-- back to a monogram tile for any provider without one.
--
-- To supply a logo: upload `<file>.png|jpg|webp` to the `provider-logos` bucket
-- (Supabase dashboard or service role), then
--   update public.service_providers set logo_path = '<file>.png' where slug = '<slug>';
-- File names are lowercase letters, digits and hyphens, e.g. `mtn-rwanda.png`.

alter table public.service_providers
  add column if not exists logo_path text
    check (logo_path is null or logo_path ~ '^[a-z0-9][a-z0-9-]{0,62}\.(png|jpg|webp)$');

comment on column public.service_providers.logo_path is
  'File name of the provider logo in the public provider-logos storage bucket. Null shows a generated monogram.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('provider-logos', 'provider-logos', true, 524288, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Public read; no insert/update/delete policy, so only the service role (or the
-- dashboard) can add logos. Users can never upload here.
create policy provider_logos_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'provider-logos');

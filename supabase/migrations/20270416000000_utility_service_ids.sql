-- Saved ID numbers for utilities, beside the electricity meters people already have.
--
-- An electricity meter stays exactly what it was: a saved payee of kind 'meter'
-- (save_meter, 20270328000000). Water, internet and TV numbers are saved payees
-- of kind 'biller' that also say which service and which company they are for.
-- No new table: trusted_recipients already holds saved payees, and its row
-- policies (members of the Space only) cover these rows unchanged.
--
-- No USSD code is added or published here.

alter table public.trusted_recipients
  -- What is paid with this number: the service_codes.intent that pays it.
  add column bill_service text
    check (bill_service is null or bill_service ~ '^pay_[a-z0-9_]{1,60}$'),
  -- Which company: a service_providers.slug.
  add column bill_provider text
    check (bill_provider is null or bill_provider ~ '^[a-z0-9][a-z0-9_-]{0,79}$'),
  -- "I always pay this amount", in whole RWF. Also used for meters.
  add column usual_amount bigint
    check (usual_amount is null or (usual_amount > 0 and usual_amount <= 999999999)),
  add constraint trusted_recipients_bill_fields check (
    (bill_service is null and bill_provider is null)
    or (kind = 'biller' and bill_service is not null and bill_provider is not null
        and account_reference is not null)
  );

comment on column public.trusted_recipients.usual_amount is
  'The amount the person ticked "I always pay this amount" for, in whole RWF. Only pre-fills the form.';

-- Two companies can give out the same customer number.
drop index public.trusted_recipients_unique_identifier;
create unique index trusted_recipients_unique_identifier
  on public.trusted_recipients (
    workspace_id, kind,
    coalesce(normalized_msisdn, merchant_code, account_reference),
    coalesce(bill_service, ''), coalesce(bill_provider, '')
  );

-- The companies people pay. Rows only, so a code can be filed under the right
-- one; the app matches on these slugs (web/shared/utility-services.ts). Staff may
-- already have added a company by name, under another slug: then it is left alone
-- and the app recognises it by its name.
insert into public.service_providers (slug, display_name, kind, country, networks, status)
select v.* from (values
  ('reg',                'Rwanda Energy Group', 'utility', 'RW', array[]::text[], 'active'),
  ('wasac',              'WASAC',               'utility', 'RW', array[]::text[], 'active'),
  ('canalbox-rwanda',    'CanalBox',            'telecom', 'RW', array[]::text[], 'active'),
  ('liquid-home-rwanda', 'Liquid Home',         'telecom', 'RW', array[]::text[], 'active'),
  ('canal-plus-rwanda',  'CANAL+ Rwanda',       'other',   'RW', array[]::text[], 'active'),
  ('startimes-rwanda',   'StarTimes',           'other',   'RW', array[]::text[], 'active'),
  ('dstv-rwanda',        'DStv Rwanda',         'other',   'RW', array[]::text[], 'active')
) as v (slug, display_name, kind, country, networks, status)
where not exists (
  select 1 from public.service_providers p
  where regexp_replace(lower(trim(p.display_name)), '\s+rwanda$', '')
      = regexp_replace(lower(v.display_name), '\s+rwanda$', '')
)
on conflict (slug) do nothing;

-- Main USSD menu codes for four more banks, for the app's "My Banks" screen.
--
-- The directory had a main menu code for Bank of Kigali only (bk-menu, *334#);
-- every other bank had just its eKash entry code. Only codes found written out
-- in full in a published source are added:
--   *150# BPR, *227# I&M, *555# Equity  - KT Press, January 2026
--   *903# Access Bank                   - Access Bank Rwanda's own USSD page
-- A main menu code is never worked out by shortening an eKash code (ADR 0004:
-- codes are not invented), so banks without a published source, or with sources
-- that disagree, get no row here.
--
-- Same honesty rules as the Phase M seed: verified_at stays null, the source
-- label says so, and review is due in 14 days. Staff confirm each code in
-- /admin/ussd. Idempotent; a missing provider makes its row a no-op.

insert into public.service_codes
  (provider_id, slug, category, intent, display_name_en, description_en,
   ussd_template, accepts_parameters, supported_networks,
   official_source_url, official_source_label, verified_at, review_due_at, state, caution_text)
select sp.id, v.slug, 'banking', 'open_menu',
       v.name || ' USSD menu',
       'Opens the ' || v.name || ' mobile banking USSD menu. Mobile banking must already be active on your account with the bank.',
       v.code, false, '{}'::text[],
       v.source_url, 'Community-compiled - pending official verification',
       null, now() + interval '14 days', 'published',
       'If the menu on your phone does not name ' || v.name || ', stop and report the code.'
from (values
  ('bpr-bank',           'bpr-menu',    'BPR Bank',           '*150#', 'https://www.ktpress.rw/2026/01/no-more-confusion-on-ussd-codes-rwanda-moves-to-end-telecom-barriers-for-essential-services/'),
  ('im-bank-rwanda',     'im-menu',     'I&M Bank Rwanda',    '*227#', 'https://www.ktpress.rw/2026/01/no-more-confusion-on-ussd-codes-rwanda-moves-to-end-telecom-barriers-for-essential-services/'),
  ('equity-bank-rwanda', 'equity-menu', 'Equity Bank Rwanda', '*555#', 'https://www.ktpress.rw/2026/01/no-more-confusion-on-ussd-codes-rwanda-moves-to-end-telecom-barriers-for-essential-services/'),
  ('access-bank-rwanda', 'access-menu', 'Access Bank Rwanda', '*903#', 'https://rwanda.accessbankplc.com/personal/e-channels/access-mobile-ussd')
) as v(provider_slug, slug, name, code, source_url)
join public.service_providers sp on sp.slug = v.provider_slug
on conflict (slug) do nothing;

insert into public.service_code_steps (service_code_id, position, instruction_en)
select c.id, s.position, s.instruction_en
from public.service_codes c
cross join lateral (values
  (0, 'On the phone number registered with your bank, open the dialer, enter ' || c.ussd_template || ' and press call.'),
  (1, 'Follow the menu on your phone. Enter your PIN only on your phone''s own screen.')
) as s(position, instruction_en)
where c.slug in ('bpr-menu', 'im-menu', 'equity-menu', 'access-menu')
on conflict (service_code_id, position) do nothing;

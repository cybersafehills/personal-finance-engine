-- Annual prices: Personal 40,000, VIP 60,000, Business 150,000 RWF per year (ten monthly
-- payments, two months saved). Weekly and monthly prices are unchanged.
--
-- Owner-approved in the OneLedger iOS 1.0 subscription brief (15 December 2026). This only
-- records the list price in the console catalogue; it collects no money and changes no
-- existing subscription. Apple storefront prices are set in App Store Connect, and an existing
-- subscriber keeps the price they bought at (docs/billing/annual-pricing-activation.md).
--
-- effective_from is the moment this is applied: the table is append-only, and a fixed date
-- would claim these prices were current on days production still showed the old ones.
--
-- Append-only: version 2 (48,000 / 72,000 / 180,000) stays on record as superseded.
-- The same prices are appended to marketing/src/data/plans.ts in the same change, and
-- supabase/migrations/tests/pricing_catalogue.sh fails if the two differ.

insert into public.subscription_price_versions
  (product_id, version, amount_rwf, publication_status, effective_from, note) values
  ('personal_yearly', 3,  40000, 'published', now(), 'Annual price: ten monthly payments. Owner-approved 15 December 2026.'),
  ('vip_yearly',      3,  60000, 'published', now(), 'Annual price: ten monthly payments. Owner-approved 15 December 2026.'),
  ('business_yearly', 3, 150000, 'published', now(), 'Annual price: ten monthly payments. Owner-approved 15 December 2026.');

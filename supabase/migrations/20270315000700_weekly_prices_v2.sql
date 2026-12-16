-- Weekly prices: Personal 1,500, VIP 3,000 RWF per week. Owner-approved 16 December 2026
-- alongside the App Store price points USD 0.99 and 1.99; the RWF list price is the USD
-- point rounded to the nearest 500.
--
-- This only records the list price in the console catalogue; it collects no money and changes
-- no existing subscription. Append-only: version 1 (1,000 / 1,500) stays on record as superseded.
-- The same prices are appended to marketing/src/data/plans.ts in the same change.

insert into public.subscription_price_versions
  (product_id, version, amount_rwf, publication_status, effective_from, note) values
  ('personal_weekly', 2, 1500, 'published', now(), 'Weekly price matching the USD 0.99 App Store point. Owner-approved 16 December 2026.'),
  ('vip_weekly',      2, 3000, 'published', now(), 'Weekly price matching the USD 1.99 App Store point. Owner-approved 16 December 2026.');

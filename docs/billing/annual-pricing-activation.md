# Annual price activation

Status: **owner-approved on 15 December 2026 (iOS 1.0 subscription brief); done in code, not yet live.** Yearly is ten monthly payments: Personal 40,000, VIP 60,000, Business 150,000 RWF (the earlier 48,000 / 72,000 / 180,000 stay on record). Weekly (1,000 / 1,500) and monthly (4,000 / 6,000 / 15,000) are unchanged; Business has no weekly plan.

## What was changed (one commit)

1. `web/shared/billing/pricing.ts`: `approval` set (15 December 2026); effective when the migration is applied.
2. `marketing/src/data/plans.ts`: 40000 / 60000 / 150000 appended to the three yearly histories.
3. `supabase/migrations/20270315000600_annual_prices_v3.sql`: version 3 for the three yearly products, effective from the moment it is applied.
4. Tests that asserted twelve months now assert ten (`catalog-invariants`, `billing-registry`, `commercial_policy_test`, `billing_test`, `marketing/scripts/pricing-test.ts`, `pricing_catalogue.sh`).
5. Pricing-page FAQ no longer says yearly equals monthly.

## What merging does (owner action)

Merging this branch to main applies the migration to production Supabase (Deploy Supabase) and republishes the website, so the console catalogue and www.oneledger.me/pricing show the new yearly prices. **No money moves and no subscription changes**: nothing can be bought until the App Store products exist and the owner flips `appleRegistration`.

## Still to do outside the code

- App Store Connect: create the three yearly products at the USD price points in `docs/billing/app-store-connect-setup.md`. Apple sells in USD for Rwanda, so the RWF figures are the owner's reference prices and the storefront price comes from StoreKit.
- Existing subscribers keep the price they bought at; Apple's price-change consent flow applies to any later change.
- Web (IremboPay) prices follow the catalogue.

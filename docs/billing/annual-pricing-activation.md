# Annual price activation checklist

Status: **prepared, not authorised.** Live yearly prices are still twelve monthly payments (48,000 / 72,000 / 180,000 RWF). The intended prices are Personal 40,000, VIP 60,000, Business 150,000 RWF per year (ten months; two months saved). Weekly (1,000 / 1,500) and monthly (4,000 / 6,000 / 15,000) are unchanged; Business has no weekly plan.

Do all of this in one reviewed change, only after the owner records approval:

1. `web/shared/billing/pricing.ts`: set `approval` (who, when) and `effectiveFrom`.
2. `marketing/src/data/plans.ts`: append 40000 / 60000 / 150000 to the three `*_yearly` histories (append, never edit).
3. New migration appending `subscription_price_versions` v3 for the three yearly products, `publication_status = 'published'`, with the same `effective_from`. History is append-only; a draft row cannot be removed, so add it only at activation.
4. Update tests that currently assert twelve months: `oneledger-mobile/src/features/growth/__tests__/catalog-invariants.test.ts` ("states yearly as twelve months, with no discount") and `billing-registry.test.ts` (the live-versus-prepared check then requires equality).
5. Disclosures (owner to approve wording): on the pricing page FAQ "Does paying weekly cost more?" and any copy that says yearly has no discount; the paywall yearly card should state the price per year and, from StoreKit, the localized price. Do not hard-code a price in the app: **Apple storefront prices come from StoreKit**.
6. Create the RWF price points in App Store Connect for the yearly products. Apple sells at fixed price points, so confirm 40,000 / 60,000 / 150,000 RWF exist or choose the nearest.
7. Existing subscribers keep the price they bought at; Apple's price-change consent flow applies to any change. Nothing in OneLedger rewrites an existing subscription's price.

`oneledger-mobile/src/features/growth/__tests__/billing-registry.test.ts` fails if the live catalogue and an approved prepared version disagree.

# Entitlements versus the commercial catalogue

Verified by `web/lib/billing/entitlement_catalogue_test.ts`, which locks the findings below so a change is deliberate.

## Mapped features (a gate exists)

| Catalogue row | Entitlement | Agrees? |
| --- | --- | --- |
| Cash-flow forecasting | `cash_flow_forecast` | **No.** Catalogue: VIP and Business only. Entitlements: `personal_plus` (Personal) includes it. |
| Shared Space with a partner or family | `shared_space` | Yes (VIP and Business). |
| Role-based access | `finance_roles` | Yes (Business only). |
| Dedicated business workspace | `multi_account_workspace` | Yes (Business only). |

**Owner decision:** either remove `cash_flow_forecast` from `personal_plus` (a downgrade for anyone already relying on it) or change the catalogue row. Neither is done here.

## Catalogue promises with no entitlement behind them

Multi-wallet intelligence, trend analysis and unusual-transaction insights, custom analysis periods, advanced financial automation, business wallets and categorisation, business cash-flow analysis and summaries, customer and merchant intelligence, and authorised users. Until a gate exists, a Free or Personal user is not prevented from using them if the feature exists, and a paying user is not given anything extra. These must be gated, or removed from the catalogue, before paid enforcement is turned on.

## Limits (wallets, budgets, goals, members)

Personal 5/5/3/1, VIP and Business unlimited (Business members 3), Free 2/2/1/1, in `oneledger-mobile/src/features/plan/policy.ts` and the plan limit rules. Enforcement is behind `plan_enforcement_controls.enforce` (off), and Free has no seeded rules in the database (documented in migration `20270209000100`); do not enable enforcement until that is resolved.

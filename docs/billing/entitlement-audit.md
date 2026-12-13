# Entitlements versus the commercial catalogue (Phase 3)

Authority: `marketing/src/data/plans.ts` (the approved commercial catalogue). Locked by
`web/lib/billing/entitlement_catalogue_test.ts`, so any change is deliberate.

## Forecasting discrepancy: resolved (dark, backward compatible)

Before: `cash_flow_forecast` was granted to `personal_plus` (Personal). The catalogue says VIP and Business only.

| Capability | What exists | Plan |
| --- | --- | --- |
| Basic balances, daily summaries, budgets, reports | Ordinary ledger views | All plans, unchanged |
| Advanced predictive cash-flow forecast (per-wallet, 7/14/30 days, run-rate, recurring payments) | `/inbox/forecast`, `GET /api/mobile/insights/forecast`, wallet forecasts | **VIP (`household`) and Business** |
| Business-specific forecasting | Not built (see "Business cash-flow analysis" below) | Business, when built |
| A separate "basic balance projection" for Personal | Not built; none exists to preserve | not invented |

Change: `cash_flow_forecast` moved from `personal_plus` to `household` (and so Business) in `web/shared/plans.ts`;
plan copy updated; the forecast page and mobile route now call `workspaceHasEntitlement(..., "cash_flow_forecast")`.

Backward compatibility and affected accounts:
- `workspaceHasEntitlement` returns **true** whenever `ENTITLEMENTS_ENABLED` is not `true`. It is unset, so **nothing changes for any customer today**.
- The forecast surfaces are *also* behind `isIntelligenceEnabled` (`INTELLIGENCE_ALLOWLIST`), which holds one internal workspace (`585655e8…`). No external customer can currently see a forecast, so no customer is affected by the move.
- Before turning entitlements on: list Spaces whose `workspace_plans.plan = 'personal_plus'` and that are on the intelligence allowlist (today: none beyond the internal one, and it can be set to `household`). The one open decision: the home "insight glimpse" (a one-line run-out notice derived from the same forecast) is **not** gated. Owner to decide whether it is "basic" (leave) or "advanced" (gate).
- Enabling entitlements is a separate owner decision and is not done here.

## The eight catalogue features

"Enforced" columns: server / database / web / mobile. Nothing below is enforced in any layer unless stated.

| Feature (catalogue plan) | Exists? | Maturity | Today's authorization | Enforcement | Existing users affected by a restriction |
| --- | --- | --- | --- | --- | --- |
| Multi-wallet intelligence (VIP, Business) | Partly: forecasts and insights are computed per wallet; no cross-wallet aggregate view found | Per-wallet only | None (intelligence allowlist only) | none | None identified |
| Trend analysis and unusual-transaction insights (VIP, Business) | Yes: spending trend on `/insights`, amount anomalies in `lib/intelligence/anomaly` | Working; intelligence-flagged for anomalies | `/insights` open to all; anomalies via allowlist | none | `/insights` trend is used by every plan: gating it needs an owner decision on what "basic" spending analysis is (catalogue: Personal "Basic", VIP "Advanced patterns") |
| Custom analysis periods (VIP, Business) | Partly: export period selection exists; no custom period on insights | Partial | None | none | None identified |
| Advanced financial automation (VIP, Business) | Partly: categorisation rules (`categorization_rules`, `scheduled_reports` are *Personal* entitlements); no separate "advanced" automation | Ambiguous | Personal entitlements | entitlement exists for the basic parts | Ambiguous: the catalogue does not define "advanced" |
| Business wallets and categorisation (Business) | Partly: organisation Spaces and categories exist | Working | Org Space membership | `multi_account_workspace` (Business) | None |
| Business cash-flow analysis and summaries (Business) | Not built as a distinct feature | none | n/a | none | n/a |
| Customer and merchant intelligence (Business; Personal "Basic", VIP "Advanced") | Counterparty directory exists; no tiered "advanced" split | Basic | Counterparties flag | none | Ambiguous |
| Authorised users (Business, up to 3) | Space members and roles exist | Working | Roles | `space_members` (VIP and Business); the limit of 3 is client policy only; DB rule deliberately absent because whether the owner counts is undecided | Business Spaces with more than 3 members would be affected only if a limit is added |

I did **not** add enforcement for these: the catalogue allocates them clearly by plan, but the *feature boundaries*
(what is "basic" versus "advanced") are not defined, and several of the features do not exist as distinct
capabilities. Inventing the boundary would be inventing plan allocation. Gating a feature that does not exist
changes nothing, and gating one that every plan uses today (trend chart, merchant directory) would restrict current users.

Owner decisions needed per feature are listed in `docs/commercial-release-readiness.md` section 10.

## Limits

Personal 5 wallets / 5 budgets / 3 goals / 1 member, VIP unlimited, Business unlimited with 3 members: `oneledger-mobile/src/features/plan/policy.ts`
and `plan_limit_rules` (Personal only is seeded in the database). See `free-tier-policy.md`.

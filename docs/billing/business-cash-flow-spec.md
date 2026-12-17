# Business cash-flow analysis and summaries: implementation specification

Status: **built 2026-12-16**, web `/insights/business` (with CSV) and the app's Business cash flow screen. Differences from the outline below:
- No new database function. It uses the Insights calculation (`computeOverview`), so its totals always match Insights.
- Periods go up to 400 days, not 24 months, the same cap as the rest of Insights.
- "Days of cash" uses the chosen period's average spending and needs at least 14 days of history.
- Only the CSV export was added, not the report format.

## What exists and is reused
- Advanced per-wallet forecasting (`/inbox/forecast`, `GET /api/mobile/insights/forecast`), gated by `cash_flow_forecast` for VIP and Business.
- Organisation Spaces with their own wallets and categories (`multi_account_workspace`, Business).
- The ledger (`transactions`, `accounts`) and the reporting/statement engine.

## Proposed scope (for owner approval)
A "Cash flow" view for an organisation Space, Business only:
1. **Summary** for a chosen period (month, quarter, custom): total inflow, total outflow, net, opening and closing balance across the Space's wallets.
2. **Breakdown** of inflow and outflow by category and by wallet, with period-over-period change.
3. **Run-rate and runway**: average weekly net flow, and days of cash left at the current outflow rate, using the existing forecast code.
4. **Export** to CSV and the existing report format. Exports are never gated (principle in `free-tier-policy.md`).

Non-goals: accounting, tax, invoicing, bank connections, multi-currency conversion.

## Implementation outline
- Database: one read function `cash_flow_summary(workspace, from, to)` that is `security definer` with a pinned `search_path`, checks `is_workspace_member`, and returns aggregates only. No new tables.
- Entitlement: new `business_cash_flow` in `web/shared/plans.ts`, granted to `business` only, mapped in `entitlement_catalogue_test.ts` to the catalogue row. Gate the route and page with `workspaceHasEntitlement`.
- Surfaces: a web page under the organisation Space and a mobile screen, both behind the same gate. Dark until `ENTITLEMENTS_ENABLED` and a feature flag are on.
- Tests: the aggregate function in the migration harness (totals match the ledger, a non-member is refused, a workspace with no data returns zeros and says so), the gate in Deno, the screen in Jest.

## Acceptance criteria
- Totals equal the sum of the ledger for the period, to the franc.
- A Personal, VIP or Free Space is refused server-side once entitlements are enabled.
- An empty Space shows "no activity", not a chart of zeros.
- Nothing is billed or gated in the app until the owner enables entitlements.

## Estimate
One migration, one route, one web page, one mobile screen, tests: about one focused PR if the scope above is approved as written.

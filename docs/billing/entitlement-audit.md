# Entitlements versus the commercial catalogue (Phase 3)

> **Update 2026-12-16:** multi-wallet intelligence, Business cash flow and custom analysis periods are now built on web and in the app.
> Customer and merchant intelligence and advanced financial automation are no longer listed: see `docs/future-work/plan-features-later.md`.
> The Basic/Advanced wording and the business workspace rows were also corrected on 2026-12-16 (same file).
> Rows below that say otherwise record the position before that date.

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
- `workspaceHasEntitlement` returns **true** whenever `ENTITLEMENTS_ENABLED` is not `true`.
- **Correction (Phase 4, verified against Vercel production on 2026-12-13): `ENTITLEMENTS_ENABLED` is `true` in production**, not unset as Phase 3 assumed. Entitlement gates are therefore live today. This change does not by itself affect customers, because the forecast surfaces are also behind `isIntelligenceEnabled`, and `INTELLIGENCE_ENABLED` is empty (off) in production, so nobody can reach a forecast either way. Whether the other live gates (shared Spaces, multiple sources, rules, scheduled reports and so on) are refusing anyone depends on the contents of `workspace_plans`, which could not be read from here (see `phase4-handover.md`).
- The forecast surfaces are *also* behind `isIntelligenceEnabled` (`INTELLIGENCE_ALLOWLIST`), which holds one internal workspace (`585655e8…`). No external customer can currently see a forecast, so no customer is affected by the move.
- Before turning entitlements on: list Spaces whose `workspace_plans.plan = 'personal_plus'` and that are on the intelligence allowlist (today: none beyond the internal one, and it can be set to `household`). The home "insight glimpse" (a one-line run-out notice derived from the same forecast) is **not** gated and is treated as a basic insight on every plan (Phase 4 policy, `commercial-policy-matrix.md` row 1); it needs only the owner's confirmation.
- Enabling entitlements is a separate owner decision and is not done here.

## The eight catalogue features: classification (Phase 4)

Rule applied: **do not create an artificial restriction to differentiate plans.** Anything every plan already uses stays basic. A feature is "advanced" only where the catalogue allocates it to VIP/Business **and** a distinct capability exists or is specified. "Enforced" means a server-side check exists; nothing below is enforced beyond what is stated, and `ENTITLEMENTS_ENABLED` is off.

| # | Catalogue feature (plan) | Basic, stays on every plan | Advanced, VIP / Business | Exists today? | Server-side control | Action |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Multi-wallet intelligence (VIP, Business) | Per-wallet balances, insights and forecasts | A combined, cross-wallet view and insights | **No.** Only per-wallet. | None | Spec only. Do not advertise as available. |
| 2 | Trend analysis and unusual-transaction insights (VIP "Advanced patterns", Business) | The spending-trend chart on `/insights` (used by every plan today) | Unusual-transaction (anomaly) detection | Trend: yes. Anomalies: yes, behind the intelligence allowlist only. | Trend: none, and none should be added. Anomalies: **proposed** gate, not added. | Owner approves the split; then add one entitlement and two call sites (`lib/intelligence/anomaly` consumers). Dark until `ENTITLEMENTS_ENABLED`. |
| 3 | Custom analysis periods (VIP, Business) | Fixed periods on insights, and the period choice on export (all plans) | Arbitrary date-range analysis on insights | **No** custom range on insights. | None | Spec only. Export stays basic. |
| 4 | Advanced financial automation (VIP, Business) | Categorisation rules and scheduled reports (Personal entitlements). The richer rule conditions (day, month, type, fee, round amount) already ship to everyone. | **Undefined in the catalogue** | **No separate advanced automation.** | None | Reword or define the row. Gating existing rule conditions would remove something people already have. |
| 5 | Business wallets and categorisation (Business) | n/a | Organisation Spaces with their own categories | Yes | **Yes**: `multi_account_workspace` (Business) | None. Already consistent. |
| 6 | Business cash-flow analysis and summaries (Business) | n/a | Cash-flow summaries for an organisation Space | **No** | None | Implementation spec: `business-cash-flow-spec.md`. |
| 7 | Customer and merchant intelligence (Personal "Basic", VIP "Advanced", Business) | The counterparty / merchant directory (all plans, preserved) | A deeper customer and merchant analysis | Directory yes. No tiered "advanced" split. | None | Spec only; directory stays basic. |
| 8 | Authorised users (Business, "up to 3") | n/a | Space members on a Business Space | Members and roles yes | `space_members` (VIP and Business) enforces who can have members. The count is three including the owner, in client policy and in the database rule (enforcement off). | Decided 16 December 2026. See `commercial-policy-matrix.md`. |

Result: **no new server-side enforcement was added in Phase 4.** The only allocation that was both unambiguous and not yet enforced, advanced forecasting, was enforced in Phase 3. Row 2 is the next candidate once the basic/advanced split is approved. Rows 1, 3, 4, 6 and 7 cannot be gated because the feature does not exist yet, and gating a feature that does not exist changes nothing.

### Specifications for the missing features (what "done" means)

- **Multi-wallet intelligence:** one combined view over the workspace's wallets: total balance, combined inflow and outflow for the chosen period, combined forecast. Reuses the per-wallet forecast code; adds an aggregate query and a screen. Gate: `cash_flow_forecast`-style new entitlement `multi_wallet_view` (VIP, Business).
- **Custom analysis periods:** a date-range picker on `/insights` and its API, bounded (for example 24 months), paginated server-side. Gate: new entitlement `custom_periods` (VIP, Business). The existing fixed periods and export ranges stay free for everyone.
- **Customer and merchant intelligence (advanced):** per-counterparty totals, frequency and trend, top merchants by spend and income, over a period. Gate: new entitlement (VIP, Business). The directory itself is not gated.
- **Advanced financial automation:** not specifiable until the owner defines it. Candidates: rule chains, rules across wallets, scheduled transfers. Do not invent.

Each new entitlement needs: an entry in `web/shared/plans.ts`, a row in `entitlement_catalogue_test.ts`'s mapped list, the gate call, and remains dark behind `ENTITLEMENTS_ENABLED`.

## Limits

Free 2 wallets / 2 budgets / 1 goal / 1 member, Personal 5 / 5 / 3 / 1, VIP unlimited, Business unlimited with 3 members (owner included): `oneledger-mobile/src/features/plan/policy.ts`.
Database rules in `plan_limit_rules`: Personal 5/5/3 and, since migration `20270210000000`, Free 2/2/1 (wallets, budgets, goals). There is no database rule for members on any plan. Database enforcement is off (`plan_enforcement_controls.enforce = false`). See `free-tier-policy.md`.

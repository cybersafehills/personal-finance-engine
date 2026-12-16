# Advertised features: launch classification and specifications

> **Update 2026-12-16:** multi-wallet intelligence, Business cash flow and custom analysis periods are now built on web and in the app.
> Customer and merchant intelligence and advanced financial automation are no longer listed: see `docs/future-work/plan-features-later.md`.
> Rows below that say otherwise record the position before that date.

Status: **proposed, pending owner confirmation.** Nothing here changes code, copy or prices. Source of the claims: `marketing/src/data/plans.ts`. Truth about what exists: `entitlement-audit.md`.

## 1. Existing functionality that needs correct entitlement allocation (no new build)

| Feature | What exists | Allocation needed | Customer impact if applied |
| --- | --- | --- | --- |
| Trend analysis (VIP/Business "advanced patterns") | `/insights` spending trend, used by every plan | Keep basic on every plan. Do not gate. | none |
| Unusual-transaction insights | anomaly detection, behind `INTELLIGENCE_ALLOWLIST` only | One new entitlement `anomaly_insights` (VIP, Business), two call sites | none today: nobody outside the allowlist sees it |
| Business wallets and categorisation | organisation Spaces; `multi_account_workspace` gate | Already correct | none |
| Authorised users (Business) | members and roles exist; `space_members` gates who may have members | Member **count** is client policy only; add the database `members` rule when enforcement is turned on (see `proposed-business-users.patch`) | none while `plan_enforcement_controls.enforce` is false |
| Customer and merchant directory (basic) | counterparty directory, all plans | Keep basic | none |

## 2. Needs implementation before commercial launch

Recommended because each is a headline promise of a paid tier and its absence would make the tier indistinguishable from a cheaper one.

| Feature | Plan | Why before launch | Spec |
| --- | --- | --- | --- |
| Business cash-flow analysis and summaries | Business | The only Business-specific analytics promise | `business-cash-flow-spec.md` |
| Multi-wallet intelligence | VIP, Business | Named in both top tiers | section A |
| Member count limit in the database | Business | An advertised number must be enforceable, not just a client hint | section B |

## 3. Remove from launch marketing until available

| Feature | Reason | Reinstate when |
| --- | --- | --- |
| Custom analysis periods | no custom range exists on insights | section C ships |
| Advanced financial automation | the catalogue never defines it; existing rule conditions already ship to everyone and must not be taken away | the owner defines it |
| "Advanced" customer and merchant intelligence | no tiered split exists, only the directory | section D ships |

Removing rows is a live change to the marketing project; it is not made here.

## Specifications for the genuine gaps

**A. Multi-wallet intelligence** (`multi_wallet_view`, VIP and Business)
- Done when: one screen and one API (`GET /api/mobile/insights/overview?scope=all`) return, for the Space's active wallets: total balance, inflow and outflow for the chosen fixed period, and a combined 7/14/30-day forecast built from the existing per-wallet forecasts.
- Reuse `lib/intelligence/forecast-data`; add an aggregation, no new tables. Wallets the viewer cannot see (per-account sharing) are excluded, never summed.
- Gate: new entitlement in `web/shared/plans.ts`, a row in `entitlement_catalogue_test.ts`, `workspaceHasEntitlement` at the route and page. Dark until `ENTITLEMENTS_ENABLED`.
- Tests: aggregate equals the sum of visible wallets; hidden wallets excluded; Free and Personal get `403 plan_required`; mixed currencies are not added together.

**B. Business member limit in the database**
- Done when: `plan_limit_rules` has a `members` rule for Business (owner plus 3 additional = 4 active memberships) and Free/Personal (1), and the existing enforcement trigger refuses an invitation or accept that would exceed it. Counts `workspace_memberships` with `status in ('invited','active')`.
- Never removes or suspends existing members; only refuses new ones. Off while `plan_enforcement_controls.enforce` is false.
- Needs the owner's answer on 3 versus owner plus 3 first.
- Tests: the fourth additional invite refused, the removal of a member frees a slot, enforcement off allows everything, a downgrade keeps existing members.

**C. Custom analysis periods** (`custom_periods`, VIP and Business)
- Done when: `/insights` and its API accept `from` and `to` (max 24 months, `from <= to`), server-side paginated, using the existing aggregate queries. Fixed periods and export ranges stay available to all plans.
- Tests: bounds validated, 24-month cap, Free and Personal refused only for custom ranges.

**D. Advanced customer and merchant intelligence** (new entitlement, VIP and Business)
- Done when: per-counterparty totals, frequency and month-over-month trend, plus top merchants by spend and income over a period, built on the existing directory. The directory stays basic.
- Tests: totals match the ledger; counterparties merged by the directory count once.

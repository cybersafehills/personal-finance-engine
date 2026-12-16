# Commercial policy matrix (Phase 4)

> **Update 2026-12-16:** multi-wallet intelligence, Business cash flow and custom analysis periods are now built on web and in the app.
> Customer and merchant intelligence and advanced financial automation are no longer listed: see `docs/future-work/plan-features-later.md`.
> Rows below that say otherwise record the position before that date.

Status: **proposed policy, verified against the code. Not owner-approved. Nothing here is customer-facing or enforced.**
Phase 4 changes no switch and no price. Verified state of production: **`ENTITLEMENTS_ENABLED` is already `true`** (see `phase4-handover.md`), `INTELLIGENCE_ENABLED` is off, and no `BILLING_*` or `APPLE_*` variable exists. The provider switches and `plan_enforcement_controls.enforce` could not be read (database access is not available from this session).

| # | Proposed policy | Authoritative source checked | Result | Locked by |
| --- | --- | --- | --- | --- |
| 1 | The home insight glimpse is a basic insight on every plan | `web/app/actions/insight-glimpse.ts`, `web/components/InsightGlimpse.tsx`, `intelligence/notify/route.ts`: none checks `cash_flow_forecast`. Only `web/app/inbox/forecast/page.tsx` and `GET /api/mobile/insights/forecast` do. | **Already true. No change.** It is still behind the intelligence allowlist, a rollout control that is separate from plan. | this document |
| 2 | Advanced cash-flow forecasting is VIP and Business only | `web/shared/plans.ts`: `cash_flow_forecast` is in `household` (VIP) and `business`, not `personal_plus`. The forecast page and route call `workspaceHasEntitlement`. | **Consistent.** Fixed in Phase 3. **Not a no-op in production** because `ENTITLEMENTS_ENABLED` is already on, but the forecast surfaces are unreachable while `INTELLIGENCE_ENABLED` is off, so no customer is affected. | `entitlement_catalogue_test.ts`, `plans_test.ts` |
| 3 | Free tier: 2 wallets, 2 budgets, 1 goal, 1 member | `FREE_LIMITS` in `oneledger-mobile/src/features/plan/policy.ts` = 2/2/1/1. Database: `plan_limit_rules` free rows wallets 2, budgets 2, goals 1, seeded by `20270210000000_free_plan_limit_rules.sql` (owner-approved 2026-12-10). **Members has no database rule for any plan.** | **Consistent.** The Phase 3 note that Free had no database rows was stale and is corrected in `free-tier-policy.md`. Enforcement is still off, so nobody is limited. | mobile `policy.test.ts` |
| 4 | Business: owner plus three additional authorised users | Catalogue (`marketing/src/data/plans.ts`) says "Up to 3". `policy.ts` says "Members counts everyone on the Space, owner included", so 3 in total. Mobile test: "caps Business at three people, owner included". | **CONFLICT. Not changed.** See below. | mobile `policy.test.ts` (currently asserts 3 including the owner) |
| 5 | Keep all eight products and the single Apple subscription group | `web/shared/billing/products.ts` | **Consistent.** Group "OneLedger Membership", levels Business 1, VIP 2, Personal 3. None is purchasable until registered in App Store Connect. | `commercial_policy_test.ts` |
| 6 | Keep the seven-day introductory trial for eligible Personal and VIP | `TRIAL_PLANS` in `web/shared/billing/trials.ts` and in mobile `policy.ts`; server trial history | **Consistent.** Business has no trial. One trial per customer, across plans and intervals. Whether Apple offers a 7-day introductory offer on each product is **not verified** (App Store Connect). | `commercial_policy_test.ts`, `billing_engine.sh` |
| 7 | Keep weekly, monthly and yearly intervals | catalogue and `products.ts` | **Consistent.** Business has no weekly. | `commercial_policy_test.ts` |
| 8 | Yearly prices are ten monthly payments: Personal 40,000, VIP 60,000, Business 150,000 RWF | Owner-approved in the iOS 1.0 subscription brief (15 December 2026). `PREPARED_2027_ANNUAL` carries the approval; `marketing/src/data/plans.ts` and migration `20270315000600` carry the prices. **Merging publishes them to the console catalogue and the website.** | **Consistent after this change.** | `commercial_policy_test.ts`, `billing_test.ts`, `pricing_catalogue.sh` |

## The Business user-count conflict (decision needed)

Three sources say three people **including the owner**; your proposed policy says the owner **plus three** (four people).

| Source | Says |
| --- | --- |
| `marketing/src/data/plans.ts` ("Authorised users") | "Up to 3" (ambiguous) |
| `oneledger-mobile/src/features/plan/policy.ts` | `business: members: 3`, "owner included" |
| mobile `policy.test.ts` | "caps Business at three people, owner included" |
| Database | No member rule exists for any plan |
| Proposed policy | owner + 3 = 4 |

If you approve owner + 3, the change is small and entirely dark: set `LIMITS.business.members` to 4 and update its test, change the catalogue row to read "Owner plus up to 3 additional users" (a customer-facing wording change on the marketing site), and, only when enforcement is turned on, seed a database member rule. I did **not** make this change: it alters customer-visible plan copy and a tested limit, and no Business plan can be bought yet.

## Conflicts with earlier approved material

1. **Business users** (above).
2. **Free limits in the database.** `free-tier-policy.md` (Phase 3) said "no Free rows in `plan_limit_rules`". Wrong once `20270210000000` is on main. Corrected.
3. **Migration ordering claim.** The readiness report (section 10) said "no duplicate versions; trial merge with main is clean". After `main` moved (#431), billing `20270216000000` collided with `notification_approval_separation`. Billing migrations are renumbered to `20270315000000`+ (see `phase4-handover.md`).
4. **Insight glimpse.** Phase 3 listed it as an open owner decision. It is now treated as basic (row 1) and needs only your confirmation.

## What customer-facing material claims versus what exists

The catalogue shows these rows as included in VIP and/or Business. They are **not implemented as distinct features** (see `entitlement-audit.md`): Multi-wallet intelligence, Custom analysis periods, Advanced financial automation, Business cash-flow analysis and summaries, and the "Advanced" half of Customer and merchant intelligence. Before billing opens, either build them (specs in `entitlement-audit.md` and `business-cash-flow-spec.md`) or reword or remove those rows. I have not edited the marketing pricing page, because it is a live customer-facing change on a separate project.

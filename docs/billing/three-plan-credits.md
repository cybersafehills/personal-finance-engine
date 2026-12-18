# Three plans and OneLedger Credits (2027 catalogue)

Branch `claude/oneledger-subscription-restructure-dfef7d`. Migration `20270325000000_three_plan_catalogue_and_credits.sql`.
**Everything here is dark.** Deploying it changes nothing a customer sees or pays until the switches below are turned on.

## Owner decisions this implements (18 December 2026)

| Decision | Source |
| --- | --- |
| Sell **Free ($0)**, **Personal ($0.99/month)**, **Business ($5.99/month)**. VIP is retired from sale. | Master prompt |
| **Unlimited transactions on every plan.** No monthly quota, counter, reset, prompt or refusal tied to transaction counts. Rate limiting, duplicate detection and integrity checks stay. | Owner amendment (supersedes the 100/month rule) |
| Limits apply **per Space**. A new organisation Space needs Business; the 3 existing organisation Spaces are kept as they are. | Q2 |
| **Monthly only.** Weekly, yearly and VIP products stay in App Store Connect but are never submitted. The free week stays on Personal Monthly. | Q3 |
| Advanced insights move to **Personal**; sharing a Space is **Business**. | Q4 |

Nothing else commercial was invented. Credit prices, reward amounts, Personal's PDF allowance and Business's report/AI allowances are **unset** and can only be set by the owner.

## Plan matrix

| | Free | Personal | Business | VIP (legacy, not sold) |
| --- | --- | --- | --- | --- |
| Price (USD list) | $0 | $0.99/month | $5.99/month | existing subscribers keep it |
| Transactions | unlimited | unlimited | unlimited | unlimited |
| Wallets | 1 | unlimited | unlimited | unlimited |
| Monthly budgets | – | unlimited | unlimited | unlimited |
| Categories | standard | + custom | + custom | + custom |
| Reminders | basic | advanced | advanced | advanced |
| Insights (forecast, trends, multi-wallet, custom periods) | – | ✓ | ✓ | ✓ |
| Recurring automation | – | ✓ | ✓ | ✓ |
| CSV export | always free | always free | always free | always free |
| PDF statements | credits | credits (or an allowance, unset) | **included** | credits |
| Specialized reports | credits | credits | allowance (unset) → credits | credits |
| AI assessments | credits | credits | allowance (unset) → credits | credits |
| Shared Space / team | – | – | ✓ (3 people incl. owner) | ✓ |

Grandfathering: limits refuse only **new** creation. A Space that already has more wallets, budgets or custom categories keeps reading, editing, archiving and exporting them. Production today (read-only counts, 18 Dec 2026): 1 Free Space has more than one active wallet, 1 Free Space has an active budget, 1 Space has custom categories. 0 verified subscriptions, so nobody is repriced or cancelled.

## OneLedger Credits

Credits are internal, non-transferable entitlements for OneLedger digital services. They are not money, can't be cashed out, and are never needed to record transactions or export CSV.

**Origins** (`credit_lots.origin`): `promotional` (earned rewards), `referral`, `subscription`, `purchased`, `administrative`. A check constraint makes **purchased credits never expire** (Apple guideline 3.1.1). Rewards may expire.

**Spending order**: soonest-expiring first, purchased last. **Funding order per use**: plan included → monthly allowance → credits.

**Accounting**

- `credit_ledger` is append-only (trigger refuses update/delete, except a cascade when an account is erased). Every lot's `remaining` equals the sum of its ledger rows; the console shows any mismatch.
- `credit_reserve → credit_commit | credit_release`, keyed by `(user, idempotency_key)`. A retry reuses the same hold; a key reused for a different service or Space is refused. A per-person row lock (`credit_accounts`) serialises spending; the harness proves 8 parallel reservations on 25 credits at 10 each give exactly 2 successes.
- Never charged for a failed delivery: web wraps the service in `runWithCredits` (`web/lib/credits/server.ts`), which commits only when the result is delivered and releases on failure or exception. `credit_release_stale()` gives back holds older than an hour.
- Customers can read only their own lots, holds and ledger (RLS + MFA assurance policy). No client can grant credits; grant/award functions are service-role only.

**Rewards** (`credit_reward_rules`): welcome (needs a confirmed email or phone), onboarding_complete, referral_qualified (paid once per friend when the referral **qualifies**, via a trigger on `referral_attributions`), feedback_participation, campaign. All **off with no amount**. Each is idempotent per person and event reference.

**Console** (`platform/app/(console)/revenue/credits`, permission `view_credits` for owner/admin/finance, `manage_credits` for Platform Owner):
overview (master switch, outstanding by origin, 30-day grants and redemptions, open holds, integrity), prices per service, reward rules, a reward watch (≥5 rewards in 7 days), customer lookup with ledger, audited adjustments (reason required, no self-adjustment, repeat-safe) and audited refunds of a committed charge.

## Switches (all off)

| Switch | Where | Effect when on |
| --- | --- | --- |
| `credit_controls.enabled` | database row, service-role only (deliberately not a console button) | the database holds, charges and gives credits |
| `CREDITS_ENABLED` | web env | web asks for quotes, charges statements, shows Settings → Credits |
| `credit_services.enabled` + `credit_cost` | console → Credits → Prices | a service is offered at that price |
| `credit_reward_rules.enabled` + `credits` | console → Credits → Rewards | a reward is given |
| `plan_enforcement_controls.enforce` | database row | wallet/budget/goal/people limits are enforced |
| `FEATURE_GATING_ENABLED` (+ `FEATURE_GATING_ALLOWLIST`) | web env | feature gates (insights, budgets, custom categories) apply |

Turning credits on needs **both** `credit_controls.enabled` and `CREDITS_ENABLED`, plus at least one priced service. Until then statements generate exactly as today.

## Where things live

- Database: `supabase/migrations/20270325000000_three_plan_catalogue_and_credits.sql`; tests `supabase/migrations/tests/three_plan_credits.sh` (66 checks), plus updated plan-limit fixtures and `growth_v2.sh`.
- Shared catalogue: `web/shared/plans.ts` (entitlements, `PUBLIC_PLANS`, USD prices, copy), `web/shared/billing/products.ts` (`saleStatus`, `productsForSale`), `web/shared/billing/trials.ts`, `marketing/src/data/plans.ts` (`FOR_SALE_PLANS`, monthly only, matrix rows).
- Web: `web/shared/credits.ts`, `web/lib/credits/server.ts`, statement charge + cost line + "not bank-issued" disclaimer (`app/reports/statements/actions.ts`, `components/GenerateStatementFlow.tsx`), `app/settings/credits`, `app/settings/billing` (three plans, USD), creation gates in `app/budgets/actions.ts` and `app/categories/actions.ts`.
- Mobile: plan policy, catalogue, paywall/carousel/journey filtered to plans for sale, recommendations.
- Database refuses an intent for a retired product (`product_retired`) via `subscription_product_sale`.

## Not done / needs the owner

1. **App Store Connect (manual):** set Personal Monthly to the $0.99 tier and Business Monthly to $5.99; keep the free week on Personal Monthly only; do not submit the weekly, yearly or VIP products (remove their introductory offers if any were configured). Nothing has been submitted to review.
2. **Prices and amounts:** credit price per service, reward amounts and expiry, Personal's PDF allowance, Business's specialized-report and AI allowances. All unset.
3. **Purchased credits:** no consumable IAP products are defined; "purchased" origin exists but nothing sells credits yet.
4. **Web checkout / IremboPay:** not built; IremboPay's recurring capability is unverified and is not claimed. RWF web prices are unapproved. Google Play billing is not built.
5. **Async and scheduled services:** a queued statement is charged when it is queued (delivery of the queued job is not re-checked). Scheduled daily AI commentary and specialized reports run without a signed-in user and are **not** charged; charging them needs a service-role settle path and an owner decision.
6. **Schedules:** `credit_release_stale()` and `credit_expire_lots()` are not scheduled (pg_cron not installed for them).
7. **Organisation Spaces:** a new organisation Space can be created on Free, but Business features and members stay locked until it holds Business, because plans attach to an existing Space. Confirm this is acceptable.
8. **Marketing site:** pricing pages still show VIP and RWF (pricing is hidden behind `PUBLIC_PRICING_ENABLED`, which is unset). Update before showing prices.
9. **Recurring automation:** the entitlement exists; the feature itself is in open PRs #483/#485.
10. **Existing Free Space with an active budget:** with feature gating on it keeps the budget but cannot create next month's. Decide whether to grandfather it.

## Rollback

See the migration header: drop the credit tables and functions, the referral trigger and the console permissions; restore `create_subscription_intent` from `20270315000200`; drop `subscription_product_sale`; restore the old plan limit rows. No customer data is touched by the forward migration.

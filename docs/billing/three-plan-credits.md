# Three plans and OneLedger Credits (2027 catalogue)

Branch `claude/oneledger-subscription-restructure-dfef7d`. Migration `20270325000000_three_plan_catalogue_and_credits.sql`.
Charging, credits and limits are **dark**: nobody is charged, given credits or refused anything until the switches below are turned on.

### What does change on deploy (no switch)

- **Web, Settings → Billing & Plan:** lists Free, Personal and Business with USD list prices ($0; Personal $0.99/month or $11.99/year; Business $5.99/month or $70/year) instead of the RWF price list, and still says no payment is taken. A saved selection shows its plan and "Monthly" or "Yearly" instead of an RWF price.
- **Web, statement preview:** a line saying a OneLedger statement is not issued by a bank or mobile-money provider.
- **App (next build):** the paywall, plan carousel, get-started and journey offer only Personal and Business, monthly or yearly; a stored VIP or weekly selection reads as Personal or monthly. VIP subscribers still see and manage VIP. Purchases are still off (`subscription_provider_controls`).
- **Free trial rule:** Personal and Business are trial plans (`TRIAL_PLANS`), one free week per customer. The database no longer refuses a Business trial (`apply_verified_subscription_event` re-issued in 20270325000000 without `business_trial_not_allowed`; the once-per-customer trial history is unchanged). VIP trials are still audited by the Apple pipeline.
- **Database:** a purchase intent for a retired product is refused (`product_retired`). Intents are owner-only and providers are off, so nobody can reach this today.
- **Plan copy and entitlement map** (`web/shared/plans.ts`) change wording only: `FEATURE_GATING_ENABLED` is off, and `ENTITLEMENTS_ENABLED` only feeds the billing page's display.

Not changed on deploy: limits (`plan_enforcement_controls.enforce` is off; the app's `canCreate` is not used by any screen and nothing reads `plan_limit_status`), feature gates, credits, rewards, prices in App Store Connect.

## Owner decisions this implements (18 December 2026)

| Decision | Source |
| --- | --- |
| Sell **Free ($0)**, **Personal ($0.99/month)**, **Business ($5.99/month)**. VIP is retired from sale. | Master prompt |
| **Unlimited transactions on every plan.** No monthly quota, counter, reset, prompt or refusal tied to transaction counts. Rate limiting, duplicate detection and integrity checks stay. | Owner amendment (supersedes the 100/month rule) |
| Limits apply **per Space**. A new organisation Space needs Business; the 3 existing organisation Spaces are kept as they are. | Q2 |
| **Monthly and yearly.** Personal $0.99/month or $11.99/year; Business $5.99/month or $70/year. Weekly and VIP products stay in App Store Connect but are never submitted. Every plan gets a free first week, once per customer. Personal yearly ($11.99) is a cent more than 12 months ($11.88), so no "save with yearly" copy for Personal. | Q3, amended by the owner the same day (yearly kept; Personal yearly $11.99; free week on all plans) |
| Advanced insights move to **Personal**; sharing a Space is **Business**. | Q4 |

Nothing else commercial was invented. Credit prices, allowances and reward amounts were proposed in [credit-pricing-proposal.md](credit-pricing-proposal.md) and **approved by the owner on 18 December 2026**; the migration stores them with every service and reward switched off.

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
| PDF statements (5 credits) | credits | 2 a month → credits | **included** | credits |
| Specialized reports (15 credits) | credits | credits | 5 a month → credits | credits |
| AI assessments (20 credits) | credits | credits | 3 a month → credits | credits |
| Shared Space / team | – | – | ✓ (3 people incl. owner) | ✓ |

Grandfathering: limits refuse only **new** creation. A Space that already has more wallets, budgets or custom categories keeps reading, editing, archiving and exporting them. Production today (read-only counts, 18 Dec 2026): 1 Free Space has more than one active wallet, 1 Free Space has an active budget, 1 Space has custom categories. The owner chose **no exemption** for the budget Space: it keeps its budget, and needs Personal to start a new one once gates are on. 0 verified subscriptions, so nobody is repriced or cancelled.

## OneLedger Credits

Credits are internal, non-transferable entitlements for OneLedger digital services. They are not money, can't be cashed out, and are never needed to record transactions or export CSV.

**Origins** (`credit_lots.origin`): `promotional` (earned rewards), `referral`, `subscription`, `purchased`, `administrative`. A check constraint makes **purchased credits never expire** (Apple guideline 3.1.1). Rewards may expire.

**Spending order**: soonest-expiring first, purchased last. **Funding order per use**: plan included → monthly allowance → credits.

**Accounting**

- `credit_ledger` is append-only (trigger refuses update/delete, except a cascade when an account is erased). Every lot's `remaining` equals the sum of its ledger rows; the console shows any mismatch.
- `credit_reserve → credit_commit | credit_release`, keyed by `(user, idempotency_key)`. A retry reuses the same hold; a key reused for a different service or Space is refused. A per-person row lock (`credit_accounts`) serialises spending; the harness proves 8 parallel reservations on 25 credits at 10 each give exactly 2 successes.
- Never charged for a failed delivery: `chargeFor` (`web/lib/credits/run.ts`, unit-tested with a fake database) commits only when the result is delivered and releases on failure or exception. A deduplicated repeat never releases a hold an earlier request opened, and a key whose hold was already given back must start over. Statement creation goes through `createStatementWithCredits` (`web/lib/credits/statements.ts`) from **both** the web action and the app's `POST /api/mobile/statements/generate`. A committed hold cannot be released and a released one cannot be committed (harness). `credit_release_stale()` gives back holds older than an hour.

**Queued statements** (large ones, over `STATEMENT_ASYNC_THRESHOLD`, or `async`) are charged on delivery, not when queued:

1. The request reserves the charge as usual, then marks the hold `awaiting_delivery` (`credit_await_delivery`). From then on the customer cannot release or commit it.
2. After each attempt, the statement-jobs worker reads the statement as stored and calls `credit_settle_delivery` (service role) with the creator and `pdf_statement:<client_token>`. A `ready` statement is charged; a `failed` or deleted one is given back; one still `generating` waits for the next attempt. Settling twice changes nothing.
3. The hourly sweep leaves these holds alone. If no worker settles a hold within 7 days, it is given back.

A worker that can't reach the credit functions logs `credit_settle_failed` and carries on; the hold is then settled on a later attempt or given back after 7 days. So a delivery problem can cost OneLedger a charge but never charges the customer for nothing.
- Customers can read only their own lots, holds and ledger (RLS + MFA assurance policy). No client can grant credits; grant/award functions are service-role only.

**Rewards** (`credit_reward_rules`): welcome (needs a confirmed email or phone), onboarding_complete, referral_qualified (paid once per friend when the referral **qualifies**, via a trigger on `referral_attributions`), feedback_participation, campaign. Approved amounts: welcome 10, onboarding_complete 10 and feedback_participation 5 (each expires after 90 days), referral_qualified 25 (180 days); campaign is set per campaign. All are stored **off**. Each is idempotent per person and event reference.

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
| `LENDER_SUMMARY_ENABLED` | web env | shows the Lender summary (Reports → Lender summary, `POST /api/mobile/lender-summaries`) |
| `AI_ASSESSMENT_ENABLED` | web env | shows "Assess my finances" (Reports → Assess my finances, `/api/mobile/ai-assessments`) |

Turning credits on needs **both** `credit_controls.enabled` and `CREDITS_ENABLED`, plus at least one priced service. Until then statements generate exactly as today.

The Lender summary and the AI assessment exist **only as paid services**. Unlike statements, they never run free: with credits off, the service disabled or no way to pay, they refuse with "This isn't available yet." So each needs its own flag **and** credits on **and** its service enabled in the console.

## Lender summary (specialized report, 15 credits)

A PDF for a loan or rental application, built only from the Space's recorded transactions (never AI, never estimated). The person picks 3, 6 or 12 whole months ending with the last complete month. It shows average monthly income, spending and net cash flow, a month-by-month table, opening and closing balances, and regular income sources. Table `lender_summaries` (migration `20270325000100`) stores every figure; the PDF is drawn from those stored figures, so a download always shows what was paid for and downloading never charges.

Rules printed on the PDF:
- Transfers between the person's own wallets are not income or spending.
- Spending includes provider fees; net = income − spending.
- Averages divide by the number of months; an empty month counts as zero.
- A **regular income source** is money from the same sender (or, with no sender, the same description) in at least two thirds of the months: 2 of 3, 4 of 6, 8 of 12. Its average is its total divided by the months in the period.
- Balances add the last provider-reported balance of every account in the main currency; if any is missing they show "Not available" (always so in household Spaces).
- Only the Space's main currency is counted; other currencies are listed as left out.

## AI assessment (20 credits)

"Assess my finances" writes a short assessment of the last 30 days with the AI model already used for daily-report commentary, from the same sanitized facts and with the same check that rejects invented figures (numbers of 3 or more digits are checked). Only a validated assessment is stored (table `ai_assessments`) and charged; a failed, empty or rejected one is never charged. Repeating a request returns the stored assessment without calling the model again. Copy says it is AI-generated and not financial advice. **Household Spaces are refused for now**: their members see only their own sources, but assessments are readable by every member, so one member's figures would leak to the others.

## Where things live

- Database: `supabase/migrations/20270325000000_three_plan_catalogue_and_credits.sql`; tests `supabase/migrations/tests/three_plan_credits.sh` (80 checks), plus updated plan-limit fixtures and `growth_v2.sh`.
- Shared catalogue: `web/shared/plans.ts` (entitlements, `PUBLIC_PLANS`, USD prices, copy), `web/shared/billing/products.ts` (`saleStatus`, `productsForSale`), `web/shared/billing/trials.ts`, `marketing/src/data/plans.ts` (`FOR_SALE_PLANS`, monthly and yearly, USD prices, matrix rows).
- Web: `web/shared/credits.ts`, `web/lib/credits/server.ts`, statement charge + cost line + "not bank-issued" disclaimer (`app/reports/statements/actions.ts`, `components/GenerateStatementFlow.tsx`), `app/settings/credits`, `app/settings/billing` (three plans, USD), creation gates in `app/budgets/actions.ts` and `app/categories/actions.ts`.
- Mobile: plan policy, catalogue, paywall/carousel/journey filtered to plans for sale, recommendations.
- Database refuses an intent for a retired product (`product_retired`) via `subscription_product_sale`.

## Not done / needs the owner

Credit prices, allowances and rewards: approved 18 December 2026, see [credit-pricing-proposal.md](credit-pricing-proposal.md).

1. **App Store Connect: done 18 December 2026, nothing submitted for review.** Prices use the United States as the base region: Personal Monthly $0.99, Personal Yearly $11.99, Business Monthly $5.99, Business Yearly $70.00. Apple derives the other 174 regions; they differ with currency and local tax (Personal Yearly is CAD 14.99 in Canada and USD 14.99 in Albania, for example). $0.99 is Apple's lowest point, so Personal Monthly is $0.99 everywhere in USD, Rwanda included. All four products have a "Free for the first week" introductory offer in 175 regions, from 18 December 2026 with no end date. Weekly and VIP products were not touched; do not submit them, and do not "Remove from Sale" any product with subscribers (that stops renewals). The products still need review submission with the first app build that sells them.
2. **Prices and amounts: approved and stored, all off.** Turning credits on is a separate owner decision: `credit_controls.enabled` plus `CREDITS_ENABLED`, then each service and reward in the owner console (Revenue → Credits). Allowances have no console setting; changing one needs a migration.
3. **Purchased credits:** no consumable IAP products are defined; "purchased" origin exists but nothing sells credits yet.
4. **Web checkout / IremboPay:** not built; IremboPay's recurring capability is unverified and is not claimed. RWF web prices are unapproved. Google Play billing is not built.
5. **Charged services:** PDF statements, the Lender summary (specialized report) and the AI assessment. Scheduled daily AI commentary, scheduled statements, regeneration and packs still run without a charge. App screens exist for both (More → Documents, shown only when the server turns them on), with the price shown before Confirm via `GET /api/mobile/credits/quote`. Not built yet: household support for the AI assessment. Nothing has run against a real database, AI provider or device; only unit and database tests. Queued statements are handled (see "Queued statements" above).
6. **Schedules:** `credit_release_stale()` and `credit_expire_lots()` are not scheduled (pg_cron not installed for them).
7. **Organisation Spaces:** a new organisation Space can be created on Free, but Business features and members stay locked until it holds Business, because plans attach to an existing Space. Confirm this is acceptable.
8. **Marketing site:** pricing pages still show VIP and RWF (pricing is hidden behind `PUBLIC_PRICING_ENABLED`, which is unset). Update before showing prices.
9. **Recurring automation:** the entitlement exists; the feature itself is in open PRs #483/#485.
10. **Fixed: connector discovery and the wallet limit.** Wallets created by the service role (connector discovery, `apply_connector_discovery`) are never refused by the wallet limit, so discovery cannot fail and lose transactions. Customer requests (web session, the app's `create_supported_wallet`) are still limited. Tested with enforcement on: discovery adds two wallets to a full Free Space; the customer is still refused. **Consequence:** a Free Space can hold more than one wallet when they come from a connected source. Nothing calls `apply_connector_discovery` in the code yet.
11. **No credit UI in the app:** the wallet and the cost line exist on web only. Nothing grants `subscription` credits yet; only the welcome and referral rewards have triggers (onboarding, feedback and campaign rules exist but nothing awards them).
12. **Custom categories gate is web-only:** `upsert_workspace_category` itself does not check the plan, so a direct API call can add one. Add a database check before relying on it.
13. **Organisation Spaces differ from the Q2 answer** (item 7): the answer was "a new organisation Space needs Business"; the build lets it be created and locks Business features until it has Business.
14. **Existing Free Space with an active budget:** with feature gating on it keeps the budget but cannot create next month's. Decide whether to grandfather it.

## Rollback

See the migration header: drop the credit tables and functions, the referral trigger and the console permissions; restore `create_subscription_intent` from `20270315000200`; drop `subscription_product_sale`; restore the old plan limit rows. No customer data is touched by the forward migration.

Migration `20270325000100` (Lender summary and AI assessment tables) rolls back on its own: `drop table public.ai_assessments; drop table public.lender_summaries;`.

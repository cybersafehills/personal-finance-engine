# Three plans and OneLedger Credits (2027 catalogue)

Branch `claude/oneledger-subscription-restructure-dfef7d`. Migrations `20270325000000_three_plan_catalogue_and_credits.sql`, `20270325000100_lender_summaries_and_ai_assessments.sql`, `20270325000200_credit_packs_and_purchases.sql`.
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
| Limits apply **per Space**. The 3 existing organisation Spaces are kept as they are. | Q2 |
| **Organisation Spaces: create-then-lock.** A new organisation Space can be created on Free; Business features and members stay locked until it holds Business. This replaces the Q2 answer ("a new organisation Space needs Business"). No code change: this is how the build already works. | Owner, 19 December 2026 |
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

On 19 December 2026 the owner decided (relayed by the release session) that rewards and referrals go on with this release. See "Turning rewards and referrals on" below: two of the rewards cannot be paid yet.

**Console** (`platform/app/(console)/revenue/credits`, permission `view_credits` for owner/admin/finance, `manage_credits` for Platform Owner):
overview (master switch, outstanding by origin, 30-day grants and redemptions, open holds, integrity), prices per service, reward rules, a reward watch (≥5 rewards in 7 days), customer lookup with ledger, audited adjustments (reason required, no self-adjustment, repeat-safe) and audited refunds of a committed charge.

## Switches, secrets and hand-run steps (all off)

Nothing below is on. Each row says where it lives and what turning it on does. Web env lives in Vercel (production unless stated); database rows are changed with the service role in the Supabase SQL editor (deliberately no console button for master switches).

**Plans (subscriptions through the App Store)** — see `handover.md` and `owner-decisions.md` for the full Apple runbook.

| Switch / secret | Where | Effect when on |
| --- | --- | --- |
| `BILLING_APPLE_ENABLED` | web env | subscription routes answer (`/api/mobile/billing/*`, `/api/billing/apple/notifications`) |
| `APPLE_ROOT_CA_PEM` (Apple Root CA - G3, public) | web env | Apple signatures can be verified; with the flag above the app's config reports `subscriptions: true` |
| `APPLE_APP_APPLE_ID` | web env | required to verify **production** payloads |
| `APPLE_BUNDLE_ID` | web env | defaults to `me.oneledger.app` |
| `BILLING_APPLE_ALLOW_SANDBOX` | web env | accepts sandbox payloads (App Review / TestFlight only) |
| `subscription_provider_controls` (apple): `enabled`, `reconcile_entitlements`, `allow_sandbox` | database | sell, let a verified subscription change the Space's plan, accept sandbox (with `billing_sandbox_spaces`) |
| `plan_enforcement_controls.enforce` | database | wallet/budget/goal/people limits are enforced |
| `FEATURE_GATING_ENABLED` (+ `FEATURE_GATING_ALLOWLIST`) | web env | feature gates (insights, budgets, custom categories) apply |
| App Store Connect | Apple | the four products exist with prices and a free week (done 18 Dec 2026); submit them with the first build that sells them |

**Credits (spending)**

| Switch | Where | Effect when on |
| --- | --- | --- |
| `credit_controls.enabled` | database | the database holds, charges and gives credits |
| `CREDITS_ENABLED` | web env | web asks for quotes, charges statements, shows Settings → Credits; the app's config reports `credits: true`, so More → Documents → **Credits** appears and statements show their price before Generate |
| `credit_services.enabled` + `credit_cost` | console → Credits → Prices | a service is offered at that price (approved: PDF 5, report 15, AI 20) |
| `plan_service_allowances` | migration only | monthly allowances (Personal 2 PDFs; Business PDFs included, 5 reports, 3 AI) |

Turning credits on needs **both** `credit_controls.enabled` and `CREDITS_ENABLED`, plus at least one priced service. Until then statements generate exactly as today (free, no price line in the app).

**Rewards**

| Switch | Where | Effect when on |
| --- | --- | --- |
| `credit_reward_rules.enabled` + `credits` + `expires_days` | console → Credits → Rewards | that reward is given (approved: welcome 10, onboarding 10, referral 25, feedback 5); also needs credits on. Awarding paths: welcome (claim button, web Settings → Credits), onboarding_complete (trigger when setup is completed, web and app), referral (trigger, but see below). **feedback_participation has none** |

### Turning rewards and referrals on

Nothing here has been done. In order, at release:

1. `credit_controls.enabled` (database) and `CREDITS_ENABLED=true` (web env).
2. `activate_credit_sweeps.sql`, once, so expired rewards are removed.
3. Console → Credits → Rewards: switch on welcome (10, 90 days), onboarding_complete (10, 90 days), referral_qualified (25, 180 days) and feedback_participation (5, 90 days). Leave campaign off.
4. For referrals: `REFERRALS_ENABLED=true` (web env); in the console, create a campaign with the reward "OneLedger Credits" and start it (refused while credits or the referral reward are off); then `supabase/scheduling/activate_referral_rewards.sql`, once.

Onboarding reward: only setup completed **after** the rule is on counts. Accounts that had already finished (including every account marked complete on 22 October 2026) get nothing. Unlike welcome, it does not ask for a confirmed email or phone.

**Credits referral campaigns** (owner, 19 December 2026; migration `20270325000400`):

- A qualified friend gives the **inviter** the referral reward; the friend gets nothing extra and nobody gets premium days. Premium-days and no-reward campaigns never pay credits.
- The amount and expiry are fixed when the campaign first starts, so editing the rule later does not change a running offer.
- At most 10 friends per inviter in each campaign (the campaign can set fewer). Friends past the cap still count, unrewarded.
- While credits or the rule are off, friends who have done enough keep waiting; they are not counted unpaid.
- Mobile app builds older than this change read a credits offer as no offer. They need the new build to show it.
- Taking a referral back removes only the unspent part of that reward (credits in an open hold are reported as held), and frees the place.

**Feedback reward:** Console → Credits → look up the customer → "Give feedback reward" with a ticket or survey reference. Once per person per reference, audited, needs `manage_credits`, and staff cannot award themselves.

**Not translated:** the web app and the console are English only. In the mobile app the credits offer's title, message, steps, rules and share message are also in French; the rest of the Invite friends screen is English.

**Paid services**

| Switch / secret | Where | Effect when on |
| --- | --- | --- |
| `LENDER_SUMMARY_ENABLED` | web env | shows the Lender summary (web Reports, app More → Documents, `POST /api/mobile/lender-summaries`) |
| `AI_ASSESSMENT_ENABLED` | web env | shows "Assess my finances" (`/api/mobile/ai-assessments`) |
| `AI_PROVIDER`, `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, `AI_MODEL` | web env | the model the AI assessment uses (the same as daily-report commentary) |
| `FINANCIAL_STATEMENTS_ENABLED` | web env | statements (already live in production) |

The Lender summary and the AI assessment exist **only as paid services**: with credits off, the service disabled or no way to pay, they refuse with "This isn't available yet." Each needs its own flag **and** credits on **and** its service enabled in the console.

**Purchased credits (packs)**

| Switch / secret | Where | Effect when on |
| --- | --- | --- |
| `MOBILE_API_ENABLED` | web env | already on in production; every `/api/mobile/*` route (credits, packs, purchases) answers 404 without it |
| `credit_packs` rows (`provider`, `product_id`, `credits`, `label`, `active`) | database (service role) | a pack exists; only `active` packs are offered or granted. Seeded **inactive**: `me.oneledger.credits.20`, `.50`, `.120` |
| `credit_purchase_controls` (apple / google / irembo): `enabled`, `allow_sandbox` | database | that store may sell packs; sandbox purchases grant credits only with `allow_sandbox` |
| `CREDIT_PURCHASES_APPLE_ENABLED` | web env | `GET /api/mobile/credits/packs`, `POST /api/mobile/credits/apple/transaction`; also opens the App Store notification route for pack refunds. Needs `CREDITS_ENABLED`, `APPLE_ROOT_CA_PEM` and `APPLE_APP_APPLE_ID` (and `BILLING_APPLE_ALLOW_SANDBOX` for sandbox) |
| App Store Connect consumables | Apple | one consumable per pack, same product id, priced $0.99 / $1.99 / $3.99 (USD base). **Not created**: needs the owner's separate yes |
| `CREDIT_PURCHASES_GOOGLE_ENABLED`, `GOOGLE_PLAY_PACKAGE_NAME` (the Expo app's Android package is `me.oneledger.companion`), `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`, `GOOGLE_PLAY_RTDN_AUDIENCE` | web env | prepared only; the route answers 503 `not_configured` until these exist **and** the verifier is written (`web/lib/credits/providers/google-play.ts`, console steps listed there) |
| `CREDIT_PURCHASES_IREMBO_ENABLED`, `IREMBOPAY_API_BASE_URL`, `IREMBOPAY_SECRET_KEY`, `IREMBOPAY_WEBHOOK_SECRET` (names are OneLedger's; final list depends on IremboPay's documentation) | web env | prepared only; 503 `not_configured` until IremboPay's API is known and the gateway is written (`web/lib/credits/providers/irembo-pay.ts`) |

**Sweeps (hand-run SQL)**

| Step | Where | Effect |
| --- | --- | --- |
| `supabase/scheduling/activate_credit_sweeps.sql` | Supabase SQL editor, by hand, once, before credits go on | `credit-hold-release-tick` every 15 min (`credit_release_stale()`), `credit-lot-expiry-tick` daily 02:10 UTC (`credit_expire_lots()`). Undo with `deactivate_credit_sweeps.sql` |
| `supabase/scheduling/activate_statement_workers.sql` | already run in production | the statement-jobs worker settles charges for queued statements |

**App build-time flags (`EXPO_PUBLIC_*`)**

None is needed for credits or plans: the app reads `credits`, `subscriptions`, `lenderSummary`, `aiAssessment` and `statements` from `GET /api/mobile/config` at run time. What matters at build time: `EXPO_PUBLIC_API_BASE_URL` (the server those answers come from), `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_GROWTH_ONBOARDING` / `EXPO_PUBLIC_JOURNEY_ONBOARDING` (on unless `"false"`; they show the plan choice in onboarding). Selling a subscription in the app also needs the product marked `appleRegistration: "registered"` in `web/shared/billing/products.ts` (done for the four 2027 products). **Buy credits needs a new app build**: it uses the native `consumables()` function added to the `OneLedgerStore` module in this branch; older builds show no Buy credits section.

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

## Purchased credits (packs)

Built and dark (migration `20270325000200`; packs seeded inactive by `20270325000300`).

- **Catalogue:** `credit_packs` (provider, store product id, credits, label, active). Three Apple packs, approved 19 December 2026: 20 credits $0.99, 50 credits $1.99, 120 credits $3.99 (revised by the owner, 19 December 2026), so a credit costs about 3 to 5 US cents. All inactive. No RWF price for Apple; francs can be set when IremboPay exists.
- **Apple:** the app lists packs from `GET /api/mobile/credits/packs?provider=apple` (active packs only, and every pack id so unfinished purchases can be re-sent), prices them with StoreKit, and buys with `appAccountToken` = the person's user id. It posts the signed transaction to `POST /api/mobile/credits/apple/transaction` and **finishes it only after a 200**. The server verifies the signature with the subscription verifier, requires the token to be the caller, and calls `credit_purchase_grant`.
- **One grant path for every store:** `credit_purchase_grant(provider, user, product, transaction ref, environment, revoked)`. One `purchased` lot per store transaction (unique on provider + transaction ref), so retries, restores and notifications never grant twice. Refuses while credits or the provider are off, for sandbox unless allowed, for an unknown or inactive pack, and for another person's transaction. A transaction already revoked when it arrives is recorded and never granted.
- **Refunds (approved by the owner, 19 December 2026):** an App Store `REFUND` or `REVOKE` for a pack calls `credit_purchase_refund`. It removes **only the still-unspent part of that purchase's lot** (an `adjust` ledger row, so the lot still reconciles, shown to the person as "Refunded by the store"), records removed / held / spent, and flags the purchase `needs_review`. Credits already spent are not clawed back. Credits of that lot sitting in an open hold are recorded as `refund_held`; if that hold is later given back, they return to the person. A refund that arrives before the purchase is recorded first, so the later submit grants nothing. Refunds are honoured whatever the database switches say, but Apple can only deliver them while the notification route is open (`BILLING_APPLE_ENABLED` or `CREDIT_PURCHASES_APPLE_ENABLED`); keep one of them on once any pack has been sold, or a refund is answered 404 and Apple retries for a limited time only. With only the credits flag on, subscription notifications are acknowledged and ignored (`subscriptions_off`), not left for Apple to retry. Review with `select * from public.credit_purchases where needs_review order by created_at desc;` (no console screen yet).
- **Google Play and IremboPay:** adapters, env checks and routes exist and refuse with `not_configured`. Nothing calls Google or IremboPay. See the two provider files for the exact steps.
- **Tests:** harness `credit_purchases.sh` (39 checks: dark and empty, refusals, idempotency, sandbox, another person, revoked, partial refund, refund before purchase, ledger reconciliation); deno `purchases_test.ts`, `providers_test.ts`; jest `apple-credits.test.ts`, `credits.test.tsx`. Not run against a real App Store, device or database.

## Where things live

- Database: `supabase/migrations/20270325000000_three_plan_catalogue_and_credits.sql`; credits referrals and feedback `…000400`; tests `supabase/migrations/tests/three_plan_credits.sh`, `credit_referrals.sh`, plus updated plan-limit fixtures and `growth_v2.sh`.
- Shared catalogue: `web/shared/plans.ts` (entitlements, `PUBLIC_PLANS`, USD prices, copy), `web/shared/billing/products.ts` (`saleStatus`, `productsForSale`), `web/shared/billing/trials.ts`, `marketing/src/data/plans.ts` (`FOR_SALE_PLANS`, monthly and yearly, USD prices, matrix rows).
- Purchased credits: `web/lib/credits/purchases.ts` (grant path, Apple), `purchase-store.ts`, `providers/google-play.ts`, `providers/irembo-pay.ts`; routes `web/app/api/mobile/credits/{packs,apple/transaction,google/purchase}`, `web/app/api/billing/irembo/credits`; app `oneledger-mobile/src/features/credits/{apple-credits.ts,AppleCreditsSession.tsx,BuyCredits.tsx}`; native `oneledger-mobile/modules/oneledger-store/ios/StoreCore.swift` (`consumables`).
- Credits in the app: `GET /api/mobile/credits` (balance, by origin, expiring, history), screen `oneledger-mobile/src/app/(app)/credits.tsx` (More → Documents → Credits). Statements in the app show the price before Generate (`GET /api/mobile/credits/quote?service=pdf_statement`).
- Schedules: `supabase/scheduling/activate_credit_sweeps.sql`, `deactivate_credit_sweeps.sql`.
- Web: `web/shared/credits.ts`, `web/lib/credits/server.ts`, statement charge + cost line + "not bank-issued" disclaimer (`app/reports/statements/actions.ts`, `components/GenerateStatementFlow.tsx`), `app/settings/credits`, `app/settings/billing` (three plans, USD), creation gates in `app/budgets/actions.ts` and `app/categories/actions.ts`.
- Mobile: plan policy, catalogue, paywall/carousel/journey filtered to plans for sale, recommendations.
- Database refuses an intent for a retired product (`product_retired`) via `subscription_product_sale`.

## Built on this branch

- Plans: the three-plan catalogue, retired products, free week on every plan, per-Space limits (dark).
- Credits: ledger, reserve/commit/release, allowances, rewards framework, console (dark).
- Charged services: PDF statements (web and app), the Lender summary and the AI assessment (web and app screens, price before Confirm). The app's statement flow shows the price before Generate while credits are on.
- Credits in the app: More → Documents → Credits with balance, purchased (never expire) apart from rewards and their expiry dates, prices and history (hidden unless `CREDITS_ENABLED`).
- Sweeps: hand-run SQL to schedule `credit_release_stale()` and `credit_expire_lots()`.
- Purchased credits through Apple (consumables), with refunds; Google Play and IremboPay prepared and refusing.

## Open owner decisions

1. **Creating the three consumables in App Store Connect.**
2. **RWF pack prices**, when IremboPay exists.
3. **Check the new pack prices against cost.** An AI assessment (20 credits) now sells for $0.66 to $0.99 before Apple's commission; compare that with what one model call costs.
4. **Pack value against Business.** 120 credits for $3.99 buys almost what Business includes in a month (5 reports and 3 assessments are 135 credits) for less than the $5.99 plan.

## Not done

1. **App Store Connect: done 18 December 2026, nothing submitted for review.** Prices use the United States as the base region: Personal Monthly $0.99, Personal Yearly $11.99, Business Monthly $5.99, Business Yearly $70.00. Apple derives the other 174 regions; they differ with currency and local tax (Personal Yearly is CAD 14.99 in Canada and USD 14.99 in Albania, for example). $0.99 is Apple's lowest point, so Personal Monthly is $0.99 everywhere in USD, Rwanda included. All four products have a "Free for the first week" introductory offer in 175 regions, from 18 December 2026 with no end date. Weekly and VIP products were not touched; do not submit them, and do not "Remove from Sale" any product with subscribers (that stops renewals). The products still need review submission with the first app build that sells them. **No consumable (credit pack) products exist.**
2. **Buy credits needs a new app build** (native `consumables()`); it has run only in unit tests with the store mocked. The Swift change has not been compiled here.
3. **Google Play billing and IremboPay:** prepared only. Google needs a Play merchant account, products, a service account and the verifier (TODO in `google-play.ts`); IremboPay needs merchant approval and API documentation (TODO in `irembo-pay.ts`). IremboPay's recurring capability is unverified and is not claimed. RWF web prices are unapproved.
4. **Unpaid runs:** scheduled daily AI commentary, scheduled statements, regeneration and packs still run without a charge. AI assessment refuses household Spaces for now. Nothing has run against a real database, AI provider or device; only unit and database tests.
5. **Rewards:** nothing grants `subscription` credits, and nothing awards the campaign rule. Welcome, onboarding, referral and feedback rewards have awarding paths; all are off.
6. **Marketing site:** pricing pages still show VIP and RWF (pricing is hidden behind `PUBLIC_PRICING_ENABLED`, which is unset). Update before showing prices.
7. **Recurring automation:** the entitlement exists; the feature itself is in open PRs #483/#485.
8. **Fixed: connector discovery and the wallet limit.** Wallets created by the service role (connector discovery, `apply_connector_discovery`) are never refused by the wallet limit, so discovery cannot fail and lose transactions. Customer requests (web session, the app's `create_supported_wallet`) are still limited. **Consequence:** a Free Space can hold more than one wallet when they come from a connected source.
9. **Custom categories gate is web-only:** `upsert_workspace_category` itself does not check the plan, so a direct API call can add one. Add a database check before relying on it.
10. **Existing Free Space with an active budget:** no exemption (owner, 18 December 2026); with feature gating on it keeps the budget but cannot create next month's.
11. **No console screen for purchased credits** (packs, purchase switches, refunds to review): use SQL with the service role for now.
12. **Typed routes:** the app's `.expo/types/router.d.ts` is generated by Expo and not committed; it gains `/credits` the next time Expo regenerates it.

## Rollback

See the migration header: drop the credit tables and functions and the console permissions (for `…000400`, see its header); restore `create_subscription_intent` from `20270315000200`; drop `subscription_product_sale`; restore the old plan limit rows. No customer data is touched by the forward migration.

Migration `20270325000100` (Lender summary and AI assessment tables) rolls back on its own: `drop table public.ai_assessments; drop table public.lender_summaries;`.

Migration `20270325000200` (credit packs) rolls back on its own while no pack was sold: drop functions `credit_purchase_refund`, `credit_purchase_grant`, `credit_packs_for_sale`, then tables `credit_purchases`, `credit_packs`, `credit_purchase_controls`. Unschedule the sweeps first with `deactivate_credit_sweeps.sql` if they were activated.

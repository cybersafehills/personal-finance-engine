# Plan limits and plan-gated features

Status: built, **dark**. Merging and applying the migration changes nothing for anyone.
Date: 2026-12-15. Prices are untouched. No payment, flag or data change is made by this work.

## Vocabulary (owner decision)

Stored plans stay `free`, `personal_plus`, `household`, `business`. They are read as the website's
tiers (`oneledger-mobile/src/features/plan/policy.ts`): Free has no marketed plan, Personal Plus is
**Personal**, Household is **VIP**, Business is **Business**. No stored row is migrated and no
user-visible tier name is renamed.

## Two independent switches, both off

| Switch | Governs | Where it lives | Today in production |
| --- | --- | --- | --- |
| `plan_enforcement_controls.enforce` | Counts: wallets, budgets, goals, people in a Space | Database row, service-role write | `false` |
| `FEATURE_GATING_ENABLED` (+ optional `FEATURE_GATING_ALLOWLIST`) | Features: forecasting, trend and unusual-payment insights, custom analysis periods | Vercel env var | unset |

`ENTITLEMENTS_ENABLED` is `true` in production but only the billing page's display reads it, so it
limits nobody. It is deliberately **not** reused: wiring feature checks to it would have restricted
every Free workspace on deploy.

## Limits

| | Free | Personal (`personal_plus`) | VIP (`household`) | Business |
| --- | --- | --- | --- | --- |
| Active wallets | 1 | no limit | no limit | no limit |
| Active budgets | 0 (monthly budgets are a Personal feature) | no limit | no limit | no limit |
| Active savings goals | 1 | no limit | no limit | no limit |
| People in a Space (owner included; pending invites count) | 1 | 1 | no limit | 3 |
| Transactions | **no limit** | **no limit** | **no limit** | **no limit** |

"No limit" is a missing rule row. The 2027 catalogue (migration `20270325000000`, owner decisions of
18 December 2026; see `docs/billing/three-plan-credits.md`) set Free to 1 wallet and no budgets and
removed Personal's caps. There is deliberately no transaction limit on any plan: upgrades are for more
wallets, budgeting, advanced management and business features, never for recording more
transactions. Earlier numbers (Free 2/2/1, Personal 5/5/3) were approved on 2026-12-10 (PR #400) and
are superseded. Business counts the owner (approved 2026-12-09). The Free and Personal one-person rule is new here: it is how
"Shared Space" is sold as Business only (VIP, which also had it, is no longer sold).

## Behaviour at the limit

- Only **creating** one more is refused (insert, or re-activating an archived wallet, a draft budget
  or an archived goal). Nothing is hidden, deleted or locked. Reading, editing, archiving, export,
  account deletion and security are never behind a plan.
- Over-limit Spaces are **grandfathered**: everything stays and is editable; they just cannot add.
  Archiving or removing frees room and creation resumes. A downgrade destroys nothing.
- Counted atomically: each check locks the Space's plan row, so simultaneous creates serialise
  (tested with 8 parallel wallet and goal inserts, 6 budget activations, 6 invites).
- System writes (no signed-in user, e.g. connection setup by a service role) are never refused.

## One typed error

Database: SQLSTATE `23514`, message `plan_limit_reached:<wallets|budgets|goals|members>`, hint
`limit=<n>;plan=<tier>`. `web/shared/plan-limits.ts` parses it for web and app:
"Your plan includes up to 2 wallets. Everything you already have stays available." The pointer to
Plan & billing is added on web, and in the app only while `plansVisible()` (= `billingAvailable()`)
is true. Mobile creates are queued and retried, so the refusal is its own final outcome there, never
"unconfirmed". `plan_limit_status(workspace)` returns limit, used, over and can_create per kind for
members of a Space.

## Plan-gated features (server side, web routes)

2027 catalogue: the insight features below are Personal and up again (forecasting had briefly been VIP
and Business only). Monthly budgets (`monthly_budgets`, web budget creation) and custom categories
(`custom_categories`, adding a Space category) are Personal features, refused only at creation. All of
these follow `FEATURE_GATING_ENABLED`, which is off.

| Website row | Entitlement | Enforced at |
| --- | --- | --- |
| Cash-flow forecasting | `cash_flow_forecast` | Home/Inbox/forecast page and glimpse (via `getIntelligenceInsights`), `GET /api/mobile/insights/forecast` (403 `plan_feature_unavailable`) |
| Trend analysis and unusual-transaction insights | `trend_insights` | `getIntelligenceInsights` (web Home, `/api/mobile/insights/intelligence`) |
| Custom analysis periods | `custom_analysis_periods` | Web `/insights` pages (custom dates fall back to this month); the app's Insights routes when it sends `period=custom` (403 `plan_custom_period_unavailable`) |
| Multi-wallet intelligence | `multi_wallet_insights` | `/insights/wallets`, `GET /api/mobile/insights/wallets` |
| Business cash-flow analysis | `business_cash_flow` | `/insights/business`, `GET /api/mobile/insights/business` (organisation Spaces only; the CSV export is never gated) |
| Shared Space | people limit above | database |

These hide an analysis, never the ledger beneath it.

## Customer-facing claims

True once the switches are on: 1 wallet and no monthly budgets on Free; unlimited wallets, budgets and
goals on Personal; unlimited transactions on every plan; up to 3 authorised
users on Business (counting the owner); forecasting, trend and unusual-payment insights, custom
analysis periods on Personal and up; Shared Space on Business (and legacy VIP).

**Still not enforced (listing text is ahead of the product):**

- *Advanced financial automation* and *Customer and merchant intelligence*: no longer listed (2026-12-16). See `docs/future-work/plan-features-later.md`.
- *Corrected 2026-12-16:* the listing no longer claims a Basic/Advanced split for recurring tracking,
  spending analysis, merchant intelligence, reports, exports or payments; role-based access is VIP and
  Business; the business workspace and business wallets rows are gone, because anyone can create an
  organization Space (a plan belongs to a Space, not a person). To sell any of these, build it first.
- Wallets created by service-role connection setup bypass the wallet allowance by design.
- Existing Free users keep forecasting and insights until `FEATURE_GATING_ENABLED` is turned on; that
  is an owner decision (it removes something Free users have today).

## Rollout and rollback

1. Merge (migration `20270307000000` applies after green CI; additive, dark).
2. Read `plan_limit_status` / the over-limit counts below with the switches still off.
3. Owner decides: set `plan_enforcement_controls.enforce = true` (service role) and, separately,
   `FEATURE_GATING_ENABLED=true`. Neither is done by this work. Turn off to roll back instantly.
4. Schema rollback: see the header of the migration (drop `plan_limit_status`, `plan_limit_used`,
   restore the two prior function bodies, delete the two new `members` rule rows).

Production on 2026-12-15 (counts only): 31 workspaces, all `free`; 17 active wallets; the most
active wallets in one workspace is 2, the most active budgets 1, no active goals. Nobody is over a
Free limit today. One Space has two people (the existing two-member test household) and no invites are pending, so the
one-person rule would grandfather exactly that Space and refuse nothing today.

## Free access from the Platform Console

The Platform Owner can give a Space a paid plan at no charge: Console, Customers, a customer, "Free
premium access" (`platform_access_grants`, migration `20270316000000`). It is an override, not billing:

- The stored plan is never changed. `workspace_effective_plan()` returns the higher of the stored plan
  and the grant, and limits, web and app read that (`get_space_plan`). Read new plan checks from there,
  never from `workspace_plans` directly.
- Store renewals, refunds and expiry cannot end a grant, and a grant cannot stop a store charging.
- A Space is not sold a plan it already has for free (trigger on `subscription_purchase_intents`).
- Plan and revenue counts read the stored plan, so granted Spaces are never counted as paying.
- Access ends by itself at the end date. Customers are not sent a reminder before that.

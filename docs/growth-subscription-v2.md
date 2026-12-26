# Growth & Subscription Experience V2.0: implementation ledger and status

> Current status, 11 December 2026: PR #394 is merged and its migrations are already
> installed on the hosted project; enforcement remains off. The source report below is
> the historical 9 December checkpoint, not a deployment ledger. The original
> `20270208000000` personalization migration was renumbered to `20270209000000`.
> See `growth-v2-reconciliation.md` and `growth-v2-implementation-report.md` for the
> subsequent local continuation. No continuation migrations have been deployed.

Historical checkpoint date: 2026-12-09. Original branch `claude/oneledger-growth-subscription-v2-0951dd`.
Statements about uncommitted work and unapplied migrations in this checkpoint were superseded by PR #394 and the 11 December audit.

This slice builds the part of the assignment that can be built and verified without external
accounts or product-owner decisions: a typed, versioned first-run flow behind a build flag,
a deterministic plan recommendation, validated marketing handoff, protected local progress,
a redaction-first funnel event schema, and an additive migration for the answers.
Everything else is listed under **Blocked** and **Awaiting decision**. It is not stubbed.

## What was found (verified in the repo on 2026-12-09)

| Area | Finding |
| --- | --- |
| Catalogue | `marketing/src/data/plans.ts` already holds the eight approved products at the approved prices; Business is not sold weekly; yearly = 12 × monthly. Unchanged. Live `www.oneledger.me/pricing` now shows weekly and the 4,000 price, so the earlier deployed-vs-repo mismatch is not reproduced today (observed with a plain fetch; not a deploy check). |
| Native sign-up | `src/app/sign-up.tsx`, `verify-email.tsx` exist, but Welcome sent "Create account" to the web. Fixed. |
| Trial | UI exists behind `EXPO_PUBLIC_TRIAL_PAYWALL`. `features/plan/billing.ts` still returns "not available". `trialEligible` is a client-side check and is **not** authoritative. Unchanged. |
| Entitlements | `workspace_plans.plan` is `free / personal_plus / household / business`. Commercial ids are `personal / vip / business`. No mapping exists, and none was added. |
| Plan limits | Per `docs/first-release-planned-features.md` §C, limits (5 wallets, 5 budgets, 3 goals, 3 users) are not enforced server-side. Still true. Advertising them is an open product risk. |
| Existing questions | `setup.tsx` + the four onboarding RPCs own name, country, language, currency, time zone, intent and tracking. Reused, not duplicated. |
| Analytics | No provider is wired anywhere. `trackGrowth` follows the existing redact-first pattern with no sink. |
| Notifications | #391 already provides trial/subscription notices, quiet hours and caps, dark. Not duplicated. |

## What was built

All under `oneledger-mobile/src/features/growth/` unless noted. On unless a build sets
`EXPO_PUBLIC_GROWTH_ONBOARDING=false`. The flag is a build convenience, never an access control.

- **`flow.ts`**: 12 stable step ids, `FLOW_VERSION = 1`, answer vocabularies (ids, never text), conditional
  visibility as plain data, `nextStep`/`previousStep`/`resumeStep`, `sanitizeAnswers`, `reconcileAnswers`.
  The six intents map onto the three the database accepts (`dbIntent`).
  Deliberate differences from the written order: welcome and value are the existing welcome pages, so the flow opens at
  intent; the personalised preview and summary come **before** account creation (they need only the answers); the
  language/currency/time-zone step is the existing `setup.tsx`, shown after verification.
- **`recommendation.ts`**: deterministic. Business intent → Business; household or shared-finance → VIP; forecasting goal →
  VIP; "several wallets" intent → VIP; otherwise Personal. `resolveSelection` precedence: explicit choice → validated
  marketing selection → recommendation. A chosen plan is never silently replaced; the suggestion is shown as a note.
  Interval defaults to monthly, is kept across plans, and Business weekly falls back to monthly.
- **`attribution.ts`**: `parseHandoff` validates `plan`/`interval` against the catalogue and keeps `utm_*`/`ref` only as short safe tokens. The
  URL states intent; it never supplies a price or grants anything. First touch is preserved.
- **`draft.ts`**: pre-account answers in the device secret store (ids, plan choice, attribution; no passwords, codes, sessions or
  payment data). 30-day expiry, 4 KB cap, hostile or corrupt content rejected, older flow versions keep understood answers and
  recompute the step. Cleared on sign-out (`SessionProvider.signOut`).
- **`apply.ts`** + `SetupGate`: after sign-in, a draft is **discarded** for anyone whose setup is already complete (existing users
  never re-enter the flow and their local answers are never merged); a new account saves it through one server-validated call
  and deletes it on success.
- **`analytics.ts`**: closed event list and prop allow-list; unknown events/props are dropped; one send per event id; never throws.
  UI events describe what was shown or chosen only. Purchase, trial and activation events come from the database: `first_transaction_recorded`, `trial_started` and `subscription_started` (migration `20270421000100`). They are not in `record_growth_events`, so an app cannot send them.
- **`src/app/get-started.tsx`**: the question screens, personalised preview, summary with recommendation reason, plan/interval
  change and list price. States plainly that checkout is unavailable and nothing is charged. Reads `?plan=&interval=&utm_*` from
  an app link.
- **Welcome → native sign-up** (not flagged): `pending-sign-up.ts`, `welcome.tsx`, `sign-in.tsx`. With the flag on it opens
  `/get-started` first.
- **Migration `20270208000000_onboarding_personalization.sql`** (written, **not applied**): one RLS table (own-row select only) and
  `save_onboarding_personalization`, which validates every key and value and keeps first-touch attribution. Table tripwire in
  `run_migration_tests.sh` bumped 174 → 175.

## Blocked on something outside the code

| Item | Needs |
| --- | --- |
| iOS / Android in-app purchase, purchase verification, restore | Apple and Google subscription products, store accounts, an approved billing SDK (installed with `npx expo install` against SDK 58) or an approved third-party service (cost and data review) |
| Web billing (IremboPay) | Confirmed merchant approval; whether recurring debit or mandates exist at all. Do not promise auto-renewal until verified |
| Webhooks, lifecycle, reconciliation, refund/revocation | The two items above |
| Server-authoritative trial eligibility and trial end | The two items above plus the trial-policy decision |
| Owner Console growth, catalogue and experiment screens | Product scope; admin RBAC design; real data to show |
| Experiments | A real assignment need and approval. Not built (a flag-only stub would be unverifiable) |
| Post-verification stages in the new flow (personalised paywall, paywall `context`, first-wallet and activation guidance) | Depend on the decisions below; the existing paywall and guides are untouched |
| Turning plan-limit enforcement on | A count of workspaces already over their allowance, and in-app wording for the refusal |

## Awaiting product-owner decision (§25)

1. What access a person has after dismissing the paywall, declining or finishing a trial, cancelling, or expiring. No Free tier was invented and nobody is locked out.
2. Mapping from `free / personal_plus / household` to `personal / vip`. None applied.
3. Trial policy: which plans and intervals, whether Business, per-customer vs per-group, cross-platform rules, whether web trials need authorisation.
4. Subscription ownership across individual, personal, household and business Spaces.
5. Taxes, fees, refunds, grace periods, proration, upgrade/downgrade timing, manual vs automatic renewal.
6. Whether Personal's advertised limits are to be enforced, and when.

## Decisions taken (owner said: proceed as recommended, 2026-12-09)

These are recommendations adopted by delegation. Items 1-4 and 6 are policy only; item 5 still needs legal/finance wording before anything is published.

1. **Access.** Dismissing the paywall or ending a trial/subscription never locks anyone out. Records, export, security and account deletion stay available; only creating past a plan's allowance is refused. No new Free tier is advertised.
2. **Legacy tiers.** Read as `personal_plus`→Personal, `household`→VIP, `business`→Business, `free`→no commercial plan. A reading for display and limits only (`features/plan/policy.ts`); no stored plan is migrated.
3. **Trials.** Personal and VIP, any interval the store allows; none on Business; one per customer, enforced by the store and server (not the client check).
4. **Ownership.** A subscription belongs to one Space and is bought by its owner; members cannot change billing; other Spaces are unaffected.
5. **Terms.** Not decided. Tax, refund, grace, proration and renewal wording must come from legal/finance and the store/provider rules.
6. **Limits.** To be enforced at creation only, server-side. Written as `canCreate` and tested, but **not wired**: enforcing in the database changes live behaviour for existing Free and Personal-Plus accounts and needs its own migration, a backfill review and a flag.

## Decisions approved (owner, 2026-12-10)

- **Free allowances:** 2 active wallets, 2 active budgets, 1 active goal (`20270210000000_free_plan_limit_rules.sql`). Enforcement is still off. Before turning it on, count the existing Free workspaces above these numbers: they keep everything but cannot add more.
- **Business 3 users:** the owner is one of the 3. Recorded in `policy.ts` only; member invitations are not limited server-side yet.
- **Trials:** Personal and VIP only, once per customer (unchanged).
- **Terms:** placeholders, to be supplied by legal/finance before anything is published: tax `TBD`, refunds `TBD`, grace period `TBD`, proration `TBD`, renewal `TBD`.
- **Store and IremboPay:** still blocked until the accounts and merchant approval exist.

## Verification (this branch)

See the final report for exact counts. Not verified: any behaviour on a real device or simulator, screen reader output, large-text
layout, the migration on production data, or any billing provider. The `get-started` screen was rendered and driven in a Jest
component test only.

## Release and rollback

1. Merge with the flag off. Behaviour change in that state: Welcome "Create account" now opens in-app sign-up instead of the website.
2. Apply the migration after the harness is green on merged `main`. It is additive; `drop table public.onboarding_personalization` and
   `drop function public.save_onboarding_personalization` reverse it. Until applied, drafts simply stay on the phone and expire.
3. On by default in every build. Roll back by building with `EXPO_PUBLIC_GROWTH_ONBOARDING=false`. No purchase or
   entitlement depends on it.
4. Do not enable trials or any billing until the blocked items are resolved.

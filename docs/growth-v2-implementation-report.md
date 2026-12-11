# Growth V2 local implementation report

Date: 11 December 2026 (Africa/Kigali). Branch: `codex/growth-v2-completion`.

## Scope and release state

The owner authorized implementation after the audit, required reuse/reconciliation first,
and prohibited deployment and live billing. The owner subsequently selected **keep provider
integration disabled**. This continuation therefore implements the independent growth flow
and disabled server verification foundations. It does not install a purchase SDK, configure
store products, publish commercial terms, activate experiments or enable paid access.

The original checkout at `/Users/yvesdolton/Projects/personal-finance-engine` is preserved.
Work lives in the separate attached checkout under `.codex/worktrees/growth-v2-completion/`.
Reconciled prior work and excluded conflicts are recorded in `growth-v2-reconciliation.md`.
No remote PR was merged: merging main can trigger production database deployment.

## Implemented continuation

- Reused PR #400's Free 2/2/1 allowance migration and owner-inclusive Business limit policy.
  Corrected the unused VIP member helper to avoid inventing a one-person household limit.
- Shared the existing flow and attribution contracts between native and web; native imports
  remain compatible through re-exports. Kept the eight-product commercial catalog authoritative.
- Fixed interrupted signup/verification resumption and Back-navigation placeholders.
  Serialized draft writes and waited for persistence before entering signup.
- Preserved selected plan, interval, explicit/marketing/recommended provenance, first touch,
  and optional measurement consent through registration. SQL validates exact answer vocabulary
  and requires the expected authenticated user, protecting against mid-request account switches.
- Reused legacy setup's intent RPC and timestamp invariant rather than duplicating its model.
  Setup can skip the duplicate intent question. Existing verification/MFA/session gates remain.
- Connected saved selections to the existing native paywall. Onboarding dismissal is recorded
  per account, remains available without a paid plan, and resumes explicitly chosen platform
  tracking setup through a fixed allowlist. Deliberate plan changes persist as interest only.
- Guarded trial offers by product policy and billing readiness, so a UI flag alone cannot offer
  Business a trial or enable a provider. Removed unverified renewal promises from plan selection.
  Existing trial illustration components remain inaccessible with the disabled provider adapter.
- Preserved validated marketing interest through existing web signup/email confirmation using
  untrusted metadata as intent only, revalidated server-side. No metadata grants entitlements.
  Existing completed accounts are not overwritten. Web billing now displays the shared catalog
  and saved selection alongside actual stored access, with checkout clearly unavailable.
- Added native preference review/edit and consent withdrawal; included personalization in the
  existing account export. Existing Auth-user cascade covers deletion.
- Added Home activation suggestions based on real wallet/transaction/budget/goal counts,
  suppressing completed tasks and failed reads. Existing wallet screens and short guides are reused.
- Connected optional first-party telemetry: bounded local pre-account queue, account-bound
  durable retry queues using the existing chunked secure-storage adapter, server allowlist, expected-user check, consent locking, dedupe and withdrawal
  deletion. No financial amounts, raw messages, credentials, device fingerprint or third-party SDK.
- Added aggregate growth event/selection reach and consenting cohorts to the authorized console.
  It defines seven-day completion/paywall reach and mature D1/D7/D30 app-open denominators,
  labels server-receipt observation windows and does not infer paid conversion or financial activity.
- Added a deliberately narrow presentation experiment: only the paywall introduction can vary.
  Drafting, different-administrator approval, stable per-user/version assignment, exposure labels,
  audit, stop and rollback are implemented. No experiment row is seeded active. Commercial,
  entitlement, security, trial and legal configuration cannot be changed through this surface.
- Extended that same approval/version boundary to known optional-question permutations.
  Required stages and answer vocabularies stay typed application code. Public configuration is
  a read-only, cacheable ID/order snapshot behind `GROWTH_CONFIGURATION_ENABLED` (off by default).
  New flows can use an approved order; interrupted drafts retain their original snapshot.
- Added Business member and pending-invitation capacity guards under the existing **off**
  enforcement control; owner plus two seats, with active-membership recheck at redemption.
- Reconciled the old PR #309 billing design into a disabled provider-verification boundary that
  uses existing product IDs, not its obsolete duplicate prices. Includes owner-authorized intent,
  service-only verified-event processing, provider subscription ownership, idempotency,
  out-of-order suppression, customer trial history, revocation and verified-end-date expiry.
  Processing and entitlement reconciliation are separately disabled per provider.
- Added a read-only, aggregate subscription-operations console surface. It shows readiness and
  verified states, never claims collected revenue or accepts manual paid grants.

## Migrations and compatibility

Local, unapplied continuation files (all after the already installed #394 migrations):

1. `20270210000000_free_plan_limit_rules.sql` — reused from open PR #400.
2. `20270211000000_growth_v2_continuity.sql` — additive profile columns, consented events,
   own-user RPCs, aggregate read, stricter validation and disabled Business seat guards.
3. `20270211000100_subscription_verification_boundary.sql` — disabled provider controls,
   purchase intents, verified snapshots/event history/customer trial history and restricted RPCs.
4. `20270211000200_growth_presentation_governance.sql` — no active experiment; role-checked,
   audited, four-eyes presentation drafting/approval and stable assignment.
5. `20270211000300_growth_flow_and_cohorts.sql` — governed known question permutations and
   consenting cohort/completion/app-open retention reports with mature denominators.

New migrations were generated with the installed Supabase CLI and then ordered after the
repository's existing future-dated migration sequence. Applied historical migrations were not edited.
Legacy stored tier IDs, existing financial records and legacy feature entitlements are preserved.
Provider status is not a payment ledger, settlement record, tax invoice or revenue metric.

## Verification

Before the final review refinements:

- Full mobile Jest: **234 suites / 2,125 tests passed**.
- Disposable PG17 harness: **1,634 checks passed, zero failures**, including account-switch
  denial, exact vocabulary, consent withdrawal, replay, stale events, cross-tenant status reads,
  trial reuse, revocation, concurrent wallet capacity, Business invitation capacity and experiment
  role/MFA/four-eyes/assignment/rollback checks.
- Mobile, web and console typechecks and targeted lint passed.
- Console unit suite: **23 tests passed**.
- Marketing pricing/store-link tests passed; marketing typecheck was run separately.
- Expo web export bundled successfully to `/tmp/oneledger-growth-v2-web-preview`.

Final verification after review refinements is recorded below. Temporary logs
are under `/tmp/growth-v2-*`. These results are local; there was no production mutation,
provider sandbox, real device, new simulator run or complete browser purchase test.

### Final review evidence

- Growth-only PR verification after excluding the copied session-privacy/iOS/web edits:
  **236 suites / 2,134 tests passed**, zero failures, 47.406 seconds.
  Mobile typecheck and full lint both passed. `/tmp/growth-v2-pr-mobile.log`.
  The earlier 237-suite count below included the separately preserved session-privacy test.

- Final full mobile regression: **237 suites / 2,135 tests passed**,
  zero failures, 51.372 seconds. `/tmp/growth-v2-mobile-final.log`.
- Database: **1,638 passed / 0 failed** on the final migration chain, including consent-row
  locking, concurrent wallet requests, ordering validation and mature cohort denominators.
  `/tmp/growth-v2-database-final.log`.
- Mobile static checks: typecheck and targeted ESLint exit 0 after the final account-bound
  profile guard, checkbox semantics and tracking-continuation changes.
- Web and console: typecheck and targeted lint exit 0. Marketing Astro check: 44 files,
  zero errors/warnings/hints. Pricing/store-link tests passed; console's 23 unit tests passed.
- The final changed-path test run passed **8 suites / 50 tests**, including stale preferences
  after account switching, stable retry IDs, consent withdrawal and the actual saved-selection
  paywall. `/tmp/growth-v2-final-changed-tests.log`.
- Local headless Chrome, isolated profile, 375×667 viewport, reduced motion: completed
  questionnaire, preserved Personal weekly despite Household answers, reached signup, then
  reopened the saved account step and found the real email/password form. **No browser errors.**
  `/tmp/growth-v2-browser-result.json`; screenshots under `/tmp/growth-v2-*-small.png`.
  This uses the native app's web preview with local storage; it is not native-device evidence.
- Default and internal-onboarding Expo web exports both bundled successfully. The internal
  build used `EXPO_PUBLIC_GROWTH_ONBOARDING=true` only in that local export process, with no
  provider integration or production settings enabled. The installed binary remains unverified.
- Screen inspection found legible small-screen question/summary content; actual role checks
  now distinguish checkboxes for multi-selection and consent from single-choice radios.
- `git diff --check` passed. The original dirty checkout remains untouched. The growth changes are prepared for a committed draft review branch. Unrelated preserved
  local edits and PR #404 are excluded; their original checkout remains untouched.
- Branch-specific Vercel configuration disables automatic deployments for this review branch.
  No migration application, deployment, merge or billing activation is authorized by this PR.

## Acceptance-criterion continuation map

| Criteria | Result in this continuation | Remaining acceptance boundary |
|---|---|---|
| AC01–03 onboarding, resume, registration | Fixed native routing defects; persisted selection through auth; local browser and component tests | Full authenticated new-user journey on iOS/Android and web across email interruption |
| AC04 existing users | Discards unrelated completed-user drafts; expected-user checks; no stored tier rewrite | Staging account-switch/device acceptance |
| AC05–06 personalization/recommendations | Saved answers, review/edit, Home next actions and explicit-choice preservation | Broader dashboard personalization and measured recommendation outcomes |
| AC07–08 catalog/marketing | Shared eight-product catalog; validated web handoff; commercial display mapping | Store-localized offers and release availability review |
| AC09 reusable paywall | Existing paywall reused with validated contexts and tracking continuation | New contextual entry points need their own triggering product flows |
| AC10–12 trials/billing/lifecycle | Disabled provider boundary, policy guard, replay/order/ownership/trial/revocation/expiry tests | Real verified provider adapter and sandbox acceptance, explicitly left disabled |
| AC13–14 ownership/isolation | No financial deletion; own-user profile/RPC and tenant-isolated status tests | Cross-platform provider ownership/restore acceptance |
| AC15–16 activation/guidance | Real-record-based suggestions; preserves existing wallet screens and short guides | Native usability and authenticated first-wallet/transaction journey |
| AC17 engagement | Reuses existing preferences, privacy, caps, quiet hours and installed engine | Provider notice producers, approved cadence and delivery acceptance |
| AC18 measurement | Optional consented collector, chunked durable queues, schema, dedupe, withdrawal, seven-day completion and mature D1/D7/D30 app-open cohorts | Production observation windows and paid conversion require actual opted-in activity/provider events |
| AC19 experimentation | Curated introduction and approved optional-question ordering, stable assignment/snapshots, four-eyes approval, audit and rollback | Commercial experiments and arbitrary executable configuration remain prohibited |
| AC20 administration | Existing RBAC/audit reused for growth, presentation governance and subscription readiness | Provider-specific operational runbooks and broader growth reporting |
| AC21 accessibility | Checkbox/radio semantics, small-screen/reduced-motion preview, existing responsive paywall tests | Physical screen readers, unrestricted large text and device matrix |
| AC22–23 reliability/regression | Auth interruption, queue, concurrent capacity, full mobile/database checks | Native network outage and real provider failure matrix |
| AC24–25 operations/transparency | Reconciled source/hosted state, flags/migrations/rollback, exact local evidence | Separate release authorization and staging acceptance |

## Remaining boundaries and release blockers

- Provider integration stays disabled by explicit owner instruction. Real StoreKit/Play/Irembo
  verification, localized store offers, purchase/restore flows, signed notification handling and
  sandbox acceptance require a selected provider and configured accounts/products. The service-only
  verification RPC must only be called by an adapter that has verified canonical provider state;
  it is not itself a signature verifier or a public webhook endpoint.
- Taxes, fees, refunds, proration, renewal/grace terms and store disclosures remain unapproved.
  No unapproved promises were published. Staff-run refund/payment screens from PR #309 were not
  blindly imported, because their prices and payment assumptions conflict with current scope.
- Remote optional-question ordering and paywall introduction publication are implemented through
  the governed version boundary. Adding new questions/options or changing required/auth stages
  still requires a reviewed app release; remote configuration cannot execute rules or change
  commercial/security policy. This is the initial validated configuration mechanism, not a rule language.
- The console reports measured reach, selection interest, seven-day completion and D1/D7/D30
  app-open cohorts. Production retention needs mature observations. Full acquisition attribution
  across app installation, subscription churn and paid conversion require distribution/provider
  events. No benchmark or conversion is invented.
- Existing notification preferences/caps/quiet hours/experiments and installed cron are reused,
  not recreated. Billing notice producers remain disconnected while billing is disabled; the existing
  7/3/1 reminder schedule has not been silently replaced with an approved new commercial cadence.
- Advertised advanced product benefits still require a release availability review against enabled
  environments. This growth continuation does not pretend to complete every broader reporting,
  automation, household or business feature referenced by the commercial catalog.
- Real-device accessibility, unrestricted large text, native navigation interruption, store testing,
  web registration across browsers and staging rollout remain acceptance checks. Existing readiness
  audit evidence is preserved and has not been re-certified as Growth V2 acceptance.

## Release and rollback (instructions only)

Do not merge to a deploying branch or run `supabase db push` as part of this task.
When a release is separately authorized, first reconcile the hosted migration history, review
the additive chain and existing over-limit workspaces, then apply migrations with all provider,
experiment and plan-enforcement controls off. Build/internal-test growth onboarding separately.

Keep `EXPO_PUBLIC_TRIAL_PAYWALL` off, all `subscription_provider_controls.enabled` and
`reconcile_entitlements` false, and `plan_enforcement_controls.enforce` false. No expiry cron
is installed by the new migration. Keep presentation experiments inactive until their independent
review and activation. Keep `GROWTH_CONFIGURATION_ENABLED` off until migrations and internal
configuration acceptance are verified; it publishes only the active optional-order snapshot.
Stopping a version returns new flows to default ordering; existing drafts retain their saved order.
Never claim a screen-view event is a purchase or financial activation.

Rollback the application/build flag and stop the presentation configuration first. Retain additive
profile/event data and migration history; do not drop tables containing production data. A future
billing rollback must stop provider processing/reconciliation and inspect pending provider events
before replay. These steps were documented, not executed.

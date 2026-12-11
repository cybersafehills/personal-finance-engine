# OneLedger Growth & Subscription V2 — verified status audit

Audit date: 11 December 2026, Africa/Kigali. Requested scope: investigate first, including uncommitted work; wait for the owner before implementation.

## Outcome

**A substantial reusable foundation exists, but the complete Growth V2 experience is not finished or commercially operational.** The foundation is already merged, its database migrations are already applied to the hosted project, and the public pricing page is current. Onboarding-to-paywall integration, sustained personalization, operational billing/trials, lifecycle reconciliation, funnel measurement, and growth administration remain incomplete.

“Not shipped” needs to be separated into source merged, database applied, feature enabled, native build distributed, and commercial service operational. These are different states here. Do not restart this assignment from zero.

This audit changed no application code, migrations, flags, hosted configuration, financial records or Git history. This report is the only repository file authored by the audit. Temporary diagnostic tests and a disposable database were created outside the repository. Existing work was preserved.

## 1. Baseline and evidence boundaries

- Working directory: `/Users/yvesdolton/Projects/personal-finance-engine`.
- Active branch: `feat/oneledger-brand-colour-system`.
- HEAD: `9f4dc20a5335c7303f19d24332bde338db25bc2e`.
- Local `origin/main`: `ec486fb6fd6eb514cc47703d0042b91d679c0c41`. The active branch contains this baseline plus brand QA/archive work; it is not the original growth worktree.
- [PR #394](https://github.com/cybersafehills/personal-finance-engine/pull/394), Growth onboarding foundation, merged 10 December at 07:01 Kigali time. Merge commit `12cfa3919edf387acdd8c1e2c42d09fc5f6b19e8` is present in this checkout and local main history.
- GitHub confirms CI run [48476323023](https://github.com/cybersafehills/personal-finance-engine/actions/runs/48476323023) and Mobile App run [48476323070](https://github.com/cybersafehills/personal-finance-engine/actions/runs/48476323070) succeeded for that merge commit. This is historical CI evidence, separate from this audit's fresh tests.
- Inspected all 17 registered worktrees for dirty status, relevant local/remote branch history, current source, open PRs, the supplied assignment, existing audit documents, and hosted schema/configuration through read-only queries.
- Hosted project: `Personal Finance Engine`, reference `zttxsaiywkfrbdxgzbjd`, PostgreSQL 17. Queried migration history, relevant tables/policies, commercial catalog, controls and scheduler metadata. No customer financial rows or secrets were needed.
- Files appeared/changed during inspection, including session privacy changes. This is a time-bounded audit of a concurrently used workspace, not a frozen release certification.
- No new real-device, simulator, browser interaction, store sandbox, deployment, or complete end-to-end purchase flow was executed in this audit. Existing dated simulator evidence is identified separately below.
- Native distribution status and the actual Growth/Trial flags embedded in an installed or distributed binary were not established. Code defaults are off; that alone does not establish every previously built binary's values.

## 2. Release state, double checked

| Layer | Verified state | Evidence and implication |
|---|---|---|
| Growth source | Merged | PR #394 and local ancestry agree. Reuse `features/growth/`. |
| Growth database | Applied | Hosted migration history includes `20270209000000_onboarding_personalization` and `20270209000100_plan_limit_enforcement`; both tables and the save RPC exist. Do not apply duplicate migrations. |
| Profile security | Installed | Hosted table has RLS enabled, authenticated own-row SELECT policy, save RPC executable by authenticated and not anon. Local harness tests isolation and direct-write denial. |
| Plan limits | Installed, disabled | Hosted `plan_enforcement_controls.enforce=false`; three Personal-Plus rules exist: wallets 5, budgets 5, goals 3. No Free rules are installed. |
| Commercial catalog | Source and hosted values agree | Eight products in `subscription_products`, current published effective prices in `subscription_price_versions`, effective 8 December Kigali time. |
| Marketing | Current prices publicly visible | Live uncached retrieval of [pricing](https://www.oneledger.me/pricing) returned 200, weekly/monthly/yearly options, revised monthly prices and a checkout-unavailable disclosure. Earlier stale-price finding is not reproduced. No live interval-click test was performed. |
| Notifications | Schema and schedules installed, growth delivery controls disabled | Hosted controls: engagement=false, engagement_push=false, subscription_notifications=false, capability.subscription_billing=false. Weekly cap is enabled at 3. |
| Scheduler | Jobs exist and are active | `engagement-campaigns` every 30 minutes, `trial-notifications` daily at 06:00 cron time, suppression purge and report jobs are registered. Active cron does not prove downstream delivery. |
| Native growth/trial routing | Default flags off | `src/lib/config.ts`: `EXPO_PUBLIC_GROWTH_ONBOARDING` and `EXPO_PUBLIC_TRIAL_PAYWALL` require literal `true`. Distribution values unverified. |
| Purchases and restoration | Unavailable | `features/plan/billing.ts` explicitly returns unavailable; manifest has no purchase SDK. No payment or paid access is produced. |
| Free policy follow-up | Built, open PR, unapplied | [PR #400](https://github.com/cybersafehills/personal-finance-engine/pull/400), head `a811f06975da7832b39525c04d8753ad457b1fd9`; not merged. Hosted history lacks its `20270210000000` migration. |

The migration filenames contain future-looking dates, but the hosted history confirms they have already been applied. Filename dates are version identifiers, not evidence of deployment date.

## 3. Existing implementation to preserve

| Capability | Existing implementation | Actual scope |
|---|---|---|
| Commercial pricing | `marketing/src/data/plans.ts`; mobile `features/plan/catalog.ts` re-exports it | Correct eight products; interval helpers; price history; no weekly Business; annual equals twelve monthly payments. |
| Catalog governance | `20270206000000_subscription_price_catalogue.sql`; `platform/app/(console)/revenue/pricing/page.tsx`; `platform/lib/console/pricing.ts` | Append-only, effective-dated price versions; write auditing; role-protected read-only console. This is list-price governance, not checkout quoting. |
| Native welcome and registration | `app/welcome.tsx`, `features/welcome/pending-sign-up.ts`, `app/sign-in.tsx`, `sign-up.tsx`, `verify-email.tsx`, auth SessionProvider | Welcome account creation now reaches native signup. Verification/MFA routing remains existing infrastructure. |
| Existing account setup | `app/setup.tsx`; `features/onboarding/{service,progress,SetupGate,AfterSetupRoute}.tsx/ts` | Profile/name, country, language, currency, timezone, legacy intent, optional platform-aware tracking and wallet setup. Reuse existing RPCs. |
| Growth flow model | `features/growth/flow.ts` | Twelve named canonical stages, version 1, six intents, conditional options, navigation, vocabulary sanitization and version recovery. Not twelve fully integrated new screens. |
| Question UI | `app/get-started.tsx` | Intent, challenges, goals, habits, providers, personalized text preview and list-price summary before signup. Uses current design components. |
| Recommendations | `features/growth/recommendation.ts` | Personal/VIP/Business deterministic suggestions and human-readable reasons; standalone helper supports explicit > marketing > recommendation precedence. |
| Local progress | `features/growth/draft.ts`; `lib/device-store.ts` | Native secure storage, 30-day expiry, 4KB read cap, sanitization, conditional pruning, sign-out cleanup. Web preview uses localStorage, explicitly not intended as the production web product. |
| Profile persistence | `features/growth/apply.ts`; `SetupGate`; personalization migration | Best-effort save after sign-in for incomplete setup; existing completed users' drafts discarded. Own-row storage. No paid grants. |
| Acquisition parsing | `features/growth/attribution.ts` | Validates plan/interval, safe short UTM/referral tokens, first-touch merge; never trusts a URL price. Route can read inbound query parameters. |
| Native plan discovery | `app/(app)/plan-billing.tsx`; PlanCardCarousel, PlanBenefits, PlanArt, rooms | Shared commercial prices, monthly default, weekly compatibility fallback, Fold artwork, feature comparison, current legacy plan, legal links, dismissal and unavailable checkout state. |
| Trial presentation | `features/plan/{trial,TrialScreens,TrialHomeCard}` | Seven-day timeline/card and state presentation behind flag. Trial start/restore adapter is deliberately unavailable. |
| Entitlement foundation | `web/shared/plans.ts`, `web/lib/entitlements/gate.ts`, `workspace_plans`, ADR 0015 | Existing workspace ownership and legacy tier/capability model, rollout flag, data-access guardrails. No verified provider lifecycle. |
| Plan policy | `features/plan/policy.ts`; plan-limit migration | Commercial reading of legacy tiers, creation allowances, Personal/VIP trial policy. Pure TS policy is not connected to UI; SQL triggers exist independently and are disabled. |
| Financial activation | `web/lib/onboarding-milestones.ts`, `web/lib/onboarding/journey.ts`, mobile setup and guides | Real-data-derived source/device/transaction journey and short task guides. Not yet adapted to the new answers or post-paywall flow. |
| Engagement | `docs/notifications/`; notification migrations/functions; mobile/web settings; Owner Console Notification Center | Preferences, privacy, quiet hours, caps, dedupe, templates/approval, draft activation/inactivity audiences, campaign controls, delivery infrastructure and trial-notice hooks. Reuse this system. |
| Experiments | `notification_experiments`, assignments, console experiment functions/pages | Stable assignment/control groups and administration exist for notification experiments. They are not yet a general onboarding/paywall experiment system. |
| Analytics | `features/growth/analytics.ts`; existing web onboarding analytics | Closed event and property schemas and in-memory dedupe seam. No production growth sink connected. |

Approved list prices verified in both source and hosted current published versions:

| Plan | Weekly RWF | Monthly RWF | Yearly RWF |
|---|---:|---:|---:|
| Personal | 1,000 | 4,000 | 48,000 |
| VIP | 1,500 | 6,000 | 72,000 |
| Business | Not offered | 15,000 | 180,000 |

## 4. Concrete gaps and defects

### G1 — Interrupted account transition stalls (reproduced)

`get-started.tsx:68–72` saves `step: account` before navigating to `/sign-up`. On reopening `/get-started`, lines 39–41 restore `account` as an ordinary questionnaire stage. The renderer has no auth UI or redirect for this stage. Continue advances to `verify`; another Continue has no next step, so the flow stalls without native signup or verification.

A temporary component regression test reproduced exactly this behavior. Fix the stage-to-native-route boundary and interrupted signup/verification resumption before enabling growth onboarding. The original happy-path component test does not cover this interruption.

### G2 — Back enters placeholder introduction stages (reproduced)

Back from `intent` uses `previousStep` and enters `value`, then `welcome`, inside the generic question renderer. These stages have titles but no actual welcome/value content there. The real WelcomePages are a separate route. A temporary component test reproduced both placeholder stages. Preserve the existing introduction and make navigation return to it coherently.

### G3 — Onboarding choice is lost before the paywall (code confirmed)

The summary stores a plan/interval only in the local draft. `applyDraftAfterSignIn` submits answers and attribution, **not selection**, then clears the draft on success. The database table has no selection field. `plan-billing.tsx:44` independently defaults to Business for an organization and VIP otherwise. It does not read the growth profile or resolved selection, and setup completion does not route to this paywall.

Consequently the flow does not yet fulfill the personalized-paywall handoff, explicit-choice preservation through registration, or post-paywall activation requirement. Reuse the existing paywall and add a durable, account/Space-aware selection and context contract.

### G4 — Profile storage exists; ongoing personalization does not (code confirmed)

Repository references to `onboarding_personalization` are the save path, migration and tests. No dashboard, guide-selection, wallet-suggestion, settings editor or retention consumer was found. `dbIntent` is tested but not wired into setup; existing setup asks intent again. Providers are static categories rather than a connection to supported provider metadata. Summary shows intent and recommendation, not a meaningful review of all selected goals/providers.

### G5 — Normal marketing signup loses plan/interval (code confirmed)

Marketing PricingCards generate `/signup?plan=…&interval=…`. `web/app/signup/page.tsx` consumes only `next` and does not forward or persist plan/interval/UTMs. The native parser works only if the user actually reaches `/get-started` with parameters; this does not establish marketing→web registration→verification→mobile installation continuity. A new inbound handoff can also replace the draft's existing selection, and the screen passes all draft selections as `explicit`, losing marketing provenance.

### G6 — Trial policy and UI disagree (code confirmed, flag dependent)

`policy.ts` permits trials only for Personal and VIP. `plan-billing.tsx:56` uses only flag + client `trialEligible(data)` and does not test selected plan against `TRIAL_PLANS`. Thus enabling the flag can offer Business a trial. The offer uses `plan=free && trialEndsAt=null`, not store/server eligibility. Renewal copy promises renewal until cancellation and timeline dates are calculated from device time, despite no provider confirmation.

No paid entitlement is granted because `startTrial` returns unavailable. Keep the flag off until selected-product policy, localized store prices/offers, confirmed dates and authoritative eligibility are wired. Existing notification reminders are 7/3/1 days before expiry, whereas the written seven-day journey proposes a day-five reminder (two days before); timing still needs alignment.

### G7 — Operational billing/lifecycle is absent

No native IAP SDK in current manifest; start/restore explicitly unavailable; web billing says plans cannot be bought yet. No integrated StoreKit/Play verification, store product mapping/localized pricing, server web quote/checkout, IremboPay merchant integration, subscription provider event ingestion, renewal/refund/revocation reconciliation or cross-platform restore is present in this baseline.

Existing outbound integration webhooks and USSD/payment-intent utilities are separate systems and must not be mistaken for subscription billing. External account availability is unverified, not proven absent.

### G8 — Entitlement packaging and limits need reconciliation

`personal_plus→Personal` and `household→VIP` exist only as a pure commercial-reading policy. Existing UI still shows legacy labels, and `web/shared/plans.ts` has older feature packaging (for example forecasting in Personal Plus, while commercial Personal excludes it). Search found `workspaceHasEntitlement` defined without application enforcement call sites in current `web/app`/`web/lib` outside its definition. The SQL migration enforces counts only, with a separate database control.

Free has no hosted rules until PR #400 is reviewed/merged/applied. Business member/invitation limits are not enforced server-side. PR #400 resolves the recorded owner-count policy but does not implement that enforcement. Limit refusal UX, over-limit grandfathering checks and concurrent-request testing remain. The harness has sequential wallet/goal checks; do not describe that as a concurrency stress test or complete budget/member acceptance coverage.

### G9 — Product analytics is a schema foundation

No production caller installs `setGrowthSink`; events are therefore dropped. Registration, verification, activation and authoritative subscription coverage is incomplete. Several declared events are never emitted, including proper skipped-step events; Skip follows the step-completed path. IDs generated with timestamps and an in-memory Set do not provide durable delivery, retries or session-stable dedupe. No collected funnel/cohort metrics, denominator definitions or growth dashboard was found. Do not replace privacy schemas; complete collection and governance around them.

### G10 — Growth administration is partial

Read-only list-price governance and substantial Notification Center administration already exist. General onboarding configuration publication/rollback, growth funnel views, paywall experiments/exposure attribution, provider mappings and subscription reconciliation operations do not exist in this baseline. Reuse console RBAC, approvals, auditing, and the notification experiment foundation where appropriate.

### G11 — Privacy/reliability follow-through remains

Personalization is protected by own-user RLS and cascades on Auth user deletion. It is not included in `web/lib/account-data.ts`'s explicit account export bundle, and there is no profile-review/edit UI. SQL validation restricts keys, shape and token syntax, but does not enforce the exact client answer vocabulary. Local saves swallow storage failures and are fire-and-forget; selection-to-auth handoff and account switching need integration tests, not only pure draft tests. The current untracked SessionPrivacyProvider work is relevant concurrent work, not evidence this audit introduced a privacy fix.

### G12 — Feature claims require an availability review

Marketing and native plan comparison advertise multi-wallet intelligence, advanced automation, business analysis and authorized users without availability labels. Existing `docs/first-release-planned-features.md` is an investigation lead, not current acceptance evidence; some features have evolved since it was written. Verify each advertised capability against current code and enabled environment, or constrain copy. Do not build another forecasting, reporting, capture, sharing or guide system before checking existing implementations/branches.

## 5. Work outside the current commit — duplication prevention

| Location / branch | What exists | Treatment before future work |
|---|---|---|
| Current checkout, tracked dirty files | Mobile README/package scripts, root/signed-in layouts, sign-in typography, Button/TextField changes; web privacy-policy text and e2e fixtures | Preserve. Mostly native readiness/privacy work, not completion of Growth V2. Some files changed during this audit. |
| Current checkout, untracked | `docs/audits/ios-production-readiness/`, iOS setup guide, session privacy provider/tests, nested mobile tooling settings | Read existing audit/handoff evidence before rerunning or overwriting. New privacy work is concurrent and not certified here. |
| `origin/claude/plan-free-limits`, open PR #400 | Free 2 wallets/2 budgets/1 goal; Business three users includes owner; policy/tests/migration/docs | Existing reusable follow-up. Do not reimplement or assume merged/applied. Review against current main and preserve disabled enforcement. |
| `claude/platform-console-billing`, [open PR #309](https://github.com/cybersafehills/personal-finance-engine/pull/309) | Staff-run billing subscriptions/payments/refunds/analytics pages, SQL ledger and audit/approval design | Useful prior work, **not operational billing**. It is stacked on an older console branch, seeds obsolete 2,500/5,000/10,000 monthly prices, lacks weekly subscriptions and uses migration version `20270124000000`, already used by current provider tariffs. Port selectively after reconciliation; do not merge/apply wholesale. Hosted `billing_%` tables are absent. |
| `.claude/worktrees/console-ledger-oversight` | Dirty console navigation/tests; untracked financial ledger oversight page/migration | Financial oversight is distinct from subscription billing. Its `20270204000000` migration version collides with current source-share balance migration. Preserve and reconcile before integration. |
| `.claude/worktrees/kind-mayer-fc34fc` | Large dirty/untracked native account, privacy, sharing, plan and security work | Much is older work overlapping current source. Compare behavior/diffs, not filenames, before porting anything. |
| `.worktrees/current-mobile-email`, `codex/mobile-foundation` | Large dirty native signup/verification/setup/session/offline/capture/UI work | High overlap with current implementation and shared files. Do not copy whole directories. Inspect current handoff and diff only missing fixes. |
| `.claude/worktrees/waitlist-signup-countdown-f4b38e` | Dirty early-access invitation/signup/email implementation and untracked migration | Relevant acquisition work; not growth paywall integration. Its `20270208000000` migration version collides with notification_test_audience. Reconcile schema/version before reuse. |
| `.claude/worktrees/trusting-faraday-85971f` | Clean growth branch at `4d640b98` | PR #394 is already merged; no hidden dirty growth implementation here. |
| `.worktree-cleanup/` | Records cleanup of merged growth, pricing, trial and notification worktrees; retained ignored local files | Missing old worktree directories do not mean missing implementation. Read Git history. Saved environment files were not needed/read for this audit. |
| `claude/oneledger-planned-features-3eabec`, [PR #331](https://github.com/cybersafehills/personal-finance-engine/pull/331) | Existing report access hardening work | Relevant if report delivery is part of activation/retention. Review existing security work before adding report-based communications. |
| [PR #402](https://github.com/cybersafehills/personal-finance-engine/pull/402) | Web guides and More search | Existing web guide parity work; do not rebuild separately. |
| [PR #403](https://github.com/cybersafehills/personal-finance-engine/pull/403) | Deploy-order safeguard | Open during audit. Current deployment workflow can apply merged migrations; release docs must reflect automatic deployment. |

Other registered worktrees were inventoried: audit-commits, deploy-order-guard, friendly-torvalds, marketing-campaign, mobile-agent-testers, design-concepts, pensive-shaw, recursing-roentgen, pfe-android and pfe-redesign. Their statuses were checked; unrelated source was not exhaustively reviewed. This table is a task-focused overlap inventory, not a blanket safety review of all old branches.

## 6. Decisions already recorded versus still open

Do not repeatedly request decisions that are already documented as approved. Reconcile these records with the owner when defining the next implementation scope; this audit does not independently prove the original approval conversation.

| Topic | Recorded position | Implementation status |
|---|---|---|
| Access after dismissal/expiry | Retain financial records/export/security/deletion; restrict excess creation rather than lockout | Policy recorded in growth doc and data guards; no lifecycle system to exercise all transitions. |
| Legacy commercial reading | Personal Plus→Personal, Household→VIP, Business→Business, Free→no marketed commercial plan | Pure helper exists, not a stored migration or unified feature map. |
| Trial policy | Personal/VIP, provider-supported intervals, once per customer; no Business | Policy exists, UI/server not aligned. Cross-platform/customer identity and provider offer validation remain. |
| Ownership | One Space, bought by owner; other Spaces unaffected | Existing Space boundary reusable; no provider purchase ownership contract. |
| Free allowances | PR #400 records owner approval: 2/2/1 | Open PR and unapplied migration. |
| Business users | PR #400 records three total including owner | Current baseline policy comment says beyond owner, so PR follow-up matters; server member limit absent. |
| Legal/commercial terms | Tax, fees, refunds, grace, proration and renewal terms remain TBD | Must be finalized before operational checkout disclosures. |
| Providers | Apple/Google products, chosen native SDK/approach, IremboPay merchant/recurring capability | Not established by this audit; no operational adapter. |
| “Advanced automation” and advertised features | Need concrete availability/definition reconciliation | Existing feature work must be audited before promising all catalog benefits. |

## 7. Acceptance-criteria traceability

Statuses describe the complete criterion, not just whether a matching file exists.

| AC | Status | Evidence and remaining work |
|---|---|---|
| 01 Coherent onboarding | Partial, defects reproduced | Typed stages and question screen exist; G1/G2 and missing post-verification paywall prevent completion. |
| 02 Resumability | Partial | Secure/versioned draft helpers pass tests; actual account-stage resume fails; no complete interruption/account-switch E2E. |
| 03 Native registration | Implemented foundation, partial verification | Welcome native handoff; signup/verification/session tests pass; prior simulator auth evidence exists. Growth continuity still incomplete. |
| 04 Existing-user preservation | Partial verification | Completed-account draft discard, unchanged stored tier, additive schema, data-preserving limits; full migration/account/session regression scenarios unverified. |
| 05 Personalization | Partial | Recommendation/preview/storage exist; no downstream consumers/editor/provider suggestions. |
| 06 Recommendation transparency | Implemented locally, incomplete across journey | Reasons and alternative plan choice work in questionnaire test; selection lost after auth (G3). |
| 07 Catalog accuracy | Verified for list catalog | Source tests and hosted eight effective product prices agree; no weekly Business. Store product/localized pricing not available yet. |
| 08 Marketing consistency | Partial | Marketing/native share list catalog; live revised pricing verified. Web billing still uses old labels and marketing signup ignores choice; availability reconciliation outstanding. |
| 09 Reusable paywall | Partial | Native reusable components exist; context contract, onboarding handoff and web authoritative purchase foundation missing. |
| 10 Trial integrity | Not operational, safely no grant | Trial UI exists, adapter unavailable; client eligibility and Business offer defect require fixes. |
| 11 Billing integrity | Disabled-state safeguard verified; integration absent | No money or entitlements from unavailable adapter. Provider verification/quotes/checkout not implemented. |
| 12 Subscription lifecycle | Not implemented as operational integration | Stored plan/trial fields and notice hooks exist; provider state machine/replay/order/reconciliation missing. |
| 13 Data ownership | Foundation verified, lifecycle unverified | Data export/security remain outside plan gates; local limits preserve existing rows. No real paid lifecycle exercise. |
| 14 Tenant isolation | Verified for tested database scope | Fresh migration harness plus hosted RLS/ACL inspection; no full billing-provider tenant/ownership test yet. |
| 15 Financial activation | Partial | Existing wallet/setup/real milestone system; no new-answer or post-paywall adaptation. |
| 16 Contextual guidance | Existing implementation to preserve | Mobile short guides present; existing readiness evidence; no exhaustive guide regression run in this audit. |
| 17 Engagement integrity | Partial, controls disabled | Preferences/caps/quiet hours/dedupe and installed scheduler; no provider billing producers or delivery acceptance; G6 reminder timing. |
| 18 Analytics integrity | Schema only | Sanitization/dedupe tests; no sink, complete event wiring, consent/retry/cohort implementation. |
| 19 Experimentation safety | Partial | Notification experiment controls/assignment exist; onboarding/paywall variants/exposure/conversion absent. |
| 20 Administrative governance | Partial | RBAC/audit/read-only price history/Notification Center; growth config/metrics/provider operations absent; PR #309 needs reconciliation. |
| 21 Accessibility | Partial evidence | Semantics/layout accommodations exist; previous large-text simulator evidence is limited/capped; no new VoiceOver or complete growth screen-size assessment. |
| 22 Reliability | Partial, defects reproduced | Helper recovery/unavailable billing safeguards; auth resume stalls and full offline/purchase retries unverified. |
| 23 Regression protection | Selected checks pass | Fresh focused mobile, console, marketing and full migration tests; not a full financial/browser/native release regression. |
| 24 Operational readiness | Partial, stale docs | Runbooks/flags exist; docs falsely say unapplied/uncommitted, provider terms/configuration and full release validation missing. |
| 25 Verification transparency | Audit delivered; product not certified | Fresh versus inherited evidence separated; missing environments and remaining risks disclosed. |

## 8. Fresh verification

Executed against this working tree, preserving existing modifications:

| Check | Result |
|---|---|
| Focused mobile Jest: growth, plan helper/policy/query, onboarding, get-started, welcome, signup, verification, setup | 11 suites, 66 tests passed. A requested `plan-billing.test.tsx` filename does not exist; actual paywall specs were run separately below. |
| Actual paywall/trial/session Jest: `plan.test.tsx`, `plan-trial.test.tsx`, `trial-home-card.test.tsx`, `sign-in.test.tsx`, auth `SessionProvider.test.tsx` | 5 suites, 72 tests passed. |
| Temporary audit component tests in `/private/tmp/oneledger-growth-audit/` | 3 passed: repeated original happy path plus 2 diagnostic tests asserting the observed broken resume/back behavior. These are findings, **not fixes** or acceptance passes. |
| Mobile `./node_modules/.bin/tsc --noEmit --incremental false` | Exit 0. Invoked directly to avoid the modifying `pretypecheck` hook in the dirty package.json. |
| Mobile targeted ESLint on growth, plan, onboarding and welcome/get-started/signup/verification/setup/paywall routes | Exit 0. No automatic fixes. |
| Marketing `npm test` | Pricing tests passed; store product URL checks passed. |
| Platform `npm test` | 23 tests passed; Node emitted existing module-type warnings. |
| Full disposable PG17 migration harness | **1,607 passed, 0 failed**, exit 0. First sandboxed attempt could not allocate shared memory; successful retry used elevated local process access. No hosted database was mutated. |

Commands:

```sh
# oneledger-mobile/
./node_modules/.bin/jest --runInBand --watch=false src/features/growth src/features/plan src/features/onboarding src/__tests__/screens/get-started.test.tsx src/__tests__/screens/welcome.test.tsx src/__tests__/screens/plan-billing.test.tsx src/__tests__/screens/sign-up.test.tsx src/__tests__/screens/verify-email.test.tsx src/__tests__/screens/setup.test.tsx
./node_modules/.bin/jest --runInBand --watch=false src/__tests__/screens/plan.test.tsx src/__tests__/screens/plan-trial.test.tsx src/__tests__/screens/trial-home-card.test.tsx src/__tests__/screens/sign-in.test.tsx src/features/auth/__tests__/SessionProvider.test.tsx
./node_modules/.bin/jest --config /private/tmp/oneledger-growth-audit/jest.config.json --runInBand --watch=false
./node_modules/.bin/tsc --noEmit --incremental false
./node_modules/.bin/eslint src/features/growth src/features/plan src/features/onboarding src/app/get-started.tsx src/app/welcome.tsx src/app/sign-up.tsx src/app/verify-email.tsx src/app/setup.tsx 'src/app/(app)/plan-billing.tsx'
# marketing/ and platform/, separately
npm test
# repository root
PG_BIN_DIR=/opt/homebrew/opt/postgresql@17/bin bash supabase/migrations/tests/run_migration_tests.sh
```

Migration output: `/tmp/oneledger-growth-audit-migration-tests.log`. Temporary diagnostics remain outside repository source.

### Existing uncommitted verification to reuse

`docs/audits/ios-production-readiness/20-NATIVE-RUNTIME-VERIFICATION.md` and `21-FINAL-CONTINUATION-VERIFICATION.md` already record simulator Release compilation, authenticated Home/session persistence, wallet/transaction creation, offline recovery, export, deletion controls and disabled checkout. They distinguish local synthetic data and limited large-text checks from hardware/store acceptance. They also record a full 232-suite / 2,115-test mobile run and subsequent continuation checks.

Those are inherited audit artifacts, inspected but **not rerun or independently recertified here**. They do not demonstrate a completed Growth V2 journey or real purchases. Avoid repeating this entire readiness assignment when only growth-specific integration needs new evidence.

## 9. Documentation corrections required in the next authorized change

1. `docs/growth-subscription-v2.md` says nothing is committed, migrations are unapplied, mapping absent and limits absent; later sections and current production contradict portions of it. It also refers to an obsolete `20270208000000` personalization filename; actual merged version is `20270209000000`.
2. PR #394's body similarly retains old migration numbers/unapplied language. Preserve history, but use current release documentation as authority.
3. `docs/notifications/status.md` says migrations and cron are not applied. Both are installed; controls remain disabled. Keep installed and enabled states distinct.
4. `docs/first-release-planned-features.md` predates later code/merged features and should not be treated as a current build queue without verification.
5. `policy.ts`'s “not enforced server-side yet” comment should distinguish existing disabled SQL enforcement from pure TS policy; PR #400 changes the owner-count interpretation.
6. Current automatic Supabase deployment means merge can apply migrations after CI. PR #403 proposes deploy-order improvements and remains open. “Merge now, apply manually later” is not a dependable release assumption.

No existing documentation was rewritten during this audit, to preserve other ongoing work and the requested confirmation boundary.

## 10. Proposed next scope — awaiting owner confirmation

The following is a proposed implementation sequence, not authorization to start it:

1. **Reconcile existing work first.** Review PR #400; selectively assess PR #309 and acquisition work; coordinate the dirty auth/privacy/readiness checkouts. Resolve old migration version collisions and obsolete pricing before any port.
2. **Finish the non-billing growth journey.** Fix the two reproduced navigation defects; persist acquisition and plan/interval provenance through auth; reuse native setup without duplicate intent; connect existing paywall through explicit contexts; consume the stored profile for intentional wallet suggestions and task guides; add profile review/export coverage and interruption/account-switch tests.
3. **Reconcile commercial enforcement.** Unify displayed labels and actual feature packaging; use approved Free rules; implement three-total Business membership enforcement and actionable refusal UX; test concurrency and existing over-limit accounts. Keep controls off until reviewed rollout.
4. **Implement subscription domain/provider integration.** Confirm available store/merchant accounts and chosen native approach; implement mappings, verified purchases/trials, localized prices, server quotes, signed/deduplicated provider events, lifecycle/restore/refund/revocation and Space-owner authorization. Keep unavailable paths explicitly disabled.
5. **Complete measurement and administration.** Wire privacy-conscious event collection, consent/retry/exposure handling and real cohorts; extend current console/notification experiment infrastructure; align lifecycle notices with confirmed state and approved timing.
6. **Verify and release deliberately.** Growth-specific browser/native interruption journeys, accessibility, sandbox billing, cross-tenant/owner checks, flags and distribution identity; reconcile current schema history; staged enablement and rollback. Feature disablement should retain additive profile data rather than dropping production tables containing answers.

No defensible single “percent complete” is available: a screen, an installed table, a disabled adapter, and verified commercial lifecycle have very different completion weights. The tables above provide a reviewable baseline for selecting only missing work.

# OneLedger financial experience implementation

> **Integration note, 2026-12-07.** This work was written uncommitted on a base 23
> commits behind `main` and was re-applied onto current `main`. Three migrations
> were renumbered to `202702021001xx`..`202702021002xx` because an open branch
> already uses `20270202000000`. The MTN eKash wallet route
> (`20270201000000` and the `web/lib/pay` routing change) was **not** carried over:
> `main` has since shipped a different eKash path. Test counts below describe the
> original run, not this branch.

Started 2026-12-04. Scope: the supplied master implementation prompt (M01–M12,
AC-01–AC-40). This tracker distinguishes source inspection from executed evidence.
No production migration, deployment, provider activation, pricing change, commit
or push is authorized. Existing dirty files and worktrees are preserved.

## Repository investigation

Architecture: Next.js 16 web and separate platform console; Expo 58/React Native
mobile; Kotlin Android capture companion; Supabase PostgreSQL, RLS, Edge Functions
and scheduled workers. Existing `transactions` accounting effects remain the
financial source of truth. Balances are derived from observations and settled
ledger effects. Shared Spaces use existing workspace membership checks. The
payment architecture is explicitly non-custodial (ADR 0001). Public requests
use hash-only 256-bit capability tokens. No authorized provider settlement API
or callback adapter was found; SMS and dialer handoff are not settlement proof.

Environment: Apple Silicon; Node 22, npm, Deno, Supabase CLI, PostgreSQL 17 and
Xcode command available. Native SDK/simulator availability still to verify.
Instructions read: web/AGENTS.md, oneledger-mobile/AGENTS.md, platform/AGENTS.md;
existing architecture, authorization, wallet, mobile, ingestion, payment and
OneLedger 3.0 docs; manifests, CI, migration chain, recent history and worktrees.

## Capability assessment and execution tracker

All initial statuses mean source-inspected, not production-verified.

| ID | Initial status | Reuse / relevant files | Gap and planned change | Verification / risk / dependencies |
|---|---|---|---|---|
| M01 | Implemented but incomplete | web/lib/payment-requests; web/app/r; mobile/features/requests; 20261226 migration | Fix concurrent creation returning a token for another request; retain explicit manual reconciliation | SQL concurrency, RLS, token tests; no live provider. Open amount/partial settlement requires further work |
| M02 | Implemented but incomplete | web/lib/ussd; web/app/admin/ussd; mobile/features/ussd; service_favourites, service_recent_usage, directory_suggestions | Preserve audited directory and web moderation; custom order and native suggestions need completion | Template tests; seeded codes remain unverified; do not invent service availability |
| M03 | Implemented but incomplete | mobile app protected Stack; iOS capture Shortcuts; push-routing | Add constrained native action links and Android launcher shortcuts, preserve auth/MFA/lock | Malicious-link tests, generated manifest check; iOS extensions/device QA outstanding |
| M04 | Implemented but incomplete | web/lib/balance-status; account_balance_baselines_v; mobile/offline/balance | Fail closed for invalid/future balance and sync timestamps; exclude unsettled observations | Deterministic boundary tests; reporting provenance still needs device verification |
| M05 | Implemented but unverified | ingest-momo; capture; process-raw-events; reconciliation; offline queue | Reuse scoped dedupe/parsers, run regression suites | No unrelated SMS collection introduced; Android notification access policy review required |
| M06 | Implemented but unverified | counterparties, identifiers, merge/split RPCs; web/people; mobile/people | Reuse identity/aggregate/history/statement workflows | Existing tests; shared profile discovery remains unsupported pending privacy design |
| M07 | Implemented but incomplete | route_fees; provider_tariffs; published tariff snapshots; Save On | Preserve verified tariff estimates; audit splitting gates | Tariff tests; provider terms/commercial approval required for splitting activation |
| M08 | Implemented but unverified | utility_receipts; utility-token encryption; mobile transaction receipt | Reuse extraction, authenticated reveal/copy, scrubbed raw events | Parser/token tests; real-message/provider coverage limited to fixtures |
| M09 | Implemented but unverified | accounts; mobile WalletCarousel and wallet order; web/wallets | Preserve accessible switching, currency-separated totals and filters | Existing wallet/aggregation tests; real-device swipe QA outstanding |
| M10 | Implemented but incomplete | existing auth/MFA, settings/privacy, notifications/outbox/push | Preserve identity, account deletion/export and jobs; constrain native links | Auth/RLS tests; phone OTP provider/linking needs approval, do not create identities |
| M11 | Missing | Existing auth users, audit and settings patterns | Add opt-in referral attribution/history with self/repeat protection; rewards stay inactive | SQL replay, RLS, concurrency and state tests; commercial reward rules unapproved |
| M12 | Implemented but incomplete | platform console RBAC/MFA/audit; existing USSD/tariff admin | Extend existing console for referral review without financial activation | Permission tests, no new admin identity system; sandbox integration still required |

## Sequence and invariants

1. Baseline verification and financial safety fixes (M01/M04).
2. Native action routing/configuration (M03/M10).
3. Referral attribution and operations (M11/M12), disabled by default.
4. Regression/build/migration verification; document precise remaining gaps.

Integer money only; no duplicate ledger; no merging by similar names; no
provider-confirmed label from SMS, dialer open or owner assertion; no cross-tenant
reads; no new sensitive permissions. Additive migrations only, tested on
throwaway local PostgreSQL. New user data requires RLS, erasure and export.

## Verification evidence

Baseline: mobile `npm run typecheck` passed. Web `deno test --config
web/lib/deno.json web/lib`: 1182 passed, 0 failed. Mobile baseline Jest: 168 suites / 1,529 tests passed; final expanded results are recorded below.
Other results and acceptance criteria will be updated after implementation.

## Outstanding external decisions

Authorized payment gateway/callback credentials; commercial reward rules;
provider terms for fee splitting; phone OTP and safe identity linking; Apple
extension provisioning and physical devices; Android capture store-policy review.
No live provider or reward will be fabricated to bypass these dependencies.

## Implementation result and remaining module work

The master assignment is **not complete or ready for public release**. This
change closes specific gaps on top of the existing product. The following is
the final module matrix for this implementation, not a claim that source
presence establishes production readiness.

| Module | Final status | Changes / evidence | Remaining dependencies or gaps | Readiness |
|---|---|---|---|---|
| M01 | Implemented but incomplete | Serialized creation/idempotency limits; verify persisted token ownership before returning a URL; concurrent SQL test passes; existing token/public-view/state tests pass | Open amounts, group contributions, description separate from reference, request reminders; authorized provider/callbacks for verified settlement; no automatic paid state added | Internal testing |
| M02 | Implemented but incomplete | Persist and arrange favourites in web/mobile; mobile missing-service submission reuses existing moderated `directory_suggestions`; serialize five/hour suggestion limit; own-row/reorder tests pass | Native provider filter, frequent-services UI and safely expiring offline directory cache; officially verify existing seeded codes | Internal testing |
| M03 | Implemented but incomplete | Constrained action links, authenticated/MFA/lock-deferred routing; Android static shortcuts generated by Expo config plugin; malicious link tests and XML check pass | iOS App Intents/App Shortcuts, widgets/Control Center, Android widgets/tiles/dynamic shortcuts, verified HTTPS links, physical-device auth/handoff tests | Additional native verification |
| M04 | Implemented but incomplete | Invalid/future observations fail closed; settled, past RWF rows only as provider-message baselines; future activity blocks estimates; synced later effects and fees included locally; bigint accumulation; honest “Reported by message” labels | Full offline same-instant ordering and reconciliation UI/device verification; no live provider balance adapter | Internal testing |
| M05 | Implemented but unverified | Reused capture/ingestion/dedup/reconciliation; 151 Edge Function tests pass | Physical devices, real sanitized provider variations, store-policy review; no unrestricted iOS SMS access | Additional verification |
| M06 | Implemented but incomplete | Preserved counterparties, scoped identifiers, merge/split, histories and existing aggregate tests | Shared profile-image lookup/visibility not implemented; dedicated contact receipt/history device walkthrough | Additional verification |
| M07 | Implemented but incomplete | Preserved versioned tariffs, source verification, estimates and unavailable states; tariff/split tests pass | Provider terms and operational tariff review; splitting remains opt-in under existing PAY_SPLITS_ENABLED, no new activation or policy certification | Additional verification |
| M08 | Implemented but unverified | Preserved encrypted utility tokens and structured receipts; utility/parser tests pass | Physical-device reveal/copy/share and meter/recurrence coverage for additional verified providers | Additional verification |
| M09 | Implemented but unverified | Preserved carousel, accessible selectors, wallet ordering, filtering, currency-separated aggregates; improved provenance wording | Device switching/offline reconciliation walkthrough; no FX conversion introduced | Additional verification |
| M10 | Implemented but incomplete | Preserved existing identities, MFA, sessions, privacy and schedules; safe deferred native routing; export schema 3 includes own referral/service data | Phone OTP/account linking provider and ownership decision; new payment-request/referral notification integration | Additional verification |
| M11 | Implemented but incomplete | Web/mobile invitation sharing/QR, explicit verified-new-account claim, one attribution per invitee, self/replay/concurrency protection, aggregate referrer history, paused campaigns and auditable review | Approved qualification/benefit rules, reward lifecycle/redemption, subscription-event integration, stronger duplicate-person fraud review; all benefits DB-disabled | Internal attribution testing only |
| M12 | Implemented but incomplete | Reused console staff/MFA/RBAC/audit; new referral view/manage permissions, paused campaign management, qualify/reject/revoke; existing directory moderation retained | Unified payment/provider health, parser/tariff controls in console and detailed operational dashboards | Internal testing |

No real provider confirmation path was found and none was invented. SMS,
manual marking, a scanned QR, or opening a dialer remain distinct from
provider-confirmed settlement. Existing prices, subscription entitlements,
ledger semantics, and financial schedules were preserved.

### Architectural and security decisions

- Extended the existing request RPC and balance view; no replacement ledger.
  Request creation retains `require_sensitive_assurance()`, workspace member
  checks, audit events and original constraints. Locks are always caller then
  workspace, so retry and creation limits are serialized without deadlocks
  between two callers targeting different Spaces.
- The server compares its freshly generated token digest to the persisted
  request before returning a link. A concurrent loser receives the existing
  request ID with `replayed: true` and no URL, never a broken fabricated link.
- Referrals use four additive RLS tables. Code owners read their own code;
  invitees read only their own attribution/events. Referrers get grouped counts,
  not invitee names, emails or identifiers. Staff see an ID/status queue through
  permission/MFA-checked RPCs. No financial transaction data is queried.
- **Superseded on 16 December 2026 by [referral campaigns](referral-campaigns.md): campaigns can now give
  free days. The next point describes the first version.**
- New campaigns start paused even if a caller submits `enabled=true` at
  creation. Only an authorized console update can enable attribution. Database
  checks fix both campaign reward mode and attribution reward status to
  `disabled`; no credit or redemption API exists. Qualification is review state,
  not an earned benefit. Attribution requires a verified email and account age
  <=7 days. That routine eligibility default was selected for abuse prevention;
  it has no commercial value attached.
- Referral history/code rows cascade on account erasure. Events cascade with
  attribution; actor references otherwise null on deletion. Export schema 3
  includes only RLS-visible referral data and explicitly own service preferences
  and suggestions. Console audit retains its established retention model.
- Native links carry a constrained action name or validated resource ID. No
  arbitrary external URL, redirect, financial amount, destination, workspace,
  PIN, OTP or settlement claim is accepted. Pairing retains its existing
  validated token format. A sanitized pending destination lives only in memory
  while sign-in/MFA/app lock completes, then is consumed once.
- Android launcher entries are generated by a config plugin. No generated native
  project was added to the repository. No new permission or dependency was added.
- Existing `directory_suggestions` moderation is reused, including its feature
  gate and sensitive-input checks, rather than adding a second service queue.
  Favourites update only their owner's `sort_position` column under RLS.
- The invitation landing page is public but performs no public identity lookup
  and no attribution write. Its links preserve the existing signup/confirmation
  `next` flow. Invalid/disabled invitation paths are rejected before streaming
  with HTTP 404. No-store/no-referrer/noindex headers apply.

### Database and rollout

Migrations, ordered after the existing 20270201 migration (the CLI initially
created files dated 20261204, then they were renamed to preserve dependency
order):

1. `20270202100000_financial_experience_safeguards.sql`: serialize request
   creation; preserve MFA; restrict baseline observations and future activity.
2. `20270202100100_referral_attribution.sql`: private referral tables/RPCs,
   disabled rewards, console permissions and audit.
3. `20270202100200_service_preferences.sql`: nullable `sort_position` on existing
   favourites, owner-only reorder RPC, concurrent suggestion rate limiting.

No backfill is required: null positions retain the existing newest-first
fallback; old requests, transactions and observations remain intact. No
production migration was applied. Rehearse on a Supabase development branch
before the established release process applies these additive migrations.

Configuration:

- `REFERRALS_ENABLED=false` by default (`web/.env.local.example`). Both web and
  bearer API check it. Mobile `/api/mobile/config` returns `referrals`; More hides
  it unless explicitly true. A DB campaign must also be active for attribution.
- `SITE_URL` must be a bare HTTPS origin to generate invitation links. No new
  domain or infrastructure was selected.
- Existing `MOBILE_API_ENABLED`, `DIRECTORY_SUGGESTIONS_ENABLED`,
  `PAYMENT_REQUESTS_ENABLED` and existing allowlists remain authoritative.
- Expo `app.json` adds `./plugins/with-native-actions.cjs` only; existing branding,
  native package IDs and permissions remain unchanged. A new native build is
  required for Android launcher shortcuts; Expo Go cannot install them.

Rollback: turn off `REFERRALS_ENABLED`, pause campaigns, and revert application
code through the normal release process. Retain the additive tables and audit
history; do not drop production financial/attribution records as a rollback.
Old clients ignore the additional config/export fields. Old web/mobile code
continues to work with the added nullable favourites column.

### Native actions and user guidance

Android launchers supporting app shortcuts expose Pay, Request money, Wallets
and Record expense. Each opens the normal protected workflow and never makes a
payment. All platforms can open these URLs through an explicitly configured
OS shortcut; unsupported device/OS behavior needs real-device verification:

- `oneledger://actions/wallets`
- `oneledger://actions/pay`
- `oneledger://actions/send-money`
- `oneledger://actions/request-money`
- `oneledger://actions/scan`
- `oneledger://actions/record-expense`
- `oneledger://actions/record-income`
- `oneledger://actions/transactions`
- `oneledger://actions/services`
- `oneledger://actions/airtime`
- `oneledger://actions/utilities`

For requests, share the generated link/QR immediately; a lost secret URL cannot
be recovered. A replay opens the existing request without inventing a new link.
For service ordering, open Arrange favourites and use the accessible Up/Down
buttons. Request missing services through the existing moderation form; never
include credentials or private financial identifiers. An invitation requires
explicit application after account verification and never promises a reward.
“Reported by message” means the recorded provider-message balance, not an
API-verified current balance; Estimated and Out of date remain distinct.

### Verification commands and results

Executed locally, not against production:

| Check | Command | Result / limit |
|---|---|---|
| Web unit | `deno test --config web/lib/deno.json web/lib` | 1,184 passed, 0 failed |
| Mobile baseline | `npm --prefix oneledger-mobile test -- --runInBand` | 170 suites, 1,552 tests passed; later bigint edge tests run separately below |
| Backend regression | `deno test supabase/functions/{ingest-momo,process-raw-events,reconcile-balances,send-notifications,send-push-notifications,capture}/tests` | 151 passed, 0 failed |
| Console unit | `npm --prefix platform test` | 15 passed, 0 failed |
| SQL/migration/security | `PG_BIN_DIR=/opt/homebrew/opt/postgresql@17/bin bash supabase/migrations/tests/run_migration_tests.sh` | 1,280 passed, 0 failed; fresh-chain reproducibility, grants, two-tenant checks, referral/request races and erasure, favourite privacy and persistence |
| Android shortcut XML | `node --test oneledger-mobile/plugins/tests/native-actions.check.cjs` | 1 passed; constrained intents, valid package and matching resource labels |
| Type checking | `npm --prefix {web,platform,oneledger-mobile} run typecheck` individually | Passed |
| Lint | ESLint on changed web/console files; `npm --prefix oneledger-mobile run lint` | Web/console clean; mobile 0 errors, 11 existing warnings |
| Web production build | `npm --prefix web run build -- --webpack` | Passed. Default Turbopack build blocked by worker port permissions; webpack fallback passed |
| Console production build | `npm --prefix platform run build -- --webpack` | Passed |
| Expo web export | `npm --prefix oneledger-mobile run test:web-build` | Passed; final JS changes additionally type/unit checked |
| Browser/accessibility | `referrals-public.spec.ts`, isolated Playwright config, localhost-only test server | 2 passed: invitation onboarding, 390/1280px overflow checks, axe WCAG 2 A/AA + 2.1 AA scan, invalid-link 404, signed-out private/API gates |
| Full authenticated web E2E | Existing suite | Not executed: no disposable full Supabase/Auth HTTP stack was started. Local PostgreSQL tests do not replace it |
| iOS build | `xcodebuild -version` environment probe | Blocked: active developer directory is CommandLineTools, full Xcode/iOS SDK absent |
| Android prebuild | `expo prebuild --platform android --no-install` in `/tmp/oneledger-native-check` | Passed; manifest and shortcut XML inspected. Native assembly result recorded below |
| Physical devices | — | Not executed; no device/simulator behavior claimed |
| Dependency audit / performance load | — | Not executed. No dependency or lockfile changes introduced |
| Diff hygiene | `git diff --check` | Passed |

The local browser server used only localhost Supabase configuration and no
signed-in session. Browser tests did not create accounts, issue rewards, or
execute financial operations. axe coverage applies to the invitation page,
not the whole application. No performance or legal-compliance certification is
implied by these results.

### Consolidated acceptance record

“Verified with failures” below includes confirmed missing requirements; it is
not hidden under a passing build. “Implemented but not tested” means no complete
operational/device walkthrough, even when helper/SQL tests passed.

| Criterion | Result | Evidence or limitation |
|---|---|---|
| AC-01 | Verified and passing | All 12 modules assessed and final gaps recorded |
| AC-02 | Verified and passing | Existing ledger, auth, directory, ingestion, tariff and UI primitives reused |
| AC-03 | Implemented but not tested | Existing owner web/mobile flows plus SQL concurrency checks; authenticated HTTP walkthrough outstanding |
| AC-04 | Implemented but not tested | Existing token/QR tests; full payer/request creation walkthrough outstanding |
| AC-05 | Verified and passing | Existing minimal public resolver/RLS tests preserved; no new payment disclosure |
| AC-06 | Verified and passing | Manual/SMS/handoff states stay distinct from verified settlement |
| AC-07 | Blocked by environment or access limitations | No authorized provider callback adapter; no new callback processing claimed |
| AC-08 | Implemented but not tested | Search/execution reused; reordered favourites SQL proven, native device interaction outstanding |
| AC-09 | Verified and passing | Existing directory validation/version/audit tests; suggestions stay moderated |
| AC-10 | Implemented but not tested | Pure routing and generated Android shortcut tests; actual launcher/device test outstanding |
| AC-11 | Implemented but not tested | Protected Stack/MFA/app-lock preserved; native device auth walkthrough outstanding |
| AC-12 | Implemented but not tested | Wallet labels/source/time code and tests; all-device walkthrough outstanding |
| AC-13 | Verified and passing | Estimated/manual/message-reported labels and calculations tested |
| AC-14 | Verified and passing | Existing fee/reversal/dedup/reconciliation tests plus new integer estimate checks |
| AC-15 | Blocked by environment or access limitations | Store-policy and device review required for capture channels |
| AC-16 | Implemented but not tested | No new SMS/notification permission or collection added; legacy capture needs device review |
| AC-17 | Implemented but not tested | Existing aggregate/unit/SQL tests reused; full contact/merchant walkthrough outstanding |
| AC-18 | Verified with failures | Shared profile-image visibility/discovery workflow not implemented |
| AC-19 | Verified and passing | Existing verified tariff fixtures passed |
| AC-20 | Verified and passing | Existing unavailable/unverified estimate behavior retained and tested |
| AC-21 | Implemented but not tested | Utility/parser fixtures pass; real-device token/receipt workflow outstanding |
| AC-22 | Implemented but not tested | Wallet/filter/currency unit tests; physical navigation outstanding |
| AC-23 | Verified and passing | Authentication identities and linking architecture unchanged; referrals use existing auth IDs |
| AC-24 | Implemented but not tested | Existing notification routing tests preserved; new request/referral notification delivery not wired |
| AC-25 | Verified with failures | Attribution replay/concurrency proven; reward issuance intentionally absent |
| AC-26 | Verified and passing | DB constraints force reward modes/status disabled; no benefit-writing API |
| AC-27 | Verified and passing | No pricing, subscription or entitlement writes introduced |
| AC-28 | Verified and passing | Console staff/MFA/RBAC checks exercised in SQL; private referral tables not directly writable |
| AC-29 | Verified and passing | Existing two-tenant sweep plus referral/suggestion/favourite isolation tests pass |
| AC-30 | Implemented but not tested | Existing offline tests and corrected estimates pass; multi-device/offline device test outstanding |
| AC-31 | Verified and passing | Local request, referral and existing financial concurrency tests pass; no live-provider claim |
| AC-32 | Verified and passing | Full fresh migration chain/reproducibility/grant suite passes; no destructive data migration |
| AC-33 | Implemented but not tested | Existing OneLedger components/tokens reused; complete web/native visual review outstanding |
| AC-34 | Implemented but not tested | Public invitation axe scan and responsive checks pass; other new forms not comprehensively audited |
| AC-35 | Verified and passing | Applicable executed checks and exact limits listed above |
| AC-36 | Blocked by environment or access limitations | Web/console builds pass; iOS SDK absent; Android outcome below |
| AC-37 | Verified and passing | Missing implementations and provider/device/commercial dependencies explicitly recorded |
| AC-38 | Verified and passing | Local-only validation; no production, commit, push or deployment operation |
| AC-39 | Verified and passing | This tracker reflects implemented behavior and remaining gaps |
| AC-40 | Verified and passing | Known missing requirements and verification limitations disclosed; this does not mean master scope complete |

### Release readiness and ordered follow-up

| Surface | Readiness | Required next step |
|---|---|---|
| Web | Ready for internal testing | Apply migrations to a disposable Supabase branch and walk authenticated request, service-ordering and referral flows |
| Public payment interface | Requires additional verification | Existing fixed-amount flow; authorized provider sandbox for settlement; do not market open/partial payments |
| Backend | Ready for sandbox integration testing | Rehearse migrations on Supabase branch including PostgREST/auth/export, not just PostgreSQL mocks |
| Owner console | Ready for internal testing | Exercise campaign create/pause/review under real MFA and each staff role |
| Android | Requires additional verification | Native assembly result below, then launcher, authentication, sharing and dialer tests on devices |
| iOS | Blocked | Full Xcode/iOS SDK and provisioning, native extension implementation and device tests |

1. Review/apply additive migrations only through the established development
   and release process; no automatic production operation is part of this work.
2. Run full authenticated E2E workflows with a disposable Supabase/Auth stack,
   verify data export schema 3, and test account deletion in shared Spaces.
3. Complete the explicitly missing unblocked product work in the module matrix
   (including open-amount requests, directory filters/cache, notification
   integration and native surfaces); do not equate this gap-closing change with
   the entire 34-section master brief.
4. Obtain authorized provider capabilities/credentials and verify authenticated
   callbacks, replay, late/partial/reversal handling before any live payments.
5. Approve commercial referral qualification/benefit rules and a separately
   reviewed reward ledger/lifecycle before enabling rewards or entitlements.
6. Confirm provider terms for splitting, tariff freshness, SMS/capture store
   policy, and account-linking rules before activation of affected capabilities.
7. Complete iOS/native builds, physical-device privacy, accessibility, performance
   and security verification; release each surface independently.

### Repository change summary

New: three migration files, `financial_experience.sh`, web/native referral
screens and API routes, public invitation page, referral console screens,
Android shortcut config plugin/XML check, native link guard/store/tests,
favourite-order controls, mobile directory-suggestion endpoint, public
Playwright tests, and this implementation tracker.

Modified: payment-request creation service, balance derivation/view/read helper,
mobile offline estimator, wallet provenance wording, web/mobile directory
queries and favourite controls, mobile root routing/More configuration,
existing feature-config/export contracts, public route/headers, and migration
harness privilege counts. Package manifests and lockfiles were not changed.
Initial branding, mobile payment, design-system, platform and unrelated user
changes were preserved. Concurrent unrelated changes were observed during this
session and were not reverted. No commit, push, merge, deployment, production
migration, live payment or reward issuance was performed.


Final estimator checks: after the 1,552-test full mobile run, three additional
bigint/future-time regression cases were added. The focused estimator suite
passed all **16 tests**, and mobile type checking passed again. These cases
cover unsafe derived integer ranges, null pending accounting effects, and
future observations/activity. Existing same-instant event ordering remains a
limitation documented under M04.

Documentation references used during implementation: [Expo native intent
routing](https://docs.expo.dev/router/advanced/native-intent/), [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/),
[Expo config plugins](https://docs.expo.dev/config-plugins/plugins/), and
[Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
Next.js route-handler and streamed-notFound behavior were checked against the
installed package's bundled documentation. No dependency upgrades followed
from the documentation review.


Android assembly: the isolated `./gradlew :app:assembleDebug --offline
--no-daemon` reached native compilation but encountered **No space left on
device**. It was stopped; no APK success is claimed. The temporary native
project and generated dependency Gradle/CMake outputs were removed to recover
space. The config plugin's prebuild and manifest/XML checks passed before that
failure. No emulator or physical device was used. Install full Xcode for iOS;
free sufficient disk space before repeating Android assembly. Existing Expo
prebuild also warned that `expo-system-ui` is absent for native automatic style;
no dependency was added as part of this change.

Final mobile response-contract checks: the estimator plus directory submission
suite passed **21 tests** (16 estimator + 5 submission), mobile type checking
passed, and ESLint on those changed files passed. A successful HTTP 200 alone
never displays “Request sent”: the native form requires the shared moderation
endpoint's explicit `ok: true, submitted: true` response. Temporary native build
cleanup recovered disk space to approximately **2.2 GiB free**. The local browser
server was stopped after verification.

## Continuation: additional implementation and verification (2026-12-04)

This section supersedes the earlier final matrix **only for the changes listed
below**. The full master assignment remains incomplete. All pre-existing dirty
changes, including the earlier financial-experience work, were preserved.
No production service, payment, reward, migration, deployment, commit or push
was performed during this continuation.

### Changes delivered in this continuation

- **M01:** Fixed and open-amount requests, with separate descriptions and references, now work through the existing web and
  native creation flows and bearer API. Open amount is SQL NULL, never zero;
  the API requires `open_amount: true` and `amount_minor: null` together.
  Currency, destination, expiration, membership, MFA, creation limits and
  idempotency remain enforced by the existing RPC. Public pages say that the
  payer chooses an amount in the stated currency. They generate no zero-amount
  dialer code and offer no made-up amount to copy. The payer enters the amount
  in their provider's menu. These are one-time requests, not contribution pools.
- Manual reconciliation accepts one existing positive settled incoming RWF
  transaction for an open-amount request, preserving source visibility and
  transaction uniqueness. The ledger row is locked while matching; a retry or
  second request cannot duplicate or reuse its financial record. Web/native
  candidate rows include the actual amount, and matched requests link back to
  the associated transaction. Fixed-amount matching still requires equality.
  Owner assertions and manual matching never become provider confirmation.
- Copying a fixed USD/EUR amount now preserves its decimal precision instead
  of stripping punctuation and accidentally converting `5.01` into `501`.
- **M02:** Native provider/category/search filtering operates on one directory
  snapshot, avoiding a new request for each keystroke or chip change. Native
  recent/frequent lists and web frequent lists reuse the existing RLS-scoped,
  50-event service history. Successful dialer handoff records only the code ID
  and action/outcome, never a filled code, number, amount or payment claim.
- A new **local schema v3** caches only published, previously verified public
  directory entries in the existing per-user SQLCipher database. The cache
  expires after 15 minutes or at an entry's earlier effective end. Clock
  rollback is refused; a successful empty server response clears old entries.
  Only a transport failure permits fallback, never an authorization rejection.
  In-flight results are rejected after the local account runtime changes.
  Private favourites/history are not fetched or stored in this snapshot.
  Cached entries are browse-only: reconnecting and reading current configuration
  is required to open a code. The screen checks again every 30 seconds while
  focused; there is no offline execution or financial replay queue.
- **M03:** The existing Expo config plugin can generate eleven iOS App Intents
  and ten automatic App Shortcuts. Each requires local device authentication
  and opens only a fixed protected workflow: wallets, Pay, send, request, scan,
  expense, income, transactions, services, airtime or utilities. No intent takes
  a financial parameter or returns financial information. Existing Android
  launcher generation remains intact. iOS generation defaults **off**, pending
  a full SDK build and device verification, through plugin option
  `iosAppIntents: true`. This is build configuration, not a remote user flag.
- **M04:** Conflicting simultaneous message balances no longer depend on input
  array order. The app withholds confirmation and estimation for contradictory
  observations, and withholds an estimate when simultaneous ledger effects
  cannot be ordered relative to a balance observation. Invalid/future local
  pending timestamps also withhold the estimate. No sequence is invented.
- **M10/M11:** Request cancellation, owner-marked payment and manual matching,
  plus referral review changes, feed the existing preference-gated notification
  system transactionally. Generic bodies carry no amount, contact, token or
  invitee identity. Request updates go only to the creator; referral updates
  go individually to each participant in their own personal Space. Replayed
  qualification produces no second notification. New event keys are
  `payment_request.activity` and `referral.activity`, in-app enabled and email
  disabled by default, both configurable through existing notification settings.
  Web/native actions resolve to protected request/referral screens with
  constrained IDs; existing authentication and RLS remain authoritative.

### Current module completion matrix

| Module | Initial status at continuation | Current result | Verification | Remaining requirements / release readiness |
|---|---|---|---|---|
| M01 | Implemented but incomplete | Open amounts, actual matching amount, linked-transaction navigation, decimal-safe copy, state notifications | Unit, native form, full SQL/RLS/replay/uniqueness suites; web build | Authenticated full-stack E2E and existing expiry-tick activation rehearsal; authorized provider for verified settlement/partial contributions. Internal testing only |
| M02 | Implemented but incomplete | Provider filtering, recent/frequent history, expiring encrypted browse cache | Native UI, real SQLite/cache, auth-failure/account-change tests; type/lint/export | Official service-code review, physical-device offline/reconnect QA. Internal testing |
| M03 | Implemented but incomplete | Opt-in iOS intent/shortcut source and Xcode source-phase registration; preserved Android launchers | Swift syntax parse, iOS prebuild, native generation tests | Full Xcode build/metadata extraction and device tests; widgets, controls, tiles, pinned/dynamic Android shortcuts and verified HTTPS links still missing. Not release-ready |
| M04 | Implemented but incomplete | Deterministic failure for ambiguous observations/order and future local entries | Estimator boundaries/regressions | Reconciliation UI/device QA and provider balance adapter; no inferred order. Internal testing |
| M05 | Implemented but unverified | Existing capture/ingestion preserved | 151 backend regressions passing | Real devices, sanitized provider coverage and store-policy review. Additional verification |
| M06 | Implemented but incomplete | Existing scoped counterparty/merchant flows preserved | Existing web regression coverage | Shared profile-image visibility/lookup implementation and dedicated device walkthrough remain missing |
| M07 | Implemented but incomplete | Existing tariff/estimate/splitting boundaries preserved | Existing web regression coverage | Official tariff freshness/provider-terms review; no splitting activation. Additional verification |
| M08 | Implemented but unverified | Existing encrypted utility receipts preserved | Parser/utility/backend regressions | Device token sharing/reveal and additional verified formats. Additional verification |
| M09 | Implemented but unverified | Existing wallet switching/filtering preserved | Existing web/mobile regression suites | Device and offline cross-wallet walkthrough. Additional verification |
| M10 | Implemented but incomplete | Request/referral notifications reuse inbox/preferences/protected routing | SQL privacy/preferences + native routing/UI regressions | Phone OTP/identity-linking decisions; notification device delivery and expiry-tick rehearsal. Internal testing |
| M11 | Implemented but incomplete | Attribution/review preserved, review notifications added | SQL review replay/privacy and native routing | Approved qualification/reward rules and reward lifecycle remain missing/disabled; no benefits issued |
| M12 | Implemented but incomplete | Existing console RBAC/MFA/audit preserved | 15 console tests + SQL staff authorization | Full console workflows, unified payment/parser/tariff operational controls still require work |

### Database and compatibility

Four new migrations follow the previously existing future-dated chain. They
were created with `supabase migration new` and renamed to preserve that order:

1. `20270203000000_open_amount_payment_requests.sql`: nullable request amount;
   same create RPC signature and positive fixed-amount constraints; open-amount
   matching with MFA/source visibility and row locking. No existing amounts or
   ledger rows are rewritten.
2. `20270203000100_financial_activity_notifications.sql`: extends the existing
   notification catalogue/defaults and installs internal event triggers. No new
   public notification-write permission or recurring job is introduced. There
   is no retrospective delivery/backfill for old state-change events.

Older fixed-amount clients retain their create contract. Older native clients
may omit open-amount rows they cannot parse; release the updated clients before
advertising this capability. The local v3 migration adds a cache table and
preserves financial rows/outbox operations. Older local-schema clients refuse a
newer database under the existing safety contract; an app downgrade needs the
established local-data recovery workflow, never deletion of unsynced work.

3. `20270203000200_request_descriptions.sql`: nullable payer-visible description,
   extended create/resolver RPCs while preserving the old signatures. The create
   wrapper uses the same lock order and core validation, writes descriptions
   in the creation transaction, and never edits descriptions on idempotent
   replay. Public resolution adds only that requester-authored text. The exact
   callable-function budget and two-tenant allowlist explicitly include these
   two APIs; no broad anonymous table access is added.
4. `20270203000300_payment_request_notices.sql`: bounded, service-only reminder
   and expiry sweep; unique notice events; open-expiry index; extends generic
   notification handling. Reminders occur once when an open request is at least
   one hour old and expires within 24 hours. Expiry notices occur once for
   requests expired within the previous day; older history is not backfilled.
   Processing locks request rows with SKIP LOCKED, retains the derived expired
   state and never changes the ledger. Late manual matching remains supported.

The existing `/api/cron/expire-payment-intents` route also runs this notice
sweep only when `PAYMENT_REQUESTS_ENABLED=true`, scoped by the existing workspace
allowlist. The existing 10-minute scheduler and cron-secret authentication are
preserved. No scheduler was activated locally or in production. Verify that the
existing job is active in the development/release environment before promising
reminders. Notifications go to the requester; no payer contacts are collected
and no unsolicited payer message is sent. Existing notification preferences
apply to both kinds of notice.

No new environment variable, external service or dependency was added. For an
internal iOS test build using Xcode 26 or newer, replace the existing plugin
entry with:

```json
["./plugins/with-native-actions.cjs", { "iosAppIntents": true }]
```

Keep the normal entry/default until native checks pass. Expo Go cannot test
these generated intents. Run a development native build and verify Siri,
Shortcuts discovery, cold/warm launch, sign-in, MFA, lock and cancellation.
Generation uses `openAppWhenRun` compatibility for iOS 16–25 and foreground
`supportedModes` on iOS 26+. A Swift parse is not an SDK type check.

Rollback application features through the existing flags/release procedure.
Retain request/notification/ledger records. Do not restore NOT NULL on amounts
while open-amount rows exist. Old fixed-amount RPC clients remain compatible.
Do not drop the local database to roll back a directory cache upgrade.

### Verification from this continuation

All commands targeted the local workspace or disposable test databases.
Historical results above should not be read as fresh production verification.

| Check | Actual result |
|---|---|
| Web units: `deno test --config web/lib/deno.json web/lib` | 1,190 passed, 0 failed |
| Mobile full Jest | 174 suites / 1,579 tests passed, 0 failed |
| Backend capture/ingestion/reconciliation/notification suites | 151 passed, 0 failed |
| Console: `npm --prefix platform test` | 15 passed, 0 failed |
| Full migration harness on PostgreSQL 17 | 1,306 passed, 0 failed; complete fresh chains, source/tenant isolation, open-amount match/replay and notification privacy/preferences |
| Web/mobile type checking | Passed |
| Web ESLint on affected files | Passed |
| Mobile lint | 0 errors; 11 existing warnings in unrelated partner features |
| Web production build: `npm --prefix web run build -- --webpack` | Passed after replacing a BigInt expression that triggered Next's file-tracer static-evaluation bug; money precision regression tests pass |
| Expo web export | Passed again after the final description and request-view changes |
| Native config plugin tests | 3 passed; Android constrained XML, iOS fixed intents and disabled default |
| iOS prebuild in isolated `/tmp/oneledger-ios-intents-check` | Passed with opt-in enabled; generated source found in application Sources build phase |
| Swift source syntax: `swiftc -frontend -parse` | Passed; no iOS SDK compile or metadata-extraction claim |
| Native iOS build | Blocked: full Xcode/iOS SDK absent; `xcodebuild -version` identifies CommandLineTools only |
| Native Android assembly | Not rerun; unchanged Android generation covered by XML tests. Physical devices/emulators not used |
| Full authenticated browser/API/Auth E2E | Blocked: the local Docker daemon is not running; no disposable Supabase HTTP/Auth stack was started |
| Live provider/callback, actual notification delivery, device accessibility/performance | Not executed; require approved integrations/devices |
| `git diff --check` | Passed |

Focused UI checks cover the explicit payer-choice mode, default fixed-amount
validation, provider/search/category filtering, disabled offline actions and
protected notification routing. Real SQLite tests cover cache expiry, effective
end, clock rollback, revocation, malformed payloads, per-user databases and
local schema preservation. An initial full mobile run failed eight directory
screen assertions because their mocks expected the previous server-filtered
query; the tests were updated for the new snapshot contract and passed. No
production input or customer financial data was used as a fixture.

### Acceptance and release follow-up

The existing AC-01–AC-40 table remains a conservative record: new verification
improves evidence for AC-03/08/10/12/13/14/22/24/29/31/32/35/39, but does **not**
turn incomplete native/provider requirements into passing release gates.
Open-amount, description, reminder and expiry unit/SQL behavior is verified; full authenticated web/mobile flows
remain unverified. All other missing capabilities in the current matrix remain
visible, including unblocked product work; they are not misclassified as
external blockers.

Surface readiness: web/public requests and owner console are for internal
workflow testing; backend changes are for a disposable Supabase branch/sandbox
rehearsal; Android requires device verification; iOS intents remain disabled
and blocked on full SDK compilation/device tests. The ecosystem is **not ready
for public release**.

Next: rehearse the new migrations with real development Auth/PostgREST, walk
fixed/open request creation and cancellation/matching, notification preference
and delivery paths, referral review replay, directory offline expiration and
reconnect, and data export/deletion. Complete the missing
profile-visibility, operational-console and native surfaces listed above.
Obtain provider/callback authorization, commercial reward decisions, domain
association/signing material and physical devices before activating their
corresponding capabilities. Existing pricing, rewards-disabled constraints,
non-custodial architecture and scheduled delivery times were preserved.

Primary references checked: [Expo SDK 58 SQLite](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/),
[Expo config mods](https://docs.expo.dev/config-plugins/mods/),
[Apple device authentication policy](https://developer.apple.com/documentation/appintents/intentauthenticationpolicy/requireslocaldeviceauthentication),
[Apple foreground intent modes](https://developer.apple.com/documentation/appintents/appintent/supportedmodes),
[Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

Description and notice verification: six description/privacy/replay checks and
five bounded notice/concurrency/authorization checks are included in the final
1,306-check SQL run. The intermediate description run caught the intentional
new public resolver missing from the two-tenant allowlist; the allowlist was
expanded only for that minimal capability-token RPC and the final sweep passed.
The mobile workflow now runs the three native action plugin checks in CI.
Actual remote CI execution was not requested or claimed.

Final environment probe: the local Docker context points to the Desktop Unix
socket. The sandbox initially denied socket access; an approved read-only check
outside that restriction confirmed that the Docker daemon is not running.
Full Supabase/Auth browser E2E therefore remains blocked in this environment.
The isolated generated iOS prebuild project was removed after source-phase and
syntax verification; no generated native project was added to the repository.

Important continuation files: four `20270203000*` migrations; the existing
payment-request create/resolve/owner helpers and web/native screens; directory
snapshot/filter/cache helpers and tests; local schema v3 and balance estimator;
notification route mapping and existing expiry cron route; optional iOS config
plugin source/tests; mobile CI workflow; migration/security harness and explicit
public resolver allowlist. The earlier user modifications remain in place.

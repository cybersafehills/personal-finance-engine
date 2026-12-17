# OneLedger commercial release readiness (13 Dec 2026)

Target: public release early January 2027, Rwanda first. Basis: `origin/main` at `58bcb3b8` plus PR #412 head `7a1753e4` (read only). Nothing here was run against production, and no signing, EAS, infrastructure or credentials were touched.

Legend: **Verified** = read in code or run in this audit. **Not verified** = could not be checked from the repository.

## 1. Executive summary

| Area | State |
| --- | --- |
| Subscriptions and billing | **Partly built; no provider is connected.** See the correction below. main has a dark database boundary for verified subscriptions (Growth V2, `20270211000100`); the Apple verification, notification handling, ledger and native StoreKit client were missing and are now in `docs/billing/`. |
| App Store submission | Partly ready. Account deletion and export exist. Terms of service, privacy manifest, subscription disclosures and review notes are missing. |
| Apple developer account type | **Blocker to decide.** The account is Individual. Apple guideline 5.1.1(ix) expects regulated financial services to be published by a legal entity (see section 3). |
| Production security | Strong database posture (RLS on all but 3 tables, 2 of which are tests). Specific gaps listed in section 4. |
| Release QA | Strong automated coverage. Zero physical-device acceptance is recorded. |

## 2. Subscription and monetisation audit

> **Correction (13 Dec 2026).** The first version of this section said no billing code existed and that the plan-to-tier mapping was undecided. That was wrong: the audit read a stale checkout. Main already contains the Growth V2 verification boundary (PR #405, migration `20270211000100`): provider master switches (all off), owner-only purchase intents, `verified_subscriptions` with one current subscription per Space, idempotent provider events, a one-trial-per-customer history, the mapping Personal to `personal_plus`, VIP to `household`, Business to `business`, an entitlement writer behind `reconcile_entitlements`, and an expiry sweep. What is still missing is what the table below marks missing: the provider side (Apple verification and notifications, ledger, native StoreKit, IremboPay). The "StoreKit 2" and "Server-side verification" rows reflect that. See `docs/billing/README.md`.

| Requirement | Finding | Evidence |
| --- | --- | --- |
| StoreKit 2 integration | **Missing.** No IAP library in `oneledger-mobile/package.json`, no native module. | `package.json`, `plugins/` |
| Products and prices | Catalogue only. Personal, VIP, Business at weekly, monthly, yearly (Business has no weekly). RWF prices in `marketing/src/data/plans.ts`, mirrored by `subscription_products` and `subscription_price_versions`, append-only. **No App Store Connect product identifiers exist anywhere.** None were invented. | `docs/native-paywall.md`, migration `20270206000000` |
| Entitlement storage | `workspace_plans` stores free, personal_plus, household, business per workspace. `assigned_by` allows `billing`, but nothing writes it. | migration `20261202000000` |
| Catalogue to tier mapping | **Decided in SQL**: personal to `personal_plus`, vip to `household`, business to `business`, applied only when `reconcile_entitlements` is on for a provider. Still needs the owner to confirm it is the intended commercial mapping. | migration `20270211000100` |
| Seven-day free trial | UI only. `startTrial()` always returns "not available". Eligibility (once per Apple ID) can only be decided by StoreKit and the server. | `features/plan/billing.ts` |
| Restore purchases | Stub: "Restoring purchases isn't available yet." Apple requires a working restore control for any app that sells subscriptions. | `billing.ts` |
| Cancel, expire, retry, grace | Nothing handles these. No state machine exists. | none |
| App Store Server Notifications V2 | **Missing.** No endpoint, no JWS verification, no notification log. | none |
| Server-side transaction verification | **Missing.** | none |
| Cross-platform reconciliation | **Missing.** Android and web would need the same ledger. | none |
| IremboPay web checkout | **Missing.** The only "Irembo" reference is a USSD provider-name classifier in the pay module. Not verified: whether IremboPay offers recurring billing. | `web/lib/pay/scan/handoff_test.ts` |
| Duplicate payment and entitlement prevention | **Missing.** | none |
| `billingAvailable()` | Hard-coded `false`, so a UI flag cannot enable payment. This is a correct safety default. | `billing.ts` |

### Policy risks that shape the design

1. **Digital subscriptions in the iOS app must use in-app purchase** (App Review 3.1.1). Offering IremboPay checkout inside the iOS app, or linking to it, risks rejection. External purchase links are permitted only in specific storefronts, and Rwanda was not verified as one of them. Web purchase can exist, but the iOS app should only unlock what the account already holds (guideline 3.1.3(b), multiplatform services). Confirm the current wording before submission.
2. **RWF pricing on the App Store is not verified.** Apple sells in fixed price points per storefront. The catalogue prices (for example RWF 1,500 weekly) may not match an available point. Check in App Store Connect before treating the catalogue as final.
3. **Paid Apps Agreement, banking and tax** must finish processing before any IAP can be tested in production. The banking submission is already in progress.
4. **Weekly, monthly and yearly** are all auto-renewing subscriptions in one subscription group. A group allows upgrades, downgrades and one trial per group per Apple ID.
5. Yearly is described as twelve monthly payments with no discount. The paywall disclosure must show the renewal period, price and cancellation path next to the purchase button.

### Recommended build order (needs owner approval of the open decisions)

1. Decide the catalogue-to-tier mapping and the product identifiers. Create products in App Store Connect.
2. Migration: `billing_transactions` with `unique (store, original_transaction_id)`, plus `billing_events` as an idempotent log keyed by `notificationUUID`. A single entitlement row per workspace, written only by a service-role function.
3. Edge function verifying JWS signed by Apple's chain, handling ASSN V2 types (SUBSCRIBED, DID_RENEW, DID_FAIL_TO_RENEW with grace, EXPIRED, REFUND, REVOKE, GRACE_PERIOD_EXPIRED).
4. Client: StoreKit 2 via a native module, `appAccountToken` set to the workspace id so the server links purchases without trusting the client, then server verification before granting access.
5. IremboPay webhook with signature verification, writing to the same ledger.
6. Reconciliation job comparing the ledger with Apple's Get All Subscription Statuses.

These steps were **not** implemented in this pass. They depend on decisions 1 and 2 above and on a native module that belongs to the device-build track.

## 3. App Store submission readiness

| Item | Finding |
| --- | --- |
| Export compliance | `usesNonExemptEncryption: false` is set. The app uses SQLCipher and HTTPS. Standard encryption of this kind is normally exempt, but the owner should confirm the declaration. |
| Privacy manifest | **No app level `PrivacyInfo` configuration.** Expo modules ship their own manifests. The app should declare required-reason API categories it uses through `ios.privacyManifests` in app config (file timestamp, user defaults, disk space, system boot time are the usual set). This touches native config, so it was left for the device-build track. |
| Privacy nutrition labels | Not drafted. Data collected includes email, phone number, financial info (transactions, balances), contacts (only on tap, not stored), identifiers (push token), diagnostics. Draft needed. |
| Account deletion in app | **Verified.** `(app)/delete-account.tsx` with request, 30 day grace, cancel, and export. Server side `execute_account_deletion` behind `ACCOUNT_DELETION_EXECUTE_ENABLED`. Not verified: that both flags are on in production. A subscription cancellation notice should be added once billing exists, because deleting an account does not cancel an Apple subscription. |
| Privacy policy | Web `/legal/privacy` and `/legal/android-privacy` exist. |
| Terms of service | **Missing.** No terms page on web or marketing, and no link from the paywall. Required for auto-renewing subscriptions. Legal text needs the owner or counsel. |
| Subscription disclosures | Missing until billing exists (price, period, renewal, cancellation, trial terms, restore). |
| Financial functionality disclosure | Needed in review notes: OneLedger reads MoMo SMS and records, and builds USSD strings for the user to dial. It does not hold funds, move money, or give credit. State this plainly. |
| Review demo account | Not prepared. Needs a sandbox account with sample data and the working restore flow. Reviewers cannot receive Rwandan SMS or OTPs, so a password only account is required. |
| Rwanda first distribution | Not verified. Set the app availability to Rwanda in App Store Connect and add regions later. Confirm Rwanda is selectable. |
| Accessibility | Roles and labels are present in the screens read. Touch targets are at least 44 points on the paywall. Dynamic Type and VoiceOver on a device are unverified. |
| Localisation | The app copy is English. Kinyarwanda and French are not present. Decide whether launch requires them. |

### Organization versus Individual account

The current plan is an Individual account (`docs/mobile-apple-developer-setup.md`). Apple's guideline 5.1.1(ix) says apps in highly regulated fields such as banking and financial services should be submitted by a legal entity that provides the service. OneLedger does not hold funds, but it handles financial data, records mobile money activity, and sells subscriptions. This is a judgement call that App Review makes, and a rejection costs days. **Recommendation: publish under an organization account**, because:

- a rejection on this ground late in December would threaten the January date;
- an Individual account cannot be converted, and an app transfer reworks push keys and entitlements;
- the seller name shows the owner's legal name publicly, which matters for a finance product.

An organization account needs a registered legal entity and a D-U-N-S number, which can take days to weeks. **Start it now if the entity exists.** I cannot determine the entity or legal advice from the repository, so this is a recommendation, not a finding.

## 4. Production security readiness

| Area | Finding |
| --- | --- |
| RLS | **Verified.** 204 migrations. Only three tables lack RLS: `auth_login_attempts` (intentional: all grants revoked from anon and authenticated, service role only) and two test fixtures. |
| Tenant isolation | Workspace membership helper (`is_workspace_member`) is used in policies. A migration test harness exists. A two-account household test is still listed as outstanding in project notes. |
| Authentication | Mobile sign-in has rate limiting and login lockout. Not verified: MFA enforcement beyond the `mfa_required` field. |
| API rate limits | Present on sign-in, pay intents, document downloads, role changes, waitlist. Not present on every mobile route. Branch `feat/launch-rate-limits-and-uptime` exists with `rate_limit_buckets`, unmerged. |
| Session revocation | **Gap.** Mobile `signOut` uses `scope: "local"` only. There is no "sign out of all devices" control, and nothing revokes sessions after a password reset. For a finance app, add a global sign-out and revoke on password change. |
| Webhook authentication | Cron routes use timing-safe comparison. Inbound email uses a timing-safe signature check. `ingest-momo` authenticates with a per connection `x-ingest-key`. The future ASSN and IremboPay endpoints must verify signatures before parsing. |
| Secrets | Not verified in the dashboard. No secrets found in code by this audit, and I did not run a dedicated secret scanner. Run one before launch. |
| Logging | Structured logs in edge functions record event names and counts. A grep found no logging of tokens or phone numbers, but this is not exhaustive. |
| Notification privacy | **Not verified.** Push message text is built outside the sender function. Confirm lock-screen previews do not show amounts or counterparties, or respect the in-app privacy mode. |
| Financial integrity | Transactions are idempotent on ingest and a reconciliation function exists. Statement and ledger checks were previously verified in project history. |
| Rwanda data protection | Law No. 058/2021 covers personal data. Requirements to confirm with counsel: registration with the National Cybersecurity Authority, a lawful basis for cross-border storage (authorisation or an adequacy route), and processor contracts. The hosting region of the new Supabase Pro project is **not verified** and must be chosen with this in mind. The Supabase project region cannot be changed after creation. |

## 5. Release acceptance matrix

Status key: AUTO = automated test exists and passes (see section 6). DEVICE = needs a physical iPhone. Nothing in the DEVICE column has been executed.

| # | Area | Automated | Physical device | Acceptance criterion |
| --- | --- | --- | --- | --- |
| 1 | Onboarding | AUTO: screen tests | DEVICE | New user reaches Home with one connected source in under 5 minutes, on cellular |
| 2 | Authentication | AUTO: session and sign-in tests | DEVICE | Sign in, biometric unlock, lockout after repeated failures, expired session recovery |
| 3 | Financial records | AUTO | DEVICE | Edit, categorise, search, export. Totals match web |
| 4 | Wallet management | AUTO | DEVICE | Add, rename, archive account. Balance reconciles |
| 5 | Budgets | AUTO | DEVICE | Create, overspend warning, rollover |
| 6 | Financial insights | AUTO | DEVICE | Insights match the underlying data, no stale numbers |
| 7 | USSD payment utilities | AUTO: string builders | **DEVICE, real MTN and Airtel SIM** | Dial string opens the dialer with correct code and amount. Unwired kinds stay hidden |
| 8 | Subscription management | AUTO only for the stub | DEVICE with sandbox Apple ID | Purchase, trial, restore, cancel, expire, refund, grace, all reflected within 1 minute. **Cannot pass until billing is built** |
| 9 | Offline synchronisation | AUTO: outbox and sync | DEVICE | Airplane mode edits sync once, no duplicates, conflict case resolved |
| 10 | Notifications | AUTO: server side | DEVICE with real APNs | Delivery, tap routing, no sensitive text on lock screen |
| 11 | Accessibility | AUTO: label and role checks | DEVICE | VoiceOver, 200% text, reduce motion, contrast in both themes |
| 12 | Account management | AUTO | DEVICE | Change password, global sign-out, delete request, cancel deletion, export file saves |
| 13 | Error handling and recovery | AUTO | DEVICE | Offline banner, server 5xx, expired token, retry without data loss |

## 6. Automated results observed in this audit

Run on the PR #412 head (`7a1753e4`), in a read only worktree.

- Mobile TypeScript (`tsc --noEmit`): **passed**.
- Mobile jest: **238 suites, 2,177 tests passed** (87 s).
- Web, Deno and migration tests were **not** re-run here. The project notes record them green on main, and PR #412 does not change them.

None of these results are physical-device evidence.

## 7. Blockers and decisions (ordered)

1. **Billing does not exist.** Decide the tier mapping and product IDs, then build the section 2 ledger, verification and notifications. Estimated as several PRs. Apple Paid Apps agreement must also finish.
2. **Apple account type.** Decide Individual versus Organization now.
3. **Terms of service** text and links.
4. **Privacy manifest and nutrition labels** (native config, device-build track).
5. **Rwanda data protection** review and the hosting region of the new Supabase project.
6. **Session revocation:** global sign-out and revoke on password change.
7. **Notification content privacy** check.
8. **Physical device acceptance** on the native candidate, then merge PR #412. It stays unmerged until then.
9. Merge or retire `feat/launch-rate-limits-and-uptime`.
10. Confirm RWF price points exist in App Store Connect.

## 8. Improvements completed in this pass

See section 9 for the one code addition (a dark Apple product-ID registry with tests). Otherwise this pass is audit and planning only. The reasons: billing needs two owner decisions first, and the other fixes touch native configuration that is reserved for the device-build track.

## 9. Amendment: annual subscriptions

Yearly was never missing from the code. The section 2 text above listed it, but the build order did not say so explicitly. This section does.

### Audit of the existing yearly implementation (verified)

| Layer | State |
| --- | --- |
| Catalogue (`marketing/src/data/plans.ts`) | All eight products exist: Personal and VIP weekly, monthly and yearly; Business monthly and yearly (no Business weekly). |
| Database (`subscription_products`, `subscription_price_versions`) | The same eight products, constrained so Business weekly cannot exist. |
| Live yearly prices | 48,000 / 72,000 / 180,000 RWF, which is twelve monthly payments with no discount. **Superseded 15 December 2026**: the owner approved 40,000 / 60,000 / 150,000; see `docs/billing/annual-pricing-activation.md`. |
| Website and app | Pricing page, paywall and growth selection handle yearly. A marketing link choosing VIP yearly survives into the app. Analytics events carry `interval` including yearly. |
| Tests | `catalog-invariants.test.ts` asserts eight products and that yearly equals twelve months. |
| Billing engine, entitlements, renewals, providers, admin console billing views | **Do not exist for any interval.** Yearly is therefore not "unsupported", it is simply covered by the same missing work as weekly and monthly. |

### Proposed annual prices (not active)

Personal 40,000, VIP 60,000, Business 150,000 RWF per year. Each equals exactly ten months of the monthly price, which matches the stated two months of savings. They differ from the live yearly prices above, and replacing them changes three things the owner must approve together: `PRICE_HISTORY_RWF`, a published price version (the table is append-only, so a change cannot be undone), and the "twelve months, no discount" invariant test and pricing copy.

I recorded them as constants only (`PROPOSED_YEARLY_RWF`), not as a database draft. A draft row in an append-only table could never be removed if the figures change.

### Apple product IDs

No product-ID registry existed. I created `marketing/src/data/apple-products.ts` with the three yearly IDs you gave, each marked `proposed`. **The five weekly and monthly IDs were not provided, so they are not listed.** The obvious pattern is `me.oneledger.<plan>.<interval>`, but I did not assume it. Please confirm them, and the registry will then hold all eight. Nothing reads the registry to enable payment.

### Trial design and abuse prevention (specification, not built)

- Put **all eight products in one Apple subscription group**, ranked Business above VIP above Personal. Apple grants an introductory offer once per Apple ID per group, so switching between weekly, monthly, yearly or plans cannot start a second trial. Separate groups per plan would allow trial hopping.
- Apple's eligibility is authoritative on iOS. Introductory offers apply to auto-renewing subscriptions, and which durations an offer supports (including a seven-day free trial) must be confirmed in App Store Connect for each product. Not verified.
- The server must also record `trial_consumed` per user and per workspace, set from verified transactions and notifications, so that web (IremboPay) and Android cannot grant a second trial. A trial on one platform marks the user ineligible on the others.
- The client must never decide eligibility. `billingAvailable()` stays false and the existing trial UI stays hidden until the ledger exists.

### Completion checklist for yearly across the billing build

Ledger and entitlement writer (interval stored per transaction); ASSN V2 handling of yearly renewal, grace and refund; paywall disclosure of the yearly renewal price and date; onboarding selection (already carries yearly); subscription management view; analytics (already carries yearly); console read model (already lists yearly via `console_pricing_catalogue`); IremboPay one-year period handling; tests for each yearly path. All of these except the three marked "already" are blocked on the same decisions as the rest of billing.

## 10. Phase 3: entitlement integrity, billing isolation and release validation

Branch `docs/commercial-release-readiness`, PR #419. Everything is dark: no live billing, no published prices, no applied production migrations, no Apple products created, no deploy.

### Completed in Phase 3

| Area | Result | Detail |
| --- | --- | --- |
| Sandbox / production isolation (was release-blocking) | Fixed in the database | `docs/billing/sandbox-isolation.md`, migration `20270315000200` |
| Parked-payload retention | Implemented | migration `20270315000300`; resolved payloads scrubbed after 30 days (minimum 7); open payloads never auto-scrubbed; ledger and audit immutable and payload-free |
| Forecasting entitlement | Corrected, backward compatible | `docs/billing/entitlement-audit.md`; gate is a no-op while `ENTITLEMENTS_ENABLED` is off. **Phase 4 correction: it is ON in production**; the forecast surfaces stay unreachable because `INTELLIGENCE_ENABLED` is off |
| Eight catalogue features | Audited, not enforced | no unambiguous boundary exists; see audit table |
| Free-tier policy | Matrix written, no numbers invented | `docs/billing/free-tier-policy.md` |
| Concurrency | Proven in the harness | two simultaneous purchases for one Space produce one current subscription |
| Native handover | Updated | `docs/billing/handover.md`: environment routing, error states, sandbox verification |
| Console contract | Written | `docs/billing/console-contract.md` |

### Entitlement matrix (stored tier to what it unlocks)

| Entitlement | free | personal_plus (Personal) | household (VIP) | business |
| --- | --- | --- | --- | --- |
| automated_ingestion, multiple_sources, categorization_rules, scheduled_reports, extended_history | no | yes | yes | yes |
| **cash_flow_forecast** (advanced forecast) | no | **no (changed)** | **yes (changed)** | yes |
| shared_space, space_members, shared_goals, shared_inbox, source_sharing | no | no | yes | yes |
| multi_account_workspace, finance_roles, approvals, bills, reconciliation, professional_reports, audit_retention | no | no | no | yes |

Own ledger, export, deletion and security are never behind a plan.

### Review of PR #419

- Migration order (**corrected in Phase 4**): the original claim of "no duplicate versions, clean trial merge" held only against the `main` of that day. After #431 merged, `20270216000000_billing_ledger_and_audit` collided with `20270216000000_notification_approval_separation`, a silent half-apply hazard. The billing migrations are renumbered to `20270315000000`, `...000100`, `...000200`, `...000300`, and Phase 4 adds `20270315000400`; all are later than every version on `main` (newest `20270226`) and than every open PR (newest `20270227`, #433).
- Replaced functions (each is a deliberate `create or replace`, bodies diffed against the previous version): `create_subscription_intent` (twice), `expire_verified_subscriptions`, `console_billing_*`. The 8-argument `apply_verified_subscription_event` is kept as a production-only wrapper.
- Privileged functions: every new function is `security definer` with `search_path` pinned; billing writers are `service_role` only; console reads require `view_billing` and MFA and return masked ids and no payloads; new tables have RLS on and no browser grants.
- Dependency: one runtime dependency added (`@apple/app-store-server-library@3.1.0`); lockfile also drops some `dev` flags; `npm audit --omit=dev --audit-level=high` clean.
- Feature flags: all default off (`BILLING_APPLE_ENABLED`, `BILLING_RECONCILE_ENABLED`, `BILLING_REPROCESS_ENABLED`, `subscription_provider_controls.*`, `ENTITLEMENTS_ENABLED`, `plan_enforcement_controls.enforce`).
- Remote CI at the Phase 2 head `a812e7c9`: all 9 checks passed (Deno, migration chain, web build, android, check, e2e/accessibility, three npm audits). Phase 3 commits are validated below and then re-run remotely after push.

### Residual security concerns

1. No genuine Apple payload has been verified end to end. Synthetic tests prove our logic, not compatibility.
2. The sandbox allowlist is service-role managed; an operator error adding a real customer's Space would let sandbox events change its plan. Mitigation: the allowlist insert is explicit and audited by the database log; add a console view before launch.
3. Open parked payloads are retained indefinitely by design. Owner to set a maximum age and a manual review process.
4. Payloads are protected by Supabase storage encryption and service-role-only access; there is no additional application-layer encryption. Decide whether that suffices.
5. The home insight glimpse (derived from the forecast) is not gated.
6. Supabase region and Rwanda data-protection review are still open (section 4).

### Go / no-go recommendations

| Decision | Recommendation | Why |
| --- | --- | --- |
| Merge PR #419 | **Go after owner review** | dark, additive, harness and Deno green; merging changes nothing for customers |
| Apply migrations `20270216`..`20270219` to production | **Go after merge, owner-authorised**, with all provider controls still off | additive; verified on a disposable Postgres 17 |
| `ENTITLEMENTS_ENABLED` | **Already `true` in production (found in Phase 4). Owner to review, do not change blindly.** | Gates are live. Review `workspace_plans` before changing anything; if Free Spaces are being refused features they use today, that is a present customer impact, not a future one |
| Enable plan-limit enforcement | **No-go** | Free has no rules in the database |
| Activate annual prices | **No-go until owner approval** | checklist in `annual-pricing-activation.md` |
| Enable Apple billing in production | **No-go** | needs native client, App Store Connect products, real sandbox payload verified, Paid Apps agreement |
| Enable Apple billing in staging/TestFlight | **Go once Codex staging and products exist** | with sandbox allowed and the test Space allowlisted |
| Public release in early January 2027 | **At risk** | the critical path is Apple product setup plus native StoreKit plus device acceptance, none of which is in this repository's control |

## 11. Phase 4: commercial policy resolution and integration readiness

Branch `feat/commercial-phase4` (stacked on PR #419's head plus current `main`). Everything is still dark. See `docs/billing/phase4-handover.md` for the evidence, the migration compatibility report, the production configuration inventory, and the activation and rollback procedures.

| Area | Result |
| --- | --- |
| Policy | Matrix verified against the code: `docs/billing/commercial-policy-matrix.md`. One real conflict (Business user count) and three stale statements found and corrected. |
| Eight features | Classified basic versus advanced in `docs/billing/entitlement-audit.md`. No new enforcement: the one unambiguous allocation was already enforced. Missing features specified (`business-cash-flow-spec.md`). |
| Sandbox | A database switch, an allowlist guard and audit were added, so the allowlist is no longer the only boundary. App Review runbook and staging requirements written. |
| Unresolved events | 30-day flag and 90-day review implemented (dark). Nothing is auto-deleted. |
| Console | Read-only sandbox view added; reconciliation-discrepancy contract written for the Console V4 agent. |
| Merge effect | **Merging PR #419 applies its migrations to production automatically** (CI green on `main` triggers `supabase db push --include-all`). |

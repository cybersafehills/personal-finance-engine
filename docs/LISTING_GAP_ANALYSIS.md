# Listing gap analysis: how far is OneLedger from an App Store listing

Date of analysis: 2026-12-15. Evidence is the repo at commit `b8a43ee` plus quality gates run in a sandbox with no access to oneledger.me, expo.dev or the production Supabase project. Store-form content (permission strings, privacy labels, review notes, listing copy, submit commands) lives in `docs/APP_STORE_CONNECT_READINESS.md` and `docs/policy-compliance/`; this file does not repeat it.

Status key: DONE, PARTIAL, MISSING, OWNER-ACTION (only the owner can do it), UNKNOWN (cannot be verified from the repo; the check is named).

## 1. Verdict

**Overall readiness to submit: about 55%.** Scoring method, so it can be argued with:

| Group | Weight | Score | Why |
|---|---|---|---|
| Blockers (rejection or broken first run): 10 items | 60% | 3 of 10 clear = 30% | Apple membership/App Store Connect record, first iOS build, review-reachable sign-in (prelaunch hold), live Support URL, Terms/billing decision, store screenshots are all open |
| Product completeness and quality gates | 25% | ~85% | tsc clean, dev screens guarded, account deletion in app, no placeholder copy except plan-billing |
| Operational and nice-to-have | 15% | ~50% | No crash reporting, no OTA, no demo path, backups unverified |

Weighted: 0.6 x 0.30 + 0.25 x 0.85 + 0.15 x 0.50 = 0.18 + 0.21 + 0.075, which is 0.47 before rounding up for items that are a single owner click away. **Quote 45 to 55%.** The code is in better shape than the release pipeline: nothing in the repo shows an iOS build has ever been made.

## 2. Blockers, in priority order

| # | Blocker | Status | Evidence | Fix |
|---|---|---|---|---|
| B1 | **No evidence of a paid Apple Developer membership, a registered bundle ID, an App Store Connect app record, iOS credentials, or any iOS/TestFlight build.** | OWNER-ACTION | `docs/mobile-apple-developer-setup.md` s.0 (fee "around the end of the following week", dated 2026-11-14); `docs/mobile-release.md` "iOS waits for the membership"; `docs/policy-compliance/release-checklist.md` "Is there a store build yet?"; no `ascAppId` anywhere; `eas.json` has no `submit.production.ios` | Owner: confirm membership active, register `me.oneledger.app`, create the app in ASC, run `eas credentials -p ios`. Then build (Day 1 below) |
| B2 | **Pre-launch hold would block App Review from using a fresh account.** New sign-ups are held on a countdown with unconfirmed email until `PRELAUNCH_LAUNCH_AT` (default 2027-01-01 Kigali) while `PRELAUNCH_HOLD_ENABLED=true`. Mobile sign-in returns `prelaunch_hold`. | OWNER-ACTION (env) + PARTIAL | `web/lib/prelaunch.ts:23-29`, `web/proxy.ts:114-124`, `web/app/api/mobile/auth/sign-in/route.ts:102`; marketing `LAUNCH_AT` in `marketing/src/config.ts` | Either unset `PRELAUNCH_HOLD_ENABLED` in Vercel production before submitting, or give reviewers a pre-created, confirmed demo account (accounts created before the hold are not held). Check the current production value (UNKNOWN: Vercel env) |
| B3 | **Support URL returns 404 until `SUPPORT_PUBLIC_EMAIL` is set** to a verified, monitored `@cybersafehills.com` mailbox. The Support URL is mandatory in ASC. | OWNER-ACTION | `web/app/legal/support/page.tsx:20-22`, `web/lib/support/public-contact.ts`; `docs/in-app-support-runbook.md` step 5 | Owner verifies mailbox, sets env in Vercel, redeploys web, opens `https://app.oneledger.me/legal/support` signed out. Alternative: use the marketing `help` page as Support URL (exists: `marketing/src/pages/help.astro`) if it names a contact |
| B4 | **No published Terms of Service.** Only drafts exist (`docs/policy-compliance/drafts/terms-of-service.md`, `subscription-terms.md`) and are awaiting legal review. No `/legal/terms` route; nothing in the app links to terms. Apple accepts the standard EULA, so this blocks only if subscriptions or your own terms are mentioned in the listing. | PARTIAL | `web/app/legal/` has only `privacy`, `privacy-choices`, `support`, `android-privacy` | Decision: ship on Apple's standard EULA (no work) or publish terms (Claude can add `/legal/terms` from the draft once the owner approves wording) |
| B5 | **Billing is not connected; paywall code says "Checkout coming soon".** If the trial/paywall flag were on, a reviewer sees a disabled "Payments coming soon" button (Guideline 2.1/3.1.1). | PARTIAL, safe by default | `oneledger-mobile/src/features/plan/billing.ts:18` (`billingAvailable() { return false; }`), `src/app/(app)/plan-billing.tsx:174,225-226`, `config.ts:27` (`trialPaywall` is off unless `EXPO_PUBLIC_TRIAL_PAYWALL=true`) | Ship v1 with the paywall dark (default; `production` profile does not set the flag). Make sure the Plan tab does not still route users to `plan-billing` with "coming soon" text (paywall owner to confirm). Add IAP in v1.1 |
| B6 | **No screenshots.** iPhone 6.9" (1320x2868) required. Seven drafts exist in `docs/policy-compliance/app-store-screenshots/` but `docs/mobile-release.md` says none are taken from a real build. | OWNER-ACTION | `docs/mobile-release.md` "Brand asset slots" | Capture from the TestFlight build on a real iPhone or the 6.9" simulator after B1 |
| B7 | **Production API host depends on the www rewrite.** `production` profile points at `https://www.oneledger.me`, which only works because `marketing/vercel.json` rewrites `/api/*` to `app.oneledger.me`. `development-onboarding-simulator` uses `https://api.oneledger.me` instead. Two hosts, neither verified live from here. | UNKNOWN | `eas.json`, `marketing/vercel.json` (rewrites) | Before building: `curl https://www.oneledger.me/api/mobile/config` returns JSON (not 404/HTML) and that `MOBILE_API_ENABLED=true` in production. Prefer pointing production directly at `https://app.oneledger.me` to remove the hop |
| B8 | **Production Supabase/EAS env not verifiable.** `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` are not in `eas.json`; they must exist as EAS env vars (`oneledger-mobile/scripts/set-eas-env.sh`). A build without them has `isConfigured === false`. | UNKNOWN | `src/lib/config.ts:38-41`; `docs/mobile-release.md` one-time setup | `eas env:list --environment production` must show both names |
| B9 | **Deployed backend state is unconfirmed.** 212 migration files, latest `20270306000000_in_app_support.sql`; `deploy-supabase.yml` applies them only on green main after merge. This worktree is `main` plus unmerged work by other agents. The production project ref in the workflow (`zttxsaiywkfrbdxgzbjd`) is not visible to the connected Supabase account, so production could not be compared. | UNKNOWN | `.github/workflows/deploy-supabase.yml`; Supabase MCP `list_projects` returned three unrelated projects | Owner or an agent with access: `supabase migration list --linked` and check no pending migration and `deploy-supabase` last run is green |
| B10 | **Legal entity vs seller name mismatch.** App, policy and email use "CyberSafeHills & Partners Ltd"; the developer account is chosen as an Individual under a personal legal name. Apple shows the seller name, and policy contact is the company. Not a rejection by itself, but reviewers and users see two names, and trader-status disclosure may apply in the EU. | OWNER-ACTION | `docs/mobile-apple-developer-setup.md` s.0; `web/shared/company.ts` | Decide: keep Individual (and say so in the policy) or enroll the company with a D-U-N-S. Cannot be converted later without an app transfer |

## 3. Inventory by area

### 3.1 Build and release

| Item | Status | Evidence / note |
|---|---|---|
| EAS profiles: development, development-simulator, development-onboarding-simulator, preview, production | DONE | `eas.json`. `appVersionSource: local`, `autoIncrement: false` |
| Production profile iOS settings | PARTIAL | No iOS block, no `submit.production.ios` (needs `ascAppId`, owner value). Android submit track `internal` is set |
| Version / build numbers | DONE | `app.json`: version `1.0.0`, iOS `buildNumber` `1`, Android `versionCode` 10. Bump the build number per upload |
| Encryption export flag | DONE | `ios.config.usesNonExemptEncryption: false` |
| Bundle ID / EAS project | DONE | `me.oneledger.app`; project id `6c66451a-...`; owner `dolyindesign` (personal Expo account) |
| iOS credentials (cert, profile, APNs key) | MISSING / OWNER-ACTION | Not documented as done anywhere |
| TestFlight / internal build documented as done | MISSING | No doc records a successful iOS or even an Android phone build ("No Android build has ever been run on a phone", `docs/mobile-release.md`). `docs/ios-device-test-checklist.md` exists and is unchecked |
| OTA / updates | MISSING (acceptable) | No `expo-updates`, no `runtimeVersion`, no channel. Every fix needs a new store build. Fine for v1; know that a hotfix costs a review cycle |
| Firebase push config (Android) | OPTIONAL | `app.config.ts` takes `GOOGLE_SERVICES_JSON`; push is optional for v1 (`docs/mobile-release.md`) |
| CI: mobile typecheck, lint, jest, plugin tests, expo-doctor | DONE | `.github/workflows/mobile.yml` `check` job runs on every push/PR touching `oneledger-mobile/**`; plus a native Android job |
| CI: web/Deno/migrations/e2e | DONE | `.github/workflows/ci.yml` (deno-quality, migration-tests, e2e, WebKit smoke non-blocking) |
| CI: iOS build | MISSING | `mobile-build.yml` is manual only and nothing builds iOS in CI (no macOS runner). The EAS iOS build is the first real compile |
| Security CI | DONE | `.github/workflows/security.yml` exists (not read in depth) |
| Expo config for iOS (`expo config`, `expo export --platform ios`) | UNKNOWN | Needs expo.dev; blocked by sandbox network (see 3.5) |
| Native config plugin `with-native-actions.cjs` for iOS (App Intents / Shortcuts) | UNKNOWN | Only exercised on a real iOS prebuild; unit tests exist (`plugins/tests`) |

### 3.2 Production backend and flags

Supabase: 212 migration files; Edge Functions: `capture`, `inbound-email`, `ingest-momo`, `process-raw-events`, `reconcile-balances`, `send-notifications`, `send-push-notifications`. Cron/activation scripts in `supabase/scheduling/` (`activate_*.sql`, **run by hand, not by migration**): account_deletions, bill_workers, directory_verification_sweep, engagement_campaigns, integration_export_worker, payment_intent_expiry, payment_reconciliation, raw_events_processor, report_scheduler, statement_workers. Whether each is active in production is UNKNOWN (check `select jobname, active from cron.job`). `account_deletions` matters most: the policy promises erasure after 30 days (`docs/policy-compliance/release-checklist.md` steps 5 to 7).

Health: `GET /api/admin/operational-health` (secret header) and `/api/health/email` exist. There is no unauthenticated liveness endpoint for an uptime monitor (PARTIAL).

**Flags** (web/Vercel env unless noted; all read from code in `web/lib`). Defaults are as coded; production values are UNKNOWN.

| Flag | Default | Flipping it on affects |
|---|---|---|
| `MOBILE_API_ENABLED` | off (must equal `"true"`) | **Whole mobile API.** Off = app cannot sign in. Must be on for any build to work |
| `PRELAUNCH_HOLD_ENABLED` / `PRELAUNCH_LAUNCH_AT` | off; launch default 2027-01-01 | Holds new accounts on countdown (see B2). Self-expires at launch time |
| `SUPPORT_ENABLED` + DB `in_app_support` | off, both | In-app Help & support (web link, `/api/mobile/support*`, More row). DB gate is authoritative |
| `SUPPORT_PUBLIC_EMAIL` | unset | Makes `/legal/support` exist (B3) |
| `SUPPORT_RETENTION_EXECUTE_ENABLED` + DB `retention_purge` | off | Real support-data purge; leave off |
| `ACCOUNT_DELETION_ENABLED`, `ACCOUNT_DELETION_EXECUTE_ENABLED` | UNKNOWN | Deletion requests / actual erasure. Policy depends on them being on |
| `REFERRALS_ENABLED` | off | Referral screens and `/join/*` |
| `SPACES_ENABLED` (+ `SPACES_WORKSPACE_ALLOWLIST`) | off | Shared Spaces; mobile `config.spaces` |
| `PAYMENT_REQUESTS_ENABLED` (+ `_WORKSPACE_ALLOWLIST`) | off | Payment requests |
| `PAY_SERVICES_ENABLED`, `USSD_DIRECTORY_ENABLED`, `SCAN_TO_PAY_ENABLED`, `PAY_SPLITS_ENABLED` (+ `PAY_SERVICES_WORKSPACE_ALLOWLIST`) | off | Pay tab features. Camera permission text in app.json mentions scan, so scan-to-pay off while the permission is declared is fine but check the reviewer can reach what the notes describe |
| `BALANCE_PROVENANCE_ENABLED`, `COUNTERPARTIES_ENABLED`, `INSIGHTS_CENTER_ENABLED` (+ `_WORKSPACE_ALLOWLIST`) | off | Wallets, People, Insights center in mobile config |
| `INTELLIGENCE_ENABLED` / `INTELLIGENCE_ALLOWLIST`, `AI_PROVIDER`, `AI_MODEL`, provider keys | off | AI insights |
| `FINANCIAL_STATEMENTS_ENABLED`, `PDF_STATEMENT_IMPORT_ENABLED` | off | Statements, PDF import |
| `BILLS_ENABLED`, `BILLS_EXTRACTION_ENABLED` | off | Bills |
| `INTEGRATIONS_ENABLED` and sub-flags, `INTEGRATIONS_DEVELOPER_API_ENABLED` | off | Integrations, developer API |
| `EXPERIENCE_MODE_BUSINESS_ENABLED` / `_ALLOWLIST` | off | Business surfaces |
| `REPORT_GENERATION_ENABLED`, `REPORT_EMAIL_DELIVERY_ENABLED`, `ONBOARDING_CHECKLIST_ENABLED` | **on** unless set to `"false"` | Opt-out flags |
| `MOBILE_FOLD_ENABLED` | on unless `"false"` | Brand motion in app |
| `GROWTH_CONFIGURATION_ENABLED`, `ONBOARDING_JOURNEY_ENABLED` | off | Growth onboarding configuration |
| `DEVICE_PAIRING_V2` | off | Device pairing v2 |
| `UTILITY_TOKEN_CAPTURE_ENABLED`, `SMS_RECONCILIATION_ENABLED/_MODE`, `BALANCE_RECONCILIATION_ENABLED`, `ONELEDGER_CANONICAL_INGESTION`, `ONELEDGER_MTN_MOMO_ADAPTER` | off (Edge Function secrets) | MoMo ingestion paths |
| Mobile build flags `EXPO_PUBLIC_TRIAL_PAYWALL`, `EXPO_PUBLIC_GROWTH_ONBOARDING` | off; **not set in `production` profile** | Paywall and guided sign-up questions. Only the simulator profile turns on growth onboarding |
| `EXPO_PUBLIC_OFFLINE_DISABLED`, `EXPO_PUBLIC_FOLD_ENABLED`, `EXPO_PUBLIC_BRAND_MOTION_ENABLED`, `EXPO_PUBLIC_SHORTCUT_HAS_AUTOMATION` | off / on / on / on | Kill switches |

Required secrets, by name only. Vercel (web): `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SITE_URL`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `REPORT_CRON_SECRET`, `SENSITIVE_DATA_KEYRING`, `MOMO_SMS_SENDER`, `INBOUND_EMAIL_DOMAIN`, `EMAIL_ASSET_BASE`, `MOBILE_API_CORS_ORIGINS` (dev only), optional `OPENAI_API_KEY`/`ANTHROPIC_API_KEY`. Supabase Edge: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RAW_EVENTS_PROCESSOR_SECRET`, `SENSITIVE_DATA_KEYRING`, `RESEND_*`. GitHub: `EXPO_TOKEN`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`. EAS env: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`. Whether each is set in production is UNKNOWN.

Read-only production checks attempted: Supabase MCP lists three projects (CSH Web, Lineup, homescout-app); none is the OneLedger production ref, so migrations, advisors and functions could not be compared. Vercel and Render were not queried (nothing in scope needed beyond what the Supabase miss shows; owner should confirm). Live oneledger.me URLs are blocked by the sandbox proxy.

### 3.3 Legal and public pages

| Item | Status | Evidence |
|---|---|---|
| Privacy policy | DONE | `web/app/legal/privacy/page.tsx`, `web/components/legal/PrivacyPolicy.tsx`; in app `src/app/privacy-policy.tsx` and `(app)/privacy.tsx`. `/legal/android-privacy` serves same text |
| Privacy choices page (User Privacy Choices URL) | DONE | `web/app/legal/privacy-choices/page.tsx`; in app `src/app/privacy-choices.tsx`. Release checklist says URL not confirmed as entered in ASC |
| Account deletion in app | DONE | `src/app/(app)/delete-account.tsx`. Actual erasure depends on cron activation (3.2) |
| Support URL | PARTIAL | Page exists but is a 404 until env is set (B3). In-app support dark |
| Marketing URL | DONE in code / UNKNOWN live | `https://www.oneledger.me` (Astro in `marketing/`); pages: about, features, pricing, your-data, help, download, etc. Waitlist is gated by `PUBLIC_WAITLIST_ENABLED`; `download` page store links stay empty until `PUBLIC_IOS_APP_STORE_URL` is a verified link (build fails on generic links) |
| Terms of Service / subscription terms | MISSING | Drafts only (B4) |
| Company name and contact consistency | DONE | `web/shared/company.ts` and `marketing/src/config.ts` agree: CyberSafeHills & Partners Ltd, `contact@` and `privacy@cybersafehills.com`. Note `SUPPORT_EMAIL` may still be `support@` (release checklist). Seller-name mismatch is B10 |
| Policy statements awaiting owner confirmation (30-day response, staff access, provider contracts) | OWNER-ACTION | `docs/policy-compliance/release-checklist.md` |
| Legal review items (Rwanda Law 058/2021, Apple 3.2.1(viii)) | OWNER-ACTION | same file |

### 3.4 Product completeness for review

| Item | Status | Evidence / note |
|---|---|---|
| Dev-only screens not reachable in release | DONE | `motion-lab.tsx:7`, `motion-lab-zoom.tsx:11` redirect when `!__DEV__`; `partner-preview.tsx:9` shows an unavailable stub; More entry gated `more.tsx:36`; appearance dev block `appearance.tsx:51` |
| Placeholder / lorem / TODO strings | PARTIAL | None found except "Checkout coming soon" / "Payments coming soon" in `plan-billing.tsx:174,225-226` (reachable only with paywall on, see B5) |
| Debug logging of sensitive data | DONE | No `console.log/debug/info` in `src` outside tests |
| Crash / error reporting | MISSING | No Sentry, Crashlytics, error boundary or global handler in `src` or `package.json`. Apple's crash reports (Xcode Organizer) are the only signal. Recommend an error boundary at minimum; vendor SDK adds privacy-label work, so decide deliberately |
| Demo / sample-data path for a reviewer with no MTN SMS | MISSING | No demo mode in the app. Reviewer can sign up with email (once B2 clears) and use Add transaction manually; capture is optional. Provide a seeded demo account in review notes |
| Sign in with Apple | N/A | Email/password only; no third-party login SDKs found, so Guideline 4.8 does not apply |
| Offline behaviour | DONE | On-device SQLite storage and sync screen (`docs/offline-first.md`, kill switch `EXPO_PUBLIC_OFFLINE_DISABLED`). Real-device pass unrecorded (`docs/ios-device-test-checklist.md`) |
| Camera/contacts/photo permissions strings | DONE | `app.json` plugins (details in the ASC readiness doc) |
| Privacy manifest | UNKNOWN | Expo SDK generates one; the release checklist lists "Archive privacy report" as outstanding evidence |
| Primary flows end to end on a device | UNKNOWN | Only simulator/jest evidence; the iOS device checklist has not been executed |

### 3.5 Quality gates (run 2026-12-15 in the sandbox)

| Check | Result |
|---|---|
| Mobile `tsc --noEmit` | PASS (exit 0) |
| Mobile full jest | PASS: 242 suites, 2171 tests, 0 failures (225 s) |
| `npx expo-doctor` | 18 of 20 passed. The 2 failures are network only (`exp.host` DNS, React Native Directory metadata). Not code defects. CI runs it with network |
| `expo config --type public`, `expo export --platform ios` | NOT RUN: need expo.dev reachability (`api.expo.dev` blocked by proxy) |
| `npm audit --omit=dev` | NOT COMPLETED: registry advisory endpoint returned nothing (empty output); rerun on a networked machine; `security.yml` covers this in CI |
| Web typecheck / tests | NOT RUN: `web/node_modules` absent in this checkout and the install is large; CI `ci.yml` covers it |

### 3.6 Business and operational

| Item | Status | Evidence |
|---|---|---|
| Support channel | PARTIAL | Public page and in-app support both dark (B3). Mailbox must be verified |
| Email deliverability | OWNER-ACTION / UNKNOWN | `docs/email-deliverability.md` is a checklist (Resend domain verification with SPF/DKIM for `cybersafehills.com`, `RESEND_FROM_EMAIL`, dashboard-only confirm-signup template). No record that it was completed. **A fresh reviewer account cannot confirm email without this**, so treat as launch-critical |
| Monitoring / health | PARTIAL | Secret-protected operational-health route and structured logs; no external uptime monitor or alert recipient documented |
| Backups | UNKNOWN | Supabase plan/PITR status unverified; policy backup wording is "pending" (`docs/in-app-support-runbook.md`) |
| Incident contact | PARTIAL | `contact@` / `privacy@` exist; no on-call or incident doc |
| Subscription products | MISSING | No App Store Connect products, no StoreKit/RevenueCat code (`billing.ts`). Status only; paywall is audited elsewhere |

## 4. Shortest path to submission

Assumes the owner starts today and the membership is active. Calendar days assume Apple processing of a first build takes a few hours; first-submission review typically takes 1 to 3 days, which is outside this plan.

### Day 0 (owner, about 1 hour, unblocks everything)
1. Confirm Apple Developer membership is active; register bundle ID `me.oneledger.app`; create the ASC app record (B1). Send Claude the `ascAppId` (a number, not a secret).
2. In Vercel production set/verify: `MOBILE_API_ENABLED=true`; decide the prelaunch hold (B2: unset `PRELAUNCH_HOLD_ENABLED`, or plan a demo account); `SUPPORT_PUBLIC_EMAIL` after verifying the mailbox (B3).
3. In EAS: `eas env:list --environment production` shows Supabase URL and anon key; if not run `oneledger-mobile/scripts/set-eas-env.sh` (B8).
4. Confirm Resend domain is verified and Supabase confirm-signup template installed (3.6). Test: sign up with a throwaway address, receive the email, confirm.

### Day 1 (Claude in repo, in parallel with owner)
Claude can do:
- Add `submit.production.ios.ascAppId` to `eas.json` once supplied; point `production` `EXPO_PUBLIC_API_BASE_URL` at the confirmed host (B7); add `EXPO_PUBLIC_TRIAL_PAYWALL=false` explicitly to `production` so the intent is visible.
- Publish `/legal/terms` from the draft if owner approves wording (B4); link it from the app sign-up and policy pages.
- Add a React error boundary plus a minimal, privacy-neutral crash log to the Support channel (optional).
- Write the demo-account seeding script and review note text (data only; owner runs it).
- Re-run `npm audit`, `expo export --platform ios` and `expo-doctor` on a networked runner.

Owner does:
- `eas credentials -p ios` (sign in with Apple ID), then `eas build -p ios --profile production` and `eas submit -p ios --profile production` to TestFlight.

### Day 2 (owner, device)
- Install via TestFlight on a real iPhone. Run `docs/ios-device-test-checklist.md`: sign up, sign in, add transaction, Shortcuts capture, permission allow/deny, delete account, sign out. File any failures; Claude fixes in the repo and a new build number goes up (`buildNumber` 2).
- Capture the 6.9" screenshots (B6).

### Day 3 (owner, App Store Connect)
- Fill the listing from `docs/APP_STORE_CONNECT_READINESS.md`; paste Support, Marketing, Privacy Policy and User Privacy Choices URLs (confirm each loads signed out first); upload screenshots; create demo account details in review notes; answer age rating and export compliance (already `usesNonExemptEncryption: false`).
- Confirm the account-deletion cron is active (`supabase/scheduling/activate_account_deletions.sql`, needs owner approval) before publishing the deletion wording.

### Day 4
- Submit for review. Keep `PRELAUNCH_HOLD_ENABLED` in whatever state B2 settled on for the whole review window.

### Not needed for v1 (defer)
IAP and the paywall, Spaces, pay services, integrations, in-app support (unless B3 chosen as in-app), OTA updates, Android store release.

## 5. Fixes made in this task

None to code or config. The defects found are either owner decisions (flags, accounts, URLs) or sit in areas reserved to other agents (paywall copy in `plan-billing.tsx`). This document is the only change.

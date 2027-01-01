# OneLedger iOS 1.0: release ledger

Re-baselined 17 December 2026, about 00:45 Kigali, against live GitHub, App Store Connect, the production
database (read-only) and Vercel (variable names only, never values). **Nothing was changed in any of them.**
Engineering gates finished the same night, about 02:45. Outside systems were not read again.

This is the only readiness document. Copy, screenshots and review notes live in
[store materials](ios-1.0-store-materials.md); engineering evidence lives in
[the candidate record](ios-1.0-release-candidate.md). Where they differ from this file, this file is current.

**Verdict: ready to freeze once CI passes on the RC merge commit.** See "Freezing the SHA".

**Superseded for source baseline on 20 December 2026: `1.0 SOURCE NOT YET CONSOLIDATED`.** See "Source consolidation, 20 December" below. The 17 December verdict above was written before `main` and a local testers branch moved on; it does not describe the current source.

**Superseded on 21 December 2026 by "Final release audit, 21 December" below.** That section is the current baseline. Older sections are kept for history; where they disagree, the 21 December section wins.

**Superseded on 23 December 2026 by "Build 4 readiness, 23 December" below.** It was current until 25 December.

**Superseded on 25 December 2026 by "Build 5 readiness, 25 December" below.** It was current until 27 December.

**Superseded on 27 December 2026 by "Build 6 readiness, 27 December" below.** That section is the current one. Everything after it is history.

## Build 6 readiness, 27 December

Read 27 December 2026, about 10:00 to 13:00 Kigali, from GitHub, Expo, the live database, Vercel and App Store Connect. The review changed nothing in them; the build and upload came after, with the owner's yes. Details: [reports](../ios-build6/README.md).

| Item | Value |
|---|---|
| Build 5 assignment | 12 of 25 areas verified (48%), 6 done but not verified, 6 partly done, 1 not done |
| In TestFlight now | 1.0.0 (7), commit `385d93f4`, tag `ios-1.0.0-7`, Expo `b8b847dd`, uploaded 28 December 19:44 Kigali. Owner and Testers only. Its three iPhone checks passed. [Record](../ios-build6/8-build-7-record.md) |
| Build 6 | 1.0.0 (6), tag `ios-1.0.0-6`, Expo `affcb6e3`, uploaded 27 December 12:59 Kigali. Owner and Testers only. [Record](../ios-build6/5-build-6-record.md) |
| Before it | 1.0.0 (5), commit `074edb42`, tag `ios-1.0.0-5`, Expo `99d488c5`. Owner and Testers; 67 sessions, no crash reported |
| Build 5 iPhone tests | 1 passed (MT-03), 1 failed (N-08), 54 not run |
| Build 6 iPhone tests | 10 passed (V-01 to V-05, V-08, N-08, MT-16, MT-21, MT-23), 2 failed (MT-08, see B6-10; MT-07, see B6-11) and then passed on Build 7, 52 of 64 not run. On 28 December the owner accepted all 52 on his own testing. V-06 was seen on the Free plan only. V-07: one goal alert arrived on Build 6, but alerts were not on before the update. [Results](../ios-build6/6-test-and-submission-plan.md) |
| Build 6 candidate | `main` at `6ff89e4fdd559ecf54835e80185814037e9ca6e1`. Approved by the owner, tagged, built, inspected and uploaded |
| Next valid build | 1.0.0 (8), only if a fault must be fixed |
| Source | Everything meant for 1.0 is merged. [Changes](../ios-build6/2-build-5-to-6-changes.md) |
| Tests | Every blocking suite passes on the candidate. 6 Safari website tests fail in a step that does not block |
| Live services | Database 277 of 277; website `929f825d`; console `eb9e788e`; 21 jobs succeeding. No deployment needed first |
| Plans | Four: Free, Personal, Personal Plus, Business. Six subscriptions |
| Score | 73.6% on 28 December; 63.7% on 27 December; 60.4% before. Target 95% |
| Evidence, 99 checks, records merged | 15 fully proven, 74 partly, 10 not run |
| Open findings | P0 0, P1 0, P2 13, P3 17 |
| Gates | 8 pass, none fails, 5 not proven (28 December) |
| Apple risk today | HIGH until the six subscriptions go in with the version |
| Launch switch | Off, read live. It holds website accounts only |

| Verdict | Condition or reason |
|---|---|
| BUILD 5 ASSIGNMENT REMAINS INCOMPLETE | iPhone tests and subscription pictures |
| BUILD 6 SOURCE CONSOLIDATED | One commit holds everything |
| GO — BUILD 6 | Done, with the owner's yes. [Record](../ios-build6/5-build-6-record.md) |
| POTENTIAL FINAL BINARY — DEVICE QUALIFICATION PENDING | If no P1 iPhone test fails |
| NO-GO — APP STORE SUBMISSION | The owner's questions are open and five gates are not proven |
| NO-GO — PUBLIC LAUNCH | Not approved by Apple; [launch points](../ios-build6/7-public-launch.md) |

C is the last recorded score, before Build 5 was made. D is today. E is D once these records are merged. F waits for the iPhone tests.

| Category | Weight | A: before Build 4 | B: after Build 4 | C: 25 December | D: now, checked | E: after records | E, weighted | F: final |
|---|---|---|---|---|---|---|---|---|
| Security, authentication and isolation | 12 | 61.1% | 66.7% | 66.7% | 66.7% | 66.7% | 8.00 | 72.2% |
| Core functionality | 12 | 56.2% | 68.8% | 68.8% | 68.8% | 68.8% | 8.25 | 75.0% |
| Financial accuracy | 10 | 62.5% | 67.5% | 67.5% | 65.0% | 65.0% | 6.50 | 70.0% |
| Privacy | 10 | 55.6% | 61.1% | 58.3% | 61.1% | 61.1% | 6.11 | 80.6% |
| Apple App Review compliance | 10 | 39.6% | 43.8% | 47.9% | 58.3% | 58.3% | 5.83 | 75.0% |
| Stability and performance | 10 | 32.1% | 35.7% | 32.1% | 32.1% | 32.1% | 3.21 | 50.0% |
| Subscriptions, credits and monetization | 8 | 46.9% | 62.5% | 65.6% | 75.0% | 75.0% | 6.00 | 78.1% |
| Backend and production | 8 | 40.6% | 78.1% | 78.1% | 78.1% | 78.1% | 6.25 | 78.1% |
| Native iOS | 6 | 33.3% | 79.2% | 62.5% | 62.5% | 62.5% | 3.75 | 87.5% |
| UI, UX and accessibility | 6 | 45.8% | 58.3% | 58.3% | 58.3% | 58.3% | 3.50 | 58.3% |
| App Store Connect and review materials | 5 | 25.0% | 28.6% | 42.9% | 71.4% | 71.4% | 3.57 | 85.7% |
| Testing, CI and release management | 3 | 50.0% | 100.0% | 90.0% | 60.0% | 90.0% | 2.70 | 95.0% |
| **Overall** | **100** | **47.6%** | **61.0%** | **60.4%** | **62.8%** | **63.7%** | **63.68** | **73.6%** |

### Open before submission

1. B4-03: closed 28 December. Build 7 is attached to the App Store version.
2. B4-05: run the [iPhone tests](../ios-build6/6-test-and-submission-plan.md). On Build 6, 10 of 64 have passed and two failed (MT-07, MT-08); both passed on Build 7. The owner accepted the rest on 28 December. The owner says the testers' part is done, 27 December; their results are not here yet.
3. B4-29: closed. N-08 passed on Build 6 on 28 December. It failed on Build 5.
4. B4-04: done 28 December. Six subscription review pictures uploaded and read back.
5. B6-10: on the Free plan, creating a budget fails without saying that a plan is needed. Found on the owner's iPhone, 28 December. Fixed on main in PR #563. B6-11: spending does not count in a budget made on the iPhone, because categories can only be linked to a budget on the website. Fixed on main in PR #565. Both passed on Build 7, 28 December: closed. B6-01: closed. App Privacy was published on 27 December with Analytics added to Purchase History.
6. Owner: seller question. On 28 December the owner decided to wait for Apple's reply about a company account before submitting. Settled the same day: encryption answer confirmed; grace period 3 days, sandbox only; Streamlined Purchasing stays on.


## Build 5 readiness, 25 December

Read from GitHub, Expo, the live database, Vercel and App Store Connect. Details: [reports](../ios-build5-certification/README.md).

| Item | Value |
|---|---|
| In TestFlight | 1.0.0 (5) since 25 December, for Owner and Testers. Before it: 1.0.0 (4), commit `8f5dbb42`, tag `ios-1.0.0-4`; 38 sessions, no crash reported |
| Build 5 | Commit `074edb42`, tag `ios-1.0.0-5`, Expo `99d488c5`. Signed app inspected. The scores below are from before this build |
| Live services | Database 273 of 273; website `18037286`; no deployment needed first |
| Open findings | P0 0, P1 7 (one waits only for Build 5), P2 14, P3 11 |
| Apple risk today | CRITICAL |

| Verdict | Condition or reason |
|---|---|
| BUILD 4 ASSIGNMENT REMAINS INCOMPLETE | iPhone tests and App Store pages |
| BUILD 5 SOURCE CONSOLIDATED | Merged as `074edb42` |
| GO — BUILD 5 | Done: checks passed and the owner said yes |
| POTENTIAL FINAL APP STORE 1.0 BINARY | Four plans stay, and no iPhone test fails |
| NO-GO — APP STORE SUBMISSION | Six P1 findings are open |

| Category | Weight | A: before Build 4 | B: after Build 4 | C: now, checked independently | D: after today's work | D, weighted |
|---|---|---|---|---|---|---|
| Security, authentication and isolation | 12 | 61.1% | 66.7% | 66.7% | 66.7% | 8.00 |
| Core functionality | 12 | 56.2% | 68.8% | 68.8% | 68.8% | 8.25 |
| Financial accuracy | 10 | 62.5% | 67.5% | 67.5% | 67.5% | 6.75 |
| Privacy | 10 | 55.6% | 61.1% | 58.3% | 58.3% | 5.83 |
| Apple App Review compliance | 10 | 39.6% | 43.8% | 47.9% | 47.9% | 4.79 |
| Stability and performance | 10 | 32.1% | 35.7% | 32.1% | 32.1% | 3.21 |
| Subscriptions, credits and monetization | 8 | 46.9% | 62.5% | 65.6% | 65.6% | 5.25 |
| Backend and production | 8 | 40.6% | 78.1% | 78.1% | 78.1% | 6.25 |
| Native iOS | 6 | 33.3% | 79.2% | 62.5% | 62.5% | 3.75 |
| UI, UX and accessibility | 6 | 45.8% | 58.3% | 58.3% | 58.3% | 3.50 |
| App Store Connect and review materials | 5 | 25.0% | 28.6% | 42.9% | 42.9% | 2.14 |
| Testing, CI and release management | 3 | 50.0% | 100.0% | 50.0% | 90.0% | 2.70 |
| **Overall** | **100** | **47.6%** | **61.0%** | **59.2%** | **60.4%** | **60.43** |

### Open before submission

1. Done: the owner keeps the four plans.
2. Done: Build 5 is in TestFlight.
3. Run the [iPhone tests](../ios-build5-certification/6-test-and-submission-plan.md). None has been run.
4. App Store Connect: Build 5, pictures, App Privacy and notes are done (25 December). The six subscription pictures were added on 28 December.
5. Owner decides on the seller question, encryption, grace period and Streamlined Purchasing.


## Build 4 readiness, 23 December

Read about 22:00 to 23:00 Kigali from GitHub, App Store Connect, the live database and Vercel. Nothing was changed in them.

| Item | Value |
|---|---|
| Release branch | `main`. `release/ios-1.0-rc` is out of date |
| Build 3 source | `22286ec5` |
| Candidate content | `main` at `0d17ce69`, plus #542 and #544 |
| Next build | 1.0.0 (4). No Build 4 exists |
| Live database | 270 updates, latest `20270415000000`. #542 adds `20270416000000` |
| Live website, console, public site | Website and public site `0f7cff7d`, both deployed that evening. Console `2b298026`. Website and console need one more deploy |

### Decisions by the owner, 23 December

- Four plans stay: Free, Personal, Personal Plus (`vip` IDs) and Business, monthly and yearly.
- 1.0 is sold in **Rwanda only**. This replaces the five countries. App Store Connect still has to be changed.
- Sign-up no longer asks for country or currency. Rwanda and RWF are saved. The time zone is still asked.

### Score

The same 99 checks were marked at the start and at the end of the session. A check that was not run scores 0.

| Assessment Category | Weight | Initial Score | Current Score | Weighted Contribution | Status |
|---|---|---|---|---|---|
| Security, authentication and isolation | 12 | 61.1% | 63.9% | 7.67 | Below 95% |
| Core functionality | 12 | 56.2% | 64.6% | 7.75 | Below 95% |
| Financial accuracy | 10 | 62.5% | 67.5% | 6.75 | Below 95% |
| Privacy | 10 | 55.6% | 58.3% | 5.83 | Below 95% |
| Apple App Review compliance | 10 | 39.6% | 41.7% | 4.17 | Below 95% |
| Stability and performance | 10 | 32.1% | 35.7% | 3.57 | Below 95% |
| Subscriptions, credits and monetization | 8 | 46.9% | 53.1% | 4.25 | Below 95% |
| Backend and production | 8 | 40.6% | 59.4% | 4.75 | Below 95% |
| Native iOS | 6 | 33.3% | 33.3% | 2.00 | Below 95% |
| UI, UX and accessibility | 6 | 45.8% | 58.3% | 3.50 | Below 95% |
| App Store Connect and review materials | 5 | 25.0% | 28.6% | 1.43 | Below 95% |
| Testing, CI and release management | 3 | 50.0% | 85.0% | 2.55 | Below 95% |
| **Overall** | **100** | **48%** | **54%** | **54.22** | **Below 95%** |

Evidence, 99 checks: fully verified 9 (9%); partly verified 71 (72%), mostly automated tests without an iPhone; not run or missing 19 (19%).

Nothing reaches 95% because Build 4 does not exist, so no iPhone test has been run; the website and console need one more deploy; and App Store Connect still holds the old listing. More code cannot raise these.

### Open before submission

1. Merge #542 and #544, then freeze and tag one commit.
2. Deploy the website from it, deploy the console, and change the email code length to 6.
3. Schedule the billing and credit jobs.
4. Build, inspect the signed app, and upload to TestFlight.
5. Run the 26 iPhone tests, the new tests and the update tests in the [test sheet](../ios-build4-submission/07-iphone-tests.md).
6. In App Store Connect: reviewer account and notes, listing, pictures, six subscriptions, Rwanda only, App Privacy, Build 4.

**24 December submission target is at risk:** a cancelled test plan ends about 24 hours after it is bought, so the last test cannot finish before 25 December.

## Final release audit, 21 December

Audited on 21 December 2026, about 00:30–02:30 Kigali. Sources: live git and GitHub, CI on PR #509, App Store Connect (the signed-in session, read only), the production database (read-only `SELECT`s), Supabase function and secret lists (names only), and Vercel (deployments and variable names, never values). **Nothing was merged, deployed, migrated, enabled, published, built, signed or uploaded.** The only App Store Connect change today was expiring build 2, with the owner's approval, before this audit.

### Release state

| Item | Value |
|---|---|
| `origin/main` | `53d553be` (#502 merged 20 Dec 21:53Z). Main CI, Mobile App and Deploy Supabase all succeeded on it |
| `origin/release/ios-1.0-rc` | `5fb1b809` (unchanged since 17 Dec) |
| Build 3 candidate | `origin/claude/ios-1-0-second-build` = **`721f5dddc5e4f1ff4879b680c3a478e9f3909d7c`**, PR #509 into the RC (not merged). Contains all of `main`, plus 136 commits from PRs not yet on `main` |
| CI on the candidate | PR #509: **12 of 12 green**. That covers full mobile Jest (3,374), e2e and accessibility (with #502's utility-route tests), the migration chain (2,802 local), web, console, Deno, both Android builds and 3 npm audits |
| Local Release build | Xcode Release simulator build succeeded on `910982ab` with `ONELEDGER_IOS_ACTIONS=1`. Later commits change JavaScript only |
| Latest TestFlight build | **1.0.0 (1)**, uploaded 17 Dec, from `5fb1b809`, VALID, not expired, internal groups Owner and Testers |
| Build 1.0.0 (2) | Uploaded 20 Dec from an unconfirmed commit (around #494) by no session that admits it. **Expired** in App Store Connect on 20 Dec with the owner's approval |
| Marketing version | `1.0.0` (unchanged) |
| **Next build** | **1.0.0 (3)**. `app.json` `ios.buildNumber` is `"3"` on the candidate; EAS uses `appVersionSource: local` and `autoIncrement: false`. Build numbers 1 and 2 are used |

### Scope decided by the owner for build 3 (20 Dec)

Balance and recurring are in. #487's credits ledger is kept. #495 (partners and referral credits) is in, including its follow-ups: Invite friends always shown, the Pay hint, and the Save On sheet. #449 (merchant posters), #505 (avatars), #506 (notifications go-live), #507 and #508 are in. #412 (widgets, App Intents, controls, quick actions) is **in and switched on** for iOS production. #400 is satisfied by #494's numbers. The paywall's earlier pale design is restored, with the new plan-switch animation. #502 (SMS verification readiness) is in.

### Changes since build 1 that need a retest on a device

216 commits and 644 files changed since `5fb1b809`. Much of the churn is moving English into the i18n tables.

| Area | Retest? |
|---|---|
| Minimal and Classic UI, dock, style picker, posters, Send-money keypad, French switch | Yes |
| Paywall (restored design, animation), weekly plans no longer sold, credit packs (dark) | Yes |
| Push (text only); D2 never device-proven | Yes |
| Sign-up, MFA, phone numbers and SMS (#502), re-sign-in | Yes |
| Set balance and recurring payments (money figures) | Yes, once the server side is live |
| Automatic Tracking (iOS Shortcuts) | Yes |
| Pay, USSD, utilities, scan posters | Yes |
| Widgets, App Intents, controls, quick actions (new) | Yes, new test |
| Referrals, partners, Invite friends | Yes |
| Statement import, support, account deletion | Smoke test only (text changes) |
| Offline and sync | Smoke test |

### Earlier engineering blockers

- **Statement import for a new user:** still works. Accounts are still found through `financial_sources`, but `prepare_personal_import_accounts` (migration `20270318000000`, already in production) creates them first. Unchanged since build 1.
- **StoreKit interrupted purchase:** see "StoreKit, 21 December" below.
- **Push D2 (sign-out and account switch):** correct in code. Sign-out disables push before the session ends. The revocation is queued, sent without a session and retried at launch, on return and on reconnect. Another user's token is refused. Still needs a device test.
- **App lock D3:** correct in code. A passcode counts as protection, the person's choice decides, an unreadable setting keeps the app locked, and the passcode fallback stays.

### Production, 21 December (read-only)

- **Database = `main` exactly** (Deploy Supabase on `53d553be` finished 22:53Z on 20 Dec). The latest migrations are `20270330000000` (notifications go-live) and #502's six `20270401000000`–`…005`, re-checked at the end of the audit.
- **12 candidate migrations are not in production**, all from PRs not yet on `main`:
  - recurring `20270320000000`–`20270323000000`;
  - credits `20270325000000`–`0400`;
  - `20270327000000`;
  - referral credits `20270331000000`;
  - partner counts `20270332000000`.

  No duplicate versions. **`20270325000000` changes `pricing_reserve_credit` from `p_cost` to `p_units`. The deployed web calls `p_cost`, so report generation and bill extraction fail from the moment it lands until web is redeployed.** The web deploy must follow it immediately.
- **Missing in production, called by build 3:**
  - functions `advance_recurring_payment`, `undo_recurring_match`, `claim_welcome_credits`, `partner_count`;
  - table `recurring_payments`;
  - web routes for credits, lender summaries and AI assessments.

  All of these screens are shown only when the server switches them on, so build 3 hides them rather than breaking. **They cannot be tested until the server side is live.**
- **Web** `app.oneledger.me` is on `274f78c4`, one merge behind `main` (#502's web changes to `/api/mobile/config` and `/phones` are not live, though its migrations are). **A web deploy from `main` is due now.** The seven SMS variables were set after that deploy, so they are not live. **www** and the **platform console** are on `7cbcb07c`. Edge functions are identical to `main`, and the app calls none.
- **Billing:** `BILLING_APPLE_ENABLED` and `BILLING_APPLE_ALLOW_SANDBOX` are on and live, and the Apple provider row is on with reconcile and sandbox. So the app's `subscriptions` switch is on for everyone. There are 3 `billing_sandbox_spaces`. A sandbox purchase (TestFlight or App Review) credits only a Space on that list. `plan_enforcement_controls`: `enforce=false`, `four_plan_enabled=false`. `pricing_plan_policy` still has the old plan rows.
- **Push: no path to an iPhone today.** The sender (`send-push-notifications`, through Expo) has no secrets, no cron job calls it, `push_devices` is empty, and `engagement_push` is off. Activation order: APNs key in EAS, then `NOTIFICATION_CRON_SECRET`, a manual call returning `enabled:false`, `PUSH_NOTIFICATIONS_ENABLED=true` (plus `EXPO_ACCESS_TOKEN` if enhanced security is on), a device test, then a one-minute schedule. Each step needs the owner's approval.
- **Other switches:** `notification_controls.engagement` on, with 7 active campaigns. `phone_sms_control.enabled` off. Database MFA enforcement on. In-app support on.

### Subscriptions, 21 December

- **App Store Connect:**
  - Group `22711285` "OneLedger Membership" has 8 products. **All 8 are missing metadata, and none has a review screenshot.** Each has an en-US localization and a one-week free trial.
  - Monthly and yearly now match #494:

    | Plan | Monthly | Yearly |
    |---|---|---|
    | Personal | $0.99 | $9.99 |
    | Personal Plus (`vip`) | $2.49 | $24.99 |
    | Business | $5.99 | $59.99 |

  - The two weekly products remain (`personal.weekly` $0.99, `vip.weekly` "VIP Weekly" $1.99). The app requests all 8 but sells monthly and yearly only. **Do not submit the weekly products.**
  - Business has a one-week trial in App Store Connect; `pricing-policy.ts` now has it too (decision 3).
  - Server notification URL (production and sandbox): `https://app.oneledger.me/api/billing/apple/notifications`, V2.
- **App:** the disclosures are present when billing is on: price, period, auto-renewal, Terms, Privacy, Restore and Manage. A transaction is finished only after the server returns 200. Unfinished transactions are processed at launch and on return to the app.
- **Gating (updated 21 Dec: enforcement is now on, see decision 2):** the app never reads `four_plan_enabled`. With enforcement off, paid tiers give no more than Free apart from the forecast lock and credit notices. The paywall lists differences. **Before selling publicly, enforcement must be switched on, or the paywall copy must match what is enforced (Guideline 3.1.1/2.3).** This is a launch decision, not a source defect.
- **Plan screen with billing off:** #494 removed the gate. With billing off, the plan screen would show USD list prices, a "Secure payment" badge and a disabled button. That can't sell, which is a Guideline 2.1 risk. Billing is on in production, so this is harmless **as long as billing stays on through App Review**. If billing has to be off at review, restore the gate first (`settings.tsx:62`, `groups.ts:72`).

### StoreKit, 21 December

The native suite (`modules/oneledger-store/tests`, real `StoreCore.swift` against Apple's StoreKit test session) ran on `721f5ddd`. Setup: Xcode 27.3, iOS 27.2 simulator, one warm-up launch first, as `run.sh` does. The machine was heavily loaded (load 400–660 on 12 cores).

- **Full suite: 18 of 18, three times.**
- **Interrupted purchase alone: 11 of 12.**
  - In every run, `purchase()` correctly answered "pending".
  - The one failure was the first launch after warm-up. A simulator system service stalled for about 58 seconds, and Apple's test store then granted the product by itself. The test's fixed 1.5-second pause doesn't cover a stall that long. This is the 17 December "owned too early" mode.
  - Classification: **test harness timing under extreme load, not app logic or configuration.**
- Since build 1, the only change to this module is `consumables()` (credit packs). Purchase and interrupted-purchase handling are untouched.
- An interrupted purchase must still be tried in TestFlight.

### Privacy and compliance

- **App Privacy** was published around 14 Dec. Data linked to the person: User Content (messages, support, photos), Financial Info (other, payment), Identifiers (user ID, device ID), Purchases, Contacts, Contact Info (email, phone, name), Usage Data (Product Interaction). Purposes were not re-read for each type; the 17 Dec finding (Product Interaction lacks the Analytics purpose) is unverified, not cleared.
- **New since build 1:**
  - **SMS through Pindo** (#502) is a new processor of phone numbers. Check the policy names it. Phone Number is already declared.
  - **Partner counts** are anonymous daily totals and off by default. The migration says App Privacy must change before counting is switched on.
  - **AI assessment** is off by default and would send ledger data to Anthropic or OpenAI. It needs disclosure and consent (5.1.2(i)) before it is switched on.
- **Manifest:** unchanged (UserDefaults CA92.1, FileTimestamp C617.1, SystemBootTime 35F9.1). The widget extension needs no manifest of its own. No third-party SDKs. No ATS exception.
- **Encryption:** `usesNonExemptEncryption: false` while SQLCipher is on. The owner should confirm the export-compliance answer.
- **`aps-environment`:** not settable from the repo. Check the signed IPA (`codesign -d --entitlements`).
- **Legal pages:** Privacy Policy 200, "Last updated 16 December 2026". Privacy Choices 200. **Terms 200 (was 404).**

### App Store Connect, 21 December

| Section | Current | Status | Action |
|---|---|---|---|
| App Information | Name "OneLedger: Financial Companion", subtitle "Track, Organize & Manage Money", **primary category Finance** (changed 21 Dec), secondary Productivity, age 4+, third-party content declared | COMPLETE | — |
| Pricing and Availability | Free; Rwanda, Kenya, Uganda, Tanzania, DR Congo; new territories off | COMPLETE | — |
| Agreements, tax, banking | Free and Paid Apps active to Dec 2027; bank active | COMPLETE | — |
| Version 1.0.0 text | Promotional text, description, keywords, support and marketing URLs (200), copyright, manual release | COMPLETE | Re-read the description against build 3's features |
| Version 1.0.0 build | **Build 2, expired** | BLOCKED BY BUILD | Attach build 3 |
| Review information | Sign-in required; **demo account empty; notes empty**; contact set | INCOMPLETE | Add the demo account and review notes |
| Screenshots | 10 iPhone 6.1-inch shots plus 1 preview, all from before build 3; no 6.9-inch set | BLOCKED BY BUILD | Recapture from build 3 |
| App Privacy | Published around 14 Dec | INCOMPLETE | Re-check purposes and the SMS processor |
| Accessibility | No declarations | NOT APPLICABLE (optional) | Claim nothing until tested |
| Subscriptions | 8 products, missing metadata, no review screenshots | BLOCKED BY BUILD | Review screenshots from build 3's paywall; submit the 6 monthly and yearly products with version 1.0.0 |
| TestFlight | Build 1 valid; build 2 expired; no beta test information | COMPLETE for internal testing | — |

### Screenshots

- **Recapture from build 3 (6.9-inch, 1320 × 2868):** `01-hero`, `02-home`, `03-transactions`, `04-plan`, `05-goals`, `06-insights`, `07-tracking`, `09-home-full`, `10-plan-full`, `11-pay-full`. All predate the Minimal and Classic changes and the restored paywall.
- **Preview video:** recapture or remove.
- **Create:** one subscription review screenshot (the paywall with prices), used for each product submitted.

### Demo account

None is entered in App Store Connect. It is not confirmed whether the dedicated reviewer account exists. Requirements:
- its Space is on `billing_sandbox_spaces`, so a reviewer's sandbox purchase applies;
- representative data, and no real customer data;
- no staff or referral entitlement that hides the paywall;
- not held by the pre-launch sign-up hold.

The password must stay out of git and out of this file.

### Device tests

- **Still valid:** none for areas that changed (see the matrix above).
- **Must re-run:** sign-up, MFA, app lock (D3), push sign-out (D2, never proven), paywall and purchase, restore, an interrupted purchase in TestFlight, Pay and USSD, Automatic Tracking, Minimal and Classic navigation, French.
- **New tests:**
  - widgets, App Intents, controls and quick actions;
  - SMS phone verification (once SMS is switched on);
  - set balance and recurring payments;
  - referrals and Invite friends;
  - merchant posters;
  - avatars.

### Source changes still required before a final binary

None objectively required, **provided Apple billing stays on in production through App Review.**

The small fixes below were nice to have and are now done (decision 6):
- translate "Press and hold to copy" (`referrals.tsx:114`);
- translate the default "Personal" Space name;
- write "1er" for the first of the month in French;
- map raw server error text such as "fetch failed" to the app's own messages (`api/mobile-api.ts:149`).

### Owner decisions, 21 December

1. **Decided 21 Dec: Apple billing stays on in production through App Review.** The plan-screen gate does not need restoring. If billing is ever switched off before approval, restore the gate first.
2. **Decided 21 Dec: plan limits are enforced at launch. Switched on 21 Dec at 08:25:27 UTC** (the release session reports the owner's "Yes, turn on"). Read back: `four_plan_enabled` true, `enforce` false. Archived: 1 wallet and 1 budget (from November), both in one Space; 0 goals.
   - **Switch:** `plan_enforcement_controls.four_plan_enabled`. Do not use the older `enforce` switch: its `plan_limit_rules` still hold the superseded Free limits (2 wallets, 2 budgets, 1 goal). Follow `docs/billing/four-plan-rollout.md`.
   - **It applies to every Space at once and archives existing items.** Each Free Space keeps one active wallet (the primary one); its other wallets, all active or draft budgets and all active goals are archived, not deleted. The same happens whenever a Space later drops to Free. Turning the switch off, or upgrading, does not bring them back automatically. `docs/plan-limits.md` still says over-limit Spaces are left alone; that is out of date.
   - **Effect expected before the switch (read-only count, 21 Dec):** all 36 Spaces are Free. One has an extra wallet and one has a budget, so 1 wallet and 1 budget would be archived; no goals. One Space has more than one member: they stay, but nobody can be added.
   - **Also starts:** plan credits, the bill-document gate, and the Space-type rule (Business only for organisation Spaces, Personal Plus never for them). The demo account needs a Space that can buy the plan the reviewer is shown.
   - **When:** after the credits migrations and the web deploy, before device qualification, so TestFlight and App Review see the real limits. Owner approval is needed at that moment.
3. **Decided 21 Dec: the two weekly products are not submitted. Business keeps its 7-day free trial, and the policy now includes it.** The candidate refused a Business trial in the database and stored it as paid access with the full 2,500 credits, while App Store Connect offers the trial. Migration `20270402000000_business_trial.sql` records it as a trial. Trial credits are 500 (Personal 60, Personal Plus 250); 500 was chosen by proportion and is the owner's to change. The Terms of Use, the trial rules and the billing docs now say the same.
4. **Decided 21 Dec: #495's referral rules are final** (5 credits a friend after the first, 6-month expiry). `20270331000000` replacing #487's `referral_award` and `referral_terms` is intended.
5. **Decided and done 21 Dec: primary category Finance, secondary Productivity.** Saved in App Store Connect and read back.
6. **Decided 21 Dec: the small French fixes go into build 3.** Done on the build branch: copy hint, the default "Personal" Space name, "1er" dates, and the server's raw "fetch failed" at sign-in.
7. **Decided 21 Dec: #511 (ask people to update from the store) is in build 3.** Only builds that contain it can show the prompt. It is off until `MOBILE_IOS_MIN_BUILD`, `MOBILE_IOS_LATEST_BUILD` and `MOBILE_IOS_STORE_URL` are set on the web project and web is deployed; any failed check shows nothing. Leave them unset through App Review. Not yet seen on a device.

### Next actions, in order

1. Owner decisions: all seven decided on 21 Dec.
2. **The candidate is now `22286ec5`** on `claude/ios-1-0-second-build`: `721f5ddd` plus the Business trial, the French fixes, #511 and the Hide amounts fix (owner approved 21 Dec; the setting was never saved, so amounts showed again after a restart). Not yet seen on a device. The release session reports the 13 pending migrations replayed in production's real order with a schema identical to filename order, harness 2,803 passed, 0 failed. **Frozen 21 Dec with all CI green, and merged:** `release/ios-1.0-rc` = `f81d422b` (#509), `main` = `1c364f9f` (#512). Same tree in all three.
3. **Done 21 Dec:** both merges, as above.
4. **Done 21 Dec, verified read-only:** Deploy Supabase run 50759332589 succeeded; production has 254 migrations, last `20270402000000`, all 13 present. Web is `dpl_2fpKH8Dw2jYGRnZd5upHxUXqkr4K`, READY, from `1c364f9f`, serving `app.oneledger.me` and `api.oneledger.me`; the new `/api/mobile/app-version` answers with no minimum, latest or store link. `credit_controls.enabled` and `four_plan_enabled` are true. Reported by the release session, not read here: `RECURRING_PAYMENTS_ENABLED`, `CREDITS_ENABLED` and `REFERRALS_ENABLED` are true on web.
   - **Still off (read back):** all 5 credit reward rules, all 3 credit packs, the SMS control, and referral rewards (the live "Launch Campaign" has `reward_mode` disabled). No recurring-reminder or referral-sweep cron job exists.
   - **Referral rewards at launch:** 5 credits a friend after the first applies to a free-days campaign (`premium_days`, set per campaign). The separate `referral_qualified` rule (50 credits, off) is for credits campaigns; do not switch it on by mistake.
   - **Open:** whether `REFERRALS_ENABLED` stays on during App Review.
5. **Done 21 Dec, reported by the release session:** App ID `me.oneledger.app.actions` (no capabilities; the source needs none) and App Store profile `JM499FRK38`, active to 15 Dec 2027. No new certificate or key. An APNs key from 17 Dec exists. Whether EAS picks up the profile is proven only by the build.
6. **Built and uploaded to App Store Connect 21 Dec, each with owner approval** (EAS submission `55a7ca65-9b2f-4016-aaf7-45a8239debcc`; not submitted for review). Read back 21 Dec 10:44 CAT: processed (`VALID`), and added to both internal groups with owner approval, "Owner" (1 tester) and "Testers" (2 testers)**:** EAS build `a7ba333e-576c-4db0-9832-45d4c7ca5d1c`, production profile, from `22286ec5`. IPA SHA-256 `1058188eb139db5f123534a9ce3121707159ea2cdfc67364294f1aaeac523a65`.
7. **Done 21 Dec on the signed IPA:** app and widget extension are both 1.0.0 (3), signed for App Store distribution by team 57GGP7DT6W, signatures valid, profiles to 15 Dec 2027, `get-task-allow` false. `aps-environment` is `production`. `ITSAppUsesNonExemptEncryption` is false. iPhone only, English and French, minimum iOS 16.4 (widgets 17.0), built with the iOS 27.1 SDK. The JS bundle contains the update prompt and the per-person privacy key; no server secrets found. Not yet run on a device.
8. TestFlight qualification on a physical iPhone: the device test list above, a sandbox purchase in a Space on `billing_sandbox_spaces`, restore, and an interrupted purchase.
9. Push activation (owner approval), then device test.
10. Recapture screenshots and the subscription review screenshot (owner approval to upload).
11. Demo account, review notes, App Privacy update (owner approval to publish).
12. Attach build 3 to 1.0.0. Add the 6 monthly and yearly subscriptions to the submission. Final submission audit.
13. Owner approval, then submit. Release manually after approval.


## Source consolidation, 20 December

Checked against live git (`git fetch --all`), GitHub PR state and CI on 20 December 2026. **Nothing was merged, pushed to `main` or the RC, deployed, or changed in App Store Connect, EAS or the database.** This section is the baseline the next release audit should inspect.

| Item | Value |
|---|---|
| Final RC SHA (`origin/release/ios-1.0-rc`) | `5fb1b809db4d3791c47a5e1c059509548d095660` (PR #481). Unchanged; no integration done |
| `origin/main` | `a38c27a8626ec69256cfa40edb12c5d509e0ab9a` (PR #499). RC is an ancestor; main has **11 commits the RC lacks**: #484, #488, #494, #499, plus the Android tracking merges (`90d63454`–`ccd81707`) and the `339b8590` merge |
| Local `release/ios-1.0-rc` | `060f8c85`, **153 commits behind origin**, checked out in a worktree with an untracked file. Stale; not the RC |
| Previous TestFlight SHA | **Not established from a distributed build.** The newest build record is commit `85e207ce` ("Testers build: iOS build 3, Android version code 12", 20 Dec 14:18 +0200). It sits on the **local-only** branch `claude/testers-1.0.0-build-3` (tip `82c949b8`), is **not on any remote**, and is not an ancestor of `main` or the RC. Whether build 3 was uploaded to App Store Connect or TestFlight was not checked (no EAS or App Store Connect read was made). The 17 December ledger recorded no TestFlight builds |
| Migrations | No duplicate 14-digit versions on `main` or on the testers branch. Testers branch adds 12 migrations `main` lacks |
| CI on RC `5fb1b809` | CI, Mobile App and Security: success |
| CI on `main` `a38c27a8` | CI, Mobile App: success; Deploy Supabase success |

### What testers' build 3 contains that the RC does not

`85e207ce` is a combined branch, not a reviewed release candidate. It merges these open or recently merged pull requests into `main` plus local work: #449 (merchant posters), #482 and #483, #485, #492, #497 (recurring payments and balance in French), #486 (Android tracking ring), #487 (**draft**, three plans and OneLedger Credits, owner terms of 20 December), #489 (**draft**, onboarding polish), #490 (French), #491 (SMS verification, airtime and electricity USSD), #493 (black and lime logo), #495 (partner offer counts), plus `#499` from main. It has a parallel French catalogue and a 12-migration set not on `main`.

Treat build 3 as **unreviewed mixed work**. Do not use it as the TestFlight baseline for the next audit until its contents are decided.

### Main-only commits and the RC

| Change | Class | Note |
|---|---|---|
| #484 marketing hold and early-access sign-up | OWNER DECISION REQUIRED | Website. Reverses plan and price visibility, consistent with the pricing hold |
| #488 Black + lime app icon | OWNER DECISION REQUIRED | Changes the iOS icon. The ledger's "Store materials" still refers to the earlier icon. Needs store-asset refresh |
| #494 four-plan pricing and entitlements (`Free / Personal / Business`, Credits) | **OWNER DECISION REQUIRED** | Conflicts with the RC's commercial model (Personal, VIP, Business; subscriptions BLOCKED). The RC was not changed to match. Do not finalise StoreKit products against either model until decided. Same tension as draft #487 |
| #499 minimal app style, first-login style picker, Home updates | OWNER DECISION REQUIRED | 130 mobile files differ from the RC. Overlaps the RC's sign-in, lock screen, Home and More top-bar work (#472, #478, #479, #481). Needs a side-by-side decision, not a mechanical merge |
| Android tracking merges (`90d63454`–`ccd81707`) | Android, not iOS 1.0 | Excluded from the iOS candidate |

### Open pull requests that would change the iOS app and are not in the RC

Not assessed one by one. Every open PR below targets `main` (or another open PR), so none is in the RC. Each needs a decision:

- Commercial and billing: #487 (draft), #400 (Free plan allowances, enforcement off)
- Pay and ads: #315 (ads cannot be disabled), #319 and #320 (Pay states)
- System features: #412 (iOS system actions, App Intents, widgets, controls). The ledger lists Siri actions and widgets as NOT SHIPPING
- Recurring payments: #483, #485, #492, #496, #497, #482
- Language: #490, #496, #497, #498, #500
- Verification and USSD: #491, #502 (SMS verification readiness)
- Onboarding: #489 (draft)
- Brand: #493 (Black + lime everywhere; overlaps #488 already on main)
- Partners and ads: #495, #501
- Other iOS-facing: #316, #318, #321–#324 (Home, Transactions, Pay redesign), #449, #486 (Android)

### Stranded and uncommitted work

- **Local-only commits:** `claude/testers-1.0.0-build-3` (`82c949b8`, above all unpushed). Owner: a Claude session on 20 December. Not moved.
- **Dirty worktrees (27 with changes):** most untracked files are docs, drafts or design artefacts. Some are substantial: `feat/ios-system-actions` (47 changes), `claude/native-account-pages` (44), `codex/mobile-foundation` (78), `wip/prelaunch-mobile-privacy` (28), `codex/institution-brand-logos` (29). Not read or touched; owners must decide.
- **Untracked, relevant to iOS 1.0:** `docs/policy-compliance/ios-1.0-build-qualification.md` (in `oneledger-ios-testflight-614314`), `docs/policy-compliance/drafts/oneledger-legal-review-brief.docx` (in `oneledger-app-store-audit-951302`). Neither is in the RC.
- **Stashes (3):** `stash@{0}` on `codex/phase1-foundation` (83 files); `stash@{1}` `temp-revert-for-browser-verification`; `stash@{2}` concurrent Spaces pay work. Not read.

### Open source blockers

1. The owner has not chosen the commercial model (#494 versus the RC's Personal/VIP/Business) or whether #487 is in 1.0.
2. The owner has not decided whether 1.0 is the RC alone or RC plus #499, #484, #488 and the open iOS PRs above.
3. Build 3 (`85e207ce`) is local-only. Its source must be pushed, or replaced by a pushed RC build, before a TestFlight baseline exists.
4. The RC has not been run against the 11 main-only commits, and the open iOS PRs have not been tested together.

### Test status

No integration was performed, so no new suite was run for this baseline. Existing CI is green on the RC and on `main` (above). The 17 December engineering results in "Tests on `89618dd6`" and "Tests after the last changes" still describe the RC's content; they do not cover #494, #499, #484 or #488.

## Candidate

| Item | Value |
|---|---|
| Final RC SHA | Not set. It replaces `c4281d1a09c19caaafcc596dcc1f0385ab1b3a80` (#471), which the owner chose not to freeze. A file cannot hold the SHA of its own commit, so it goes in the last pull request merged into the RC |
| Tested app code | `89618dd6d9e8aa5e0ad1b97bee089cbcff32605a`. The app code added after it, in #472, #474, #477 and the sign-in and lock design pull request, was tested separately, see "Added on 17 December" and "Tests after the last changes" |
| RC before this merge | `7c3f14667a9408d2864d54e90759a99e509c716d` |
| `main` included | Up to `4de7ce45e640984b2787a03629ce185166821168` (#480) |
| `main` now | The same on 17 December, 13:30 |
| Pull requests brought since the baseline | #456, #463, #465, #466, #468, #469, #471, #472, #473, #474, #475, #476, #477, #478, #479, #480, #454 |

Fixes made after the baseline, all in #471:

- **Statement import for new people** (`20270318000000`). Setup creates an account with no source, and import lists only sources. Opening the import page now gives the person's own franc accounts a source. Proven in the app: a new person imported 4 rows, 1 was flagged as a possible duplicate, and the totals matched.
- **Home stuck on "Loading your workspace…"** after sign-up. If the first request for Spaces failed, the app never asked again until it was restarted. It now retries after 1, 3 and 10 seconds, then every 30, and as soon as the connection or the app returns. An old fault, also on `main`. Seen once, after a single refused request (401) whose cause was not found and could not be repeated. Proven by refusing the request on purpose: Home recovered without a restart.
- **From #472:** Home could show "Couldn't sync" on a first sign-in, and an invitation link now opens Home while referrals are off.

Added on 17 December, after #471, by the owner's decision:

- **#472:** the Home and More top bars.
- **#466:** the Express suggestion on Pay. Its card appeared above the form a moment late, so the phone scrolled, cut off its heading and pushed Send to down. Its place was settled by #475, below. Its drawing had no payment buttons and clipped "Express"; both fixed.
- **#475:** that suggestion is now a pop-up in front of Pay, in the app and on the website, instead of the card below Send to. Three faults in it are fixed here and not yet on `main`: on Send money it covered the receiver box it should sit under; a page opened from a link stayed behind it; and it took the place of the Pay guide after its first step, which now has that visit to Pay to itself.
- **#476:** on Express, one small line above Send to with the recorded balance of the paying account. Two faults in it are fixed here and not yet on `main`: it showed the amount with "Hide balances" on, and Send to moved down when it loaded.
- **Guides on the Pay sheet:** on iPhone, every guide that opens the Pay sheet stopped after its first step and left the page hidden from VoiceOver, because iOS refuses a dialog from the app's root while a sheet is up. The guide now uses its own window, as the app lock does. It shows no highlight there, because iOS reports positions inside the sheet from the sheet's own top. Also on `main`.
- **Guides that end on a page with its title in the native header:** they said the item "needs data or setup first". They now show the step's own text. Also on `main`.
- **Savings goals on the website:** an amount typed before the page had finished loading was emptied, and the person was told to enter a valid amount. Nothing wrong was ever saved. This was the Safari goal test that kept failing. A new browser test holds the page's code back until the amount is typed: the old form failed it every time in Chromium and both Safari projects, the new one passed every time.

- **#477, pages opened from links:** a link to a closed app could open a page with nothing behind it. Every link the app accepts now opens on top of Home, with the app closed or open, and waits for sign-in, setup and the app lock.
- **#477, spending alerts:** months before someone started recording counted as zero, so a person whose spending was down could be told it was "78% above your usual pace". Only recorded months are compared now, and at least two are needed. This runs on the server, so it needs the website deploy. Also on `main`.
- **#477, Plan & billing:** on a 6.3-inch iPhone the plan's benefits were cut off, and the free-trial page hid the sentence saying when to cancel. Both now show in full.
- **#478 and #479:** the lock screen matches the launch screen, and sign-in, the security code page and the sign-up journey have day and night looks. Five files overlapped with the RC; its no-passcode text, time limits and sign-out cleanup are kept. Faults found by walking all of it on iPhone 17, fixed here and not yet on `main`: the clock and battery were black on the night look; the company line crossed the drawn path and was hard to read by day; iPhone's Strong Password panel hid the password box.
- **App lock after signing up:** on a phone with app lock on, confirming the email code was met by a Face ID request. The new session arrived before the lock was lifted. The lock is now lifted while nobody is signed in. A saved session that could not be restored stays locked. An old fault, also on `main`. With the lock lifted, a slow sign-out on a bad connection could have shown the old account again for a moment, so after Sign out the app now accepts a session only from a new sign-in or sign-up.
- **Regional preferences** is a page in the app. Before, the row on Your profile opened the website's form. Country, currency, time zone and language are saved to the same record.

### Main and the RC

| Difference | Class |
|---|---|
| #463 (main only): App Experience released to everyone | DOCUMENTATION ONLY. The effect is a server switch, already set in production |
| #465 (main only): motion feedback on the website | MUST JOIN RC (already in the candidate). Not in the iPhone app |
| #469 (main only): CI database image source | MUST JOIN RC (already in the candidate) |
| #456 (open, targets the RC): store copy, screenshots, demo account, Plan status fix | MUST JOIN RC (already in the candidate) |
| #440, #455, #457 to #462, #464, #467 | In the RC |
| #461: plan features, and a plan list that no longer sells features that do not exist | In the RC |
| #470: referral campaigns | In the RC. `REFERRALS_ENABLED` is on for testing since 21 Dec; rewards off. On or off during review: owner to decide |
| #466: suggests Express on Pay | IN THE RC. The owner asked for it on 17 December. It shows only to people on Classic who never chose, at most once a week for a month, and only with `APP_EXPERIENCE_ENABLED`. No migration. Two faults in it are fixed here and not yet on `main`, see below |
| #472 (targets the RC) | MUST JOIN RC. Its sign-in and invitation fixes came in with #471. What it still adds is the owner's correction of 17 December: no Inbox on Home or More, and no Space menu on More |
| #468 (main only): Expo patches | MUST JOIN RC (already in the candidate). The same as #467 except for small indirect patches in the lock file |
| #428: database two-step check | ALREADY REPRESENTED DIFFERENTLY |
| #422, #423, #425: statement amounts, two-step check on membership changes, spreadsheet formulas | ALREADY REPRESENTED. The same code is in the candidate |
| #426: 1,000-row cap | ALREADY REPRESENTED DIFFERENTLY. A later version is in the candidate |
| #454: app lock with a phone passcode, and wording | IN THE RC. The RC's stronger lock stays, and so does its photo picker camera text: `main`'s `false` would remove the camera from the Android app. The contacts wording and one Privacy Policy line (the phone passcode is never received) are taken, approved by the owner on 17 December. Its device report is kept as `ios-device-qa-report-first-session.md` |
| #473: a recorded clip on the website's Pay suggestion | IN THE RC. Website only |
| #475: the Express suggestion as a pop-up | IN THE RC, by the owner's decision on 17 December, with the three fixes above |
| #476: the paying account's recorded balance on Express Pay | IN THE RC, by the owner's decision on 17 December, with the two fixes above |
| #478: lock screen look; #479: sign-in and journey look | IN THE RC, by the owner's decision on 17 December, with the fixes above |
| #480: the website's sign-in page in the same day and night look | IN THE RC. Website only. Came in when main was merged straight into the RC (`49d10717`) |
| #449: merchant posters printed in another layout | POST-1.0. Not in the candidate |
| Other open PRs to main | Not assessed |

#464 is intact: neither #463 nor #465 touches its code.

## Tests on `89618dd6`

With #472, #466 and the fixes above, mobile types and lint are clean and 2,627 mobile tests pass. The other suites must pass again in CI on the commit that is frozen.

### Tests after the last changes

Run here on #454 and #472 to #479 together: mobile types and lint clean, Expo Doctor passed, 2,812 mobile tests, 1,483 web
unit tests, web types and lint, all edge function tests, and 2,447 database checks. StoreKit passed 18 of 18.

### The earlier full run

| Suite | Where | Result |
|---|---|---|
| Mobile: types, lint, Expo Doctor 20/20, plugin tests 3 | CI and here | PASS. Lint has 8 warnings, no errors |
| Mobile Jest | CI and here | PASS, 280 suites, 2,613 tests |
| Database harness, PostgreSQL 17, all 232 migrations | CI | PASS, 2,425 checks. **22 receipt-encryption checks are skipped in CI** ("deno not installed" in its log) |
| The same, with those 22 | Here | PASS, 2,447 checks. Run before the last two app fixes; no database file changed since |
| Edge functions | CI | PASS, 332 tests |
| Web | CI | PASS, 1,472 unit tests, lint, types, build |
| Console | CI | PASS, 72 tests, lint, types, build |
| Browser tests, Chromium (required) | CI | PASS, 312 tests: 311 first time, 1 only on a retry (deleting a statement needs a full hold) |
| Browser tests, WebKit and Mobile Safari (optional) | CI | **4 FAILED**, 11 passed only on a retry, 14 skipped, 486 passed. CI shows this step as green because it is optional |
| Android build | CI | PASS |
| Native StoreKit (Apple's test session, iOS 27.2) | Here | PASS, 18 of 18, on this commit. Three full runs on the build before it passed too, each on a new simulator. Other projects' containers were running, so the computer was busy, not idle (load 5 at the start, on 12 cores, and above 400 while the simulator started). Not part of CI |
| Simulator walk | Here | PASS, below |
| Real iPhone | | **NOT RUN.** See "Physical iPhone" |

**The four WebKit failures are the website in Safari, not the iPhone app.** The same four failed on the RC before
this merge (five failed there). They are two tests in `pay-dial.spec.ts` (one of them in both browsers) and one in
`pay-receiver.spec.ts`. They stop on a page address or on waiting for the network, so none shows a wrong payment or
a second dial. It also means "a second press never dials again" is proven in Chromium only, not in Safari.

### The StoreKit failure: not a fault in OneLedger

Two separate causes, both in the test setup. The purchase code was not changed and no check was removed.

- **The hang.** The first launch of a newly installed test app reaches StoreKit before Apple's test settings are saved, so StoreKit waits on a real "Sign in to Apple Account". The failure followed whichever purchase test ran first. One throwaway launch beforehand cures it: the unchanged suite then passed 18 of 18 twice, and the interrupted test 10 of 10 alone.
- **Owned too early.** `purchase()` answered "pending" correctly in all 48 recorded runs. Apple's test store then sometimes granted the product by itself: 5 of 8 and 3 of 16 runs, and 0 of 16 after a pause of 1.5 to 2 seconds. The test now pauses, and also requires the "pending" answer.

An interrupted purchase must still be tried in TestFlight.

### Simulator walk

iPhone 18 Pro, iOS 27.2, release build of `89618dd6` against a local server and database. One new person and
one person with data. In-app support and the People page are off in a fresh local setup and were switched on for the walk; support is on in production, and
whether `COUNTERPARTIES_ENABLED` is on there was not checked, so People may not appear. Statement import was done on the build just before it, with the same import code.

| Screen | Result |
|---|---|
| Onboarding, Home (new person, existing person), sign-out, sign-in | PASS |
| Classic, and Express opening on Pay after a restart | PASS |
| Automatic Tracking | PASS for all three steps on screen, on iPhone 17. The server's confirmation was simulated, because the Apple Shortcut needs a real iPhone |
| My Banks, Pay, Plan, Insights, Profile, More, Settings, Notifications | PASS |
| All Wallets, Business Cash Flow | PASS. Totals matched the database; unknown balances say so |
| Support: list, new request, conversation | PASS, request saved |
| Statement import | PASS |
| Added later, with two Spaces: Home has Search and Notifications; More has no Inbox and no Space menu; Plan keeps both | PASS |
| Added later: Express suggestion, "Try it", then a restart opening on Pay; not shown again within the week, even after reinstalling | PASS |
| Added later, iPhone 17, #477: Plan & billing with Apple's test prices, trial page, all three plans | PASS after the fix. No purchase was made |
| Added later, #477: links with the app signed out, closed, open on a page and open on a sheet; also with Express on | PASS |
| Added later, dark mode: Home, Transactions, Pay, Send money, Request, Add a transaction, Wallets, Notifications, USSD, Insights, All wallets, Business cash flow, plans | PASS |
| Added later, #475 on iPhone 17: the pop-up on the Pay sheet and Send money, light and dark, "Try it" and a restart opening on Pay, a link opened over it, the app lock covering it, and the Pay guide | PASS after the three fixes |
| #476 on iPhone 17, Express: balance known and not known, switching the paying account, hidden balances, dark mode, large text, and no movement while it loads. Estimated and out-of-date wording by unit test only | PASS after the two fixes |
| #479 on iPhone 17: a new account from step 2 to Home with the emailed code, a wrong code, missing name, stopping and reopening halfway; sign-in with and without a security code. Day and night looks | PASS after the fixes |
| #478 on iPhone 17: light and dark, failed Face ID, Sign out and its confirmation, unlock, sign-up with the lock on | PASS after the fix |
| Regional preferences on iPhone 17: light, dark, large text, save and read back | PASS |
| Guides on iPhone 17: a fresh sign-in's welcome card ("Not now", and "Show essentials" from its replay), the first-run tour to the end with its tab change, the Pay, Scan and Request guides, switching apps during a guide, and the app lock over a guide on the Pay sheet | PASS after the fixes |
| The Express pop-up after "Try it" and "Switch back to Classic" on iPhone 17: the card stays below Send to as the balance line comes and goes | PASS after the fix |
| Referrals while off | No row in More, and the link goes Home |

**Pay button.** On `/accounts`, `/person`, `/request`, `/support/<id>`, `/all-wallets`, `/business-cash-flow`,
`/ussd/<service>` and My Banks it floats over whatever is under it, and every page scrolls far enough for its last
control to clear it. Not seen: `/recipients`, which nothing in the app opens, and `/referrals`, which is
off. Both use the same page frame.

Seen, not blocking, and the same on `main`: on a long form the keyboard can cover the field being typed in
until the page is dragged up (Help & support, Subject).

## What 1.0 contains

"Server" means a production switch decides. Switch names were confirmed; values cannot be read. Only Bills and
Integrations have a Space allowlist in production, so the features below are not limited to chosen Spaces.

| Feature | Status | Note |
|---|---|---|
| Onboarding | SHIPPING | |
| Classic | SHIPPING | The default for everyone, and the fallback when offline |
| Express | SHIPPING, server | `APP_EXPERIENCE_ENABLED` set, no allowlist, so everyone can choose it |
| Home, Transactions, Plan, budgets, goals | SHIPPING | |
| Request payment | SHIPPING, server | `PAYMENT_REQUESTS_ENABLED` is set and has no allowlist. Its value is hidden, but five requests were created in production after it was last changed, which needs it on. `SITE_URL` is `https://www.oneledger.me`, and request links there are sent on to the app |
| My Banks, USSD and payment utilities | SHIPPING | Prepares a code; never moves money. Scan to pay and splits are off unless switched on |
| Automatic Tracking | SHIPPING | MTN MoMo, RWF, by Apple Shortcut. Needs a real iPhone check |
| Insights, forecasts, All wallets, Business cash flow | SHIPPING, server | `INSIGHTS_CENTER_ENABLED`, `INTELLIGENCE_ENABLED`, `BALANCE_PROVENANCE_ENABLED` set |
| Wallets, accounts, recipients, people | SHIPPING | |
| Company and bank logos | SHIPPING | People get a sticker. A person saved as a merchant under a company's exact name can get its logo |
| Notification inbox | SHIPPING | |
| Push | BLOCKED | The build offers it; the server cannot deliver it yet |
| In-app support | SHIPPING, server | Both switches on in production. Request tested locally only |
| Account deletion | PARTIAL | Fails for people who paired a phone until `20270314000000`. Never run for real |
| Privacy and security controls, MFA, Face ID and app lock | SHIPPING | |
| Subscriptions; Personal, VIP, Business | BLOCKED | `BILLING_APPLE_ENABLED` unset, database switches off, migrations missing |
| Free access given by staff | BLOCKED | Needs `20270316000000` |
| Referral rewards | DARK | `REFERRALS_ENABLED` on since 21 Dec for testing, but the live campaign's `reward_mode` is disabled |
| Account recovery | PARTIAL | Password reset and recovery codes open the website |
| Offline | SHIPPING | Encrypted on the phone |
| Statement import | SHIPPING | CSV, RWF. Works for a new user's first account once `20270318000000` is live |
| Exports | SHIPPING | |
| Household and shared Spaces | SHIPPING, server | `SPACES_ENABLED` set |
| Sponsored offers | DARK | The only approved offer ended 14 December |
| Siri actions, widgets | NOT SHIPPING | |

### Classic and Express, and the #464 polish

Checked by reading code and by tests, then on a simulator. The full reading was of `2aac59ce`; what #461 and #470
added in the app's routes, navigation and alerts was then read separately. No route lets Express skip sign-in, two-step
verification, the app lock, a link or a tapped alert. An account choice follows the person; a phone
override is stored per person on that phone. Deep links and tapped alerts win over the launch choice.

Pay is hidden on setup, settings, security, support-request and entry screens and while the keyboard is
open, and sits beside a pinned Save. Where it floats, see "Simulator walk".

Known, not blocking:

- Express opens Home when the phone is offline or the server is slow, and can do so once on a new phone.
- If a phone pairing finishes while the app is closed and the next status read fails after the code expires, setup restarts at step 1.

## Database

- Production has 214 migrations, latest `20270309000000`.
- The candidate needs 18 more. None in production is missing from the candidate, and no number is duplicated.

| Migrations | What depends on them |
|---|---|
| `20270311000000`, `…0100`, `…0200` | Duplicate detection kept separate per customer, and related fixes |
| `20270312000000` | Two-step verification enforced by the database. Two people have it set up |
| `20270313000000` | Turning phone alerts on, and stopping them at sign-out |
| `20270314000000` | Account deletion for people who paired a phone |
| `20270315000000` to `…0700` | Subscriptions and approved prices |
| `20270315000800` | Unusual-payment alerts that could be lost |
| `20270316000000` | Loading any plan in the app; free access given by staff |
| `20270317000000` | Referral rewards. **Removes functions the live console's Referrals page uses**, so deploy the console straight after |
| `20270318000000` | Importing a statement into the account made during setup, in the app and on the website |

## Production dependencies

Merging the RC to `main` applies the migrations and functions automatically once CI passes. **The website,
console and marketing site do not deploy automatically.** Merge only with those deploys ready to start.

**Must be live before TestFlight is meaningful**

1. The 18 migrations and the edge functions.
2. The website: privacy policy of 16 December, Terms of Use (`/legal/terms` is 404 today), the Plan status fix, subscription and referral routes.
3. The console, then the marketing site (its plan list changed in #461; which commit is live was not established).
4. Subscriptions in the sandbox: `BILLING_APPLE_ENABLED`, `BILLING_APPLE_ALLOW_SANDBOX`, the Apple row in `subscription_provider_controls` (`enabled`, `reconcile_entitlements`, `allow_sandbox`), and the test Space in `billing_sandbox_spaces`. `APPLE_ROOT_CA_PEM` and `APPLE_APP_APPLE_ID` are already set.
5. Apple server notifications, production and sandbox: `https://app.oneledger.me/api/billing/apple/notifications`.
6. The push steps below, through step 5.
7. The demo account, made with the script and not the website.

**Can wait until after TestFlight**

- Scheduling the push sender, referral sweep and subscription expiry jobs.
- Plan limits and feature gating, which must be on before real customers can subscribe. Limits are on since 21 Dec. `REFERRALS_ENABLED` is on for testing; its state during review is the owner's to decide.
- Store copy, screenshots, App Privacy answer, accessibility answers, territories for subscriptions.

## Push

In the build: permission is asked only when the person taps the switch; alerts follow the signed-in account;
signing out offline is retried; the lock screen shows no amounts or names by default.

Now in production: no registered phones, no schedule, and neither `NOTIFICATION_CRON_SECRET` nor
`PUSH_NOTIFICATIONS_ENABLED`. **The sender stays off.** In this order, each with the owner's go-ahead:

1. All pending migrations, functions deployed, sender still off.
2. Owner creates the Apple push key while signing in for the iOS build.
3. Owner sets `NOTIFICATION_CRON_SECRET`, 32 characters or more (also used by `send-notifications`).
4. Call `send-push-notifications` by hand. It must answer 200 with `enabled: false`.
5. Set `PUSH_NOTIFICATIONS_ENABLED=true` and call it once by hand. It can send up to 24 hours of unread alerts.
6. On an iPhone: delivery, tap, sign-out online, sign-out offline, second account on the same phone.
7. Schedule it every minute.

Do not submit a build that offers alerts while the sender is off. Known gap: delivery receipts are not read,
so an alert Apple later rejects is recorded as delivered.

## Subscriptions

Read live, 17 December. Group "OneLedger Membership" `22711285`. All eight are "Prepare for Submission".
RWF is approximate, at 1,481.71 to the dollar; Apple charges Rwanda in US dollars.

| Product | Apple ID | Rwanda price | About RWF | Target RWF | Free week |
|---|---|---|---|---|---|
| `me.oneledger.personal.weekly` | 6847859995 | $0.99 | 1,467 | 1,500 | Yes |
| `me.oneledger.personal.monthly` | 6847860806 | $2.69 | 3,986 | 4,000 | Yes |
| `me.oneledger.personal.yearly` | 6847860951 | $26.99 | 39,991 | 40,000 | Yes |
| `me.oneledger.vip.weekly` | 6847856589 | $1.99 | 2,949 | 3,000 | Yes |
| `me.oneledger.vip.monthly` | 6847858619 | $3.99 | 5,912 | 6,000 | Yes |
| `me.oneledger.vip.yearly` | 6847859850 | $39.99 | 59,254 | 60,000 | Yes |
| `me.oneledger.business.monthly` | 6847850771 | $9.99 | 14,802 | 15,000 | No |
| `me.oneledger.business.yearly` | 6847853768 | $99.99 | 148,156 | 150,000 | No |

Exact RWF amounts are not possible, because Apple has no RWF storefront. Kenya and Uganda pay more on every
product except the weekly ones (for example $29.99, $49.99 and $119.99 a year).

- **Still needed at Apple:** a review screenshot for each product, notification URLs, and the grace period in the sandbox only.
- **Availability is 145 countries, but the app is in 5.** Decided: match the 5. Not changed yet.
- **The app:** price, period, renewal, trial, Restore, Terms and Privacy are on the paywall; it hides itself while the server does not sell.
- **Not proven:** a purchase against Apple, and a genuine Apple signature reaching the server.
- **Before selling:** plan limits and feature gating are off, so a paying customer gets nothing a Free customer lacks. Turning them on removes forecasts and alerts from all 35 Free Spaces. Decided: enforce before Apple subscriptions reach real customers.
- The web billing page still says paid plans cannot be bought yet. Correct it before selling.

## Privacy

| Compared | Result |
|---|---|
| Data types: published answers and app manifest | Same 13, all linked, none for tracking |
| Product Interaction purpose | **Mismatch.** Published: App Functionality. The app also needs **Analytics**, for optional usage sharing |
| Live policy | **Out of date** (14 December). It lacks App Store purchases, setup answers, the full usage-sharing text and retention. The candidate's text (16 December) has them |
| Terms of Use | 404 today; in the candidate |
| SDKs | No Sentry, PostHog, Firebase analytics or attribution. Do not declare any |
| Owner to judge | Whether tags and directory suggestions need "Other User Content" |

Order: deploy the website, then the owner adds Analytics to Product Interaction, then submit. The store
archive's own privacy report still has to be read.

## App Store Connect, current and required

| Area | Current | Required | Status |
|---|---|---|---|
| App information, categories, licence, age rating | Set. 4+ in 172 regions | Confirm the advertising answer | COMPLETE |
| Name, price | Set. Free | | COMPLETE |
| Subtitle, description, keywords | Older copy | Copy in store materials | INCOMPLETE |
| Screenshots and preview | 10 old images and a video | See the matrix | INCOMPLETE |
| Build | None | Signed build | BLOCKED |
| Review contact, sign-in and notes | Sign-in ticked, all fields empty | Store materials; owner enters the password | INCOMPLETE |
| Release | Manual | Manual | COMPLETE |
| App Privacy | Published, 13 types | Add Analytics | INCOMPLETE |
| Accessibility | Not started | Optional for 1.0. Claim nothing until tested. Larger Text cannot be claimed | INCOMPLETE |
| Agreements, tax, banking | Active on 15 December; not re-read | Active, or subscriptions cannot be sold | COMPLETE |
| Signing | Development identity only on 15 December; not re-read | Distribution certificate and App Store profile, by the owner | BLOCKED |
| App availability | Rwanda, Kenya, Uganda, Tanzania, DR Congo | The same | COMPLETE |
| Subscription availability | 145 countries | The app's 5 | INCOMPLETE |
| Subscriptions | Eight, priced | Review screenshots, notification URLs | INCOMPLETE |
| TestFlight | No builds, groups, testers or test information | Build, internal group, feedback email | BLOCKED |
| Compliance | China rows missing; EU trader status "non-trader" | Nothing: neither is offered | COMPLETE |

## Screenshots

Upload nothing without approval. Recapture on the final build, with the demo account.

| Image | Action | Why |
|---|---|---|
| All 10 live images and the preview video | REMOVE | Old design, contradictory Plan, "All-in-one MoMo & wallet companion", and a tracking state from a patched build |
| `01-hero` | KEEP | No app screen |
| `02-transactions`, `03-plan` | RECAPTURE | Old top bar |
| `04-goals`, `05-categories` | KEEP, compare once | Those screens did not change; shared spacing did |
| `06-add`, `07-import` | KEEP | What they show did not change |
| `08-shortcut` | RECAPTURE | Setup changed, and Pay no longer floats there |
| `09-your-data` | RECAPTURE | Pay no longer floats there |
| Sign-in, sign-up, email code, lock screen | NONE | No image shows them |
| Eight subscription review images | CREATE | From TestFlight |

## Demo account

None exists in production. Script: `scripts/demo-account/seed-demo-account.mjs`, run by the owner. Two
gaps for the reviewer: Home shows no wallet balance, and plans need the sandbox settings above.
The demo Space must be Free, with no staff or referral days, or the purchase will be refused.

## Physical iPhone

Nothing is valid on the current candidate: every earlier phone result was on `d7a7feb2`.

| Check | Class |
|---|---|
| Face ID, app lock, passcode fallback | MUST RE-RUN |
| Keychain after restart, offline rows O8 to O12 and O14 | MUST RE-RUN |
| USSD with `*` and `#` | MUST RE-RUN, never passed |
| Automatic Tracking from start to first message | MUST RE-RUN |
| Classic and Express, Pay placement | MUST RE-RUN |
| Account switching | MUST RE-RUN |
| Account deletion, support request | MUST RE-RUN, after the server deploy |
| Push delivery, tap, sign-out online and offline (D2) | TESTFLIGHT ONLY |
| Purchase, restore, trial, interrupted purchase, cancellation | TESTFLIGHT ONLY |

## Freezing the SHA

The frozen SHA is the last merge commit on the RC, once its own CI run passes, browser tests and Android included.
After that, only a release blocker may change the RC, and any change needs the suites again.

Server switches, App Store Connect and TestFlight results do not block the freeze, but they block submission.

## Owner decisions

**Open, not blocking the freeze**

1. Final owner and legal review of the policy and Terms.

**Settled on 17 December**

- Home shows Search and Notifications, not Inbox. More shows the theme button and Notifications, with no Inbox and no Space menu (#472).
- Statement import stays in 1.0.
- Referral rewards stay off for the first review. Do not turn them on straight after approval without telling Apple (2.3.1, 3.1.1).
- Subscriptions are sold in the app's five countries. Change App Store Connect later.
- Plan limits are enforced before Apple subscriptions reach real customers.
- The grace period is tried in the sandbox first, not in production.
- People can sign up in the iPhone app while the website's launch hold stays.

**Settled earlier**

- Subscriptions and iOS alerts are in 1.0. Yearly 40,000 / 60,000 / 150,000 RWF.
- Five countries for the app. China off. Manual release.
- Deletion and support ship. Purchase History stays declared.
- Release as an Individual, accepting the review risk (3.2.1(viii), 5.1.1(ix)).
- Keep every credit offer off until review is over.
- Trader status is declared before any EU launch.

## Order of work

1. Owner freezes the RC SHA.
2. With approval, merge the RC to `main`. Confirm all 18 migrations, then deploy the website and console at once.
3. Set up sandbox subscriptions and push through step 5. Run one real account deletion and one support request.
4. Owner adds Analytics in App Privacy.
5. Owner creates the demo account.
6. With approval, owner signs in to Apple, then builds from the frozen RC SHA and uploads.
7. Check the archive: version, encryption, privacy report, no development URL scheme.
8. TestFlight: every phone row above.
9. Recapture images, enter copy, notes and demo sign-in, attach the eight subscriptions.
10. Owner submits. Release by hand after approval.

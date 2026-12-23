# OneLedger iOS 1.0: consolidation report, 20 December 2026

Verdict: **1.0 SOURCE NOT YET CONSOLIDATED.**

Scope: read-only git and GitHub survey plus one docs-only ledger update (PR #503). No merges into `main` or the RC, no deploys, no App Store Connect, EAS, signing, flag or database changes. Companion record: [readiness ledger](ios-1.0-readiness-ledger.md), section "Source consolidation, 20 December".

## A. Baseline

| Item | Value | State |
|---|---|---|
| RC | `origin/release/ios-1.0-rc` = `5fb1b809` (PR #481) | Unchanged. CI, Mobile App and Security green |
| Main | `origin/main` = `a38c27a8` (PR #499) | Green CI, Mobile App, Deploy Supabase. RC is an ancestor; main has 11 commits the RC lacks |
| Local RC | `release/ios-1.0-rc` = `060f8c85` | 153 commits behind origin. Stale, not used |
| TestFlight SHA | Not established from a distributed build | Newest build record `85e207ce` ("Testers build: iOS build 3, Android version code 12", 20 Dec 14:18). Local-only: not on any remote, not an ancestor of main or the RC. Upload status unverified (no App Store Connect or EAS read). The 17 Dec ledger recorded no TestFlight builds |

## B. Development since the testers' build

Build 3 (`85e207ce`) is a combined branch, not a reviewed release. It merges:

- Open PRs: #449, #482, #483, #485, #486 (Android ring), #487 (draft, three plans and Credits), #489 (draft, onboarding), #490 (French), #491 (SMS verification, airtime and electricity USSD), #492, #493 (Black and lime logo), #495 (partner counts), #497 (balance in French)
- Plus main's #499 and a 12-migration set not on main

Main-only since the RC (11 commits): #484 (marketing hold), #488 (Black and lime icon), #494 (four-plan pricing and entitlements), #499 (minimal app style, first-login picker, Home), and Android Automatic Tracking merges.

## C. Classification

| Work | Location | State | 1.0 decision | In RC? | Validation |
|---|---|---|---|---|---|
| RC content through #481 | RC | CI green | REQUIRED (base) | Yes | CI on RC; 17 Dec engineering results |
| #484 marketing hold | main | Merged | OWNER DECISION (website) | No | CI on main |
| #488 Black + lime app icon | main | Merged | OWNER DECISION; store assets need refresh | No | CI on main |
| #494 four-plan pricing, Credits | main | Merged | **OWNER DECISION: conflicts with RC's Personal/VIP/Business model** | No | CI on main; not tested against RC |
| #499 minimal style, first-login picker, Home | main | Merged, 130 mobile files differ from RC | **OWNER DECISION**; overlaps #472, #478, #479, #481 | No | CI on main |
| Android tracking merges | main | Merged | Not iOS 1.0 | No | n/a |
| #487 three plans, Credits (draft) | PR, in build 3 | Draft | OWNER DECISION | No | None |
| #489 onboarding polish (draft) | PR, in build 3 | Draft | OWNER DECISION | No | None |
| #490 French | PR, in build 3 | Open | OWNER DECISION | No | None |
| #491 SMS verification, USSD | PR, in build 3 | Open | OWNER DECISION | No | None |
| #482, #483, #485, #492, #496, #497 recurring payments and balance in French | PRs, in build 3 | Open, stacked | OWNER DECISION | No | None |
| #493 brand logo everywhere | PR | Open; overlaps #488 | OWNER DECISION | No | None |
| #495, #501 partners and ads | PRs | Open | OWNER DECISION | No | None |
| #498, #500 language setting | PRs | Open | OWNER DECISION | No | None |
| #502 SMS verification readiness | PR | Open | OWNER DECISION | No | None |
| #412 iOS system actions, widgets | PR | Open. Ledger: NOT SHIPPING | POST-1.0 unless decided | No | None |
| #400 Free plan allowances | PR | Open, enforcement off | OWNER DECISION | No | None |
| #315, #319, #320 Pay states, ads | PRs | Open | OWNER DECISION | No | None |
| #316, #318, #321–#324 Home, Transactions, Pay redesign | PRs | Open | OWNER DECISION | No | None |
| #449 merchant posters | PR, in build 3 | Open | POST-1.0 per ledger | No | None |
| #486 Android ring | PR | Open | Not iOS 1.0 | No | None |
| ~470 other unmerged branches | Git | Not individually assessed | Unassessed | No | None |

## D. Stranded and uncommitted work

- **Local-only commits:** `claude/testers-1.0.0-build-3` (tip `82c949b8`, on top of `85e207ce`). Not pushed.
- **Dirty worktrees (27):** largest are `feat/ios-system-actions` (47 changes), `claude/native-account-pages` (44), `codex/mobile-foundation` (78), `wip/prelaunch-mobile-privacy` (28), `codex/institution-brand-logos` (29). Most untracked files are docs, drafts or design artefacts. Not read or touched.
- **Relevant untracked files:** `ios-1.0-build-qualification.md` (worktree `oneledger-ios-testflight-614314`), `drafts/oneledger-legal-review-brief.docx` (worktree `oneledger-app-store-audit-951302`). Neither in the RC.
- **Stashes (3):** `stash@{0}` on `codex/phase1-foundation` (83 files), `stash@{1}` `temp-revert-for-browser-verification`, `stash@{2}` concurrent Spaces pay work. Not read.

## E–H. Features, fixes, commercial changes

- **Commercial (owner decision):** the RC uses Personal, VIP and Business with subscriptions BLOCKED. Main's #494 uses Free, Personal, Business and Credits. Draft #487 extends it. The pricing hold (#484) applies alongside. Do not finalise StoreKit products until decided.
- **Fixes in the RC** (from the ledger): statement import for new accounts, Home loading retry, app lock after sign-up, spending-alert baseline, Plan layout on small phones, sign-out session handling.
- Full feature-by-feature inventory across the product areas was not completed. Treat this section as partial.

## I. Integration

None performed. Reason: the commercial model is unresolved, and integrating main would change it.

## J. Tests

- No new suites run (no integration).
- CI green on RC `5fb1b809` and on main `a38c27a8`.
- Not run: migration harness, edge and web suites on a merged SHA, Expo Doctor, simulator walk on build 3.
- Existing results (17 Dec, RC content only): 2,812 mobile tests, 1,483 web unit tests, 2,447 database checks, 332 edge tests, 312 Chromium browser tests, 18 of 18 StoreKit. Four WebKit failures, optional in CI. Real iPhone: not run. None covers #494, #499, #484 or #488.
- Migrations: no duplicate 14-digit versions on main or the testers branch. The testers branch adds 12 migrations main lacks.

## K. Remaining source blockers

1. Commercial model undecided: #494 versus the RC's model, and whether #487 is in 1.0.
2. 1.0 scope undecided: RC alone, or RC plus #499, #484, #488 and the open iOS PRs.
3. Build 3 is local-only. No pushed TestFlight baseline exists.
4. The RC has not been tested with the main-only commits, and the open iOS PRs have not been tested together.

## L. Post-1.0 (proposed, not final)

Pending owner decision: #412 (system actions and widgets), #449 (posters), #400 (Free allowances, if enforcement stays off), #486 (Android). Each stays on its branch; nothing is deleted.

## M. Final RC

Branch `release/ios-1.0-rc`, SHA `5fb1b809db4d3791c47a5e1c059509548d095660`. Unchanged.

## N. Verdict

**1.0 SOURCE NOT YET CONSOLIDATED.** Owner decisions needed: (1) commercial model, (2) 1.0 scope. Then: push or replace build 3, integrate into the RC via PR, and run full validation on the merged SHA.

## O. Session status replies, 20 December (all seven received)

Reported by each session's own message. Not independently verified.

| Session | Work | State | iOS 1.0 scope |
|---|---|---|---|
| French / i18n (#490) | English/French, Kinyarwanda prepared not shown; French auth emails; Pay chip removed | Pushed, PR #490 ready, head `a60875c2`, merges main #499. No migrations | Owner asked for whole app in French (per session) |
| TestFlight release | Build 3 not uploaded; `85e207ce` only set build numbers. Next candidate is `6ff59f5f` (18 commits ahead) | Branch `claude/testers-1.0.0-build-3` local-only | Owner: next tester build = combined branch incl. #495 |
| Minimal app style (#499 merged, #501) | #501 adds banner close buttons and style preview; conflicts with main `4c7abf27` | #501 head `22e2b71a`, not merged | Not decided |
| Subscription restructuring (#487) | Four plans + credits; head `50d0192d` | Draft, conflicting with main | Owner: decision pending (see below) |
| Recurring payments and balance | #483, #485, #492, #496 chain; #482, #497 chain; #500, #504 need retarget to main | All pushed, clean worktree | Not decided |
| Partners / ads / referrals (#495) | Offer counts, referral credits; head `ff8cd354` | Pushed. Sponsored delivery dark (database switches off) | Owner decision |
| Notifications enablement | Migration turning engagement on; push stays off | Uncommitted, not in a PR | Not decided |

### Blocking collisions

1. **Migration version `20270320000000` used twice:** recurring payments (#483) and notifications (`notification_go_live`). Renumber one before either merges.
2. **Duplicate functions:** draft #487 and #495 (`20270331000000_referral_credits`) both re-issue referral and pricing functions. Only one may merge, or the later migration silently overwrites the other.
3. **Retargeting:** #500 and #504 are stacked on merged branches and must be retargeted to main.

### Owner decisions outstanding

1. iOS 1.0 scope. A peer relayed that everything built after the released build goes to the next release, not 1.0. Unverified. Needs your confirmation and the identity of the released build.
2. Commercial model: four plans with Credits (`#494` on main) versus the RC's Personal/VIP/Business. The TestFlight session reports "keep four plans".
3. Whether #487 merges at all.

### Production state to verify

- A peer reports `BILLING_APPLE_ENABLED` and `BILLING_APPLE_ALLOW_SANDBOX` set on web production today, with a redeploy of `7cbcb07c`. This contradicts the ledger (unset, BLOCKED) and the pricing hold. Not verified. Confirm with the owner.
- Migrations `20270320000000`–`20270331000000` (the recurring, notification, partner and credits sets) are not applied to production, per their sessions.

## P. Owner answers, 20 December (after the session replies)

1. **Scope.** The "released" build is the Thursday TestFlight build already in testers' hands. The target for iOS 1.0 is the **second, updated TestFlight build**: the Thursday build plus fixes from tester feedback. Its exact contents are not yet confirmed. The relayed rule ("everything built after the released build goes to the next release") would exclude the post-Thursday work and must be reconciled with this answer, because the second build may include some of that work (for example #495 and the French work).
2. **Commercial model.** Four plans, as in #494 (Free, Personal, Personal Plus, Business, with one shared Credits balance). Settled. Draft #487 must be reconciled to #494; the referral credit part follows #495, per the owner's referral decision.

### Still open

- The exact content of the second build: which post-Thursday PRs and branch heads are in it.
- Whether #487 is in it.
- The Thursday build's commit, to set the baseline for the second build.

## Q. Second build: integration status (20 December, late)

Confirmed from the repository, not from sessions:

- **Thursday build 1** = `5fb1b809` (the RC after #481; its `app.json` has `buildNumber` 1).
- **Second build base** = testers branch `6ff59f5f` (`buildNumber` 3), which contains `5fb1b809` and `7cbcb07c`.

Integration branch `origin/claude/ios-1-0-second-build` (head `20bb856d`), built from `6ff59f5f`:

| Item | State |
|---|---|
| origin/main `4c7abf27` (incl. #490, #491, #498, #499, #494, #484, #488) | Merged, clean |
| #500 profile language | Merged, clean |
| #504 Send money layout | Merged, clean |
| #495 partner counts and referral credits | **Conflicts**. Owning session asked to merge the candidate and resolve, then report the head |
| #501 minimal style banners | **Conflicts** (message catalog keys). Owning session asked to resolve |
| #412 iOS system actions | **Conflicts** (app layout, session provider, native actions). Owner session not identified; needs your direction |
| #400 free plan allowances | **Conflicts** with the four-plan model (#494 on main). Owner session not identified; likely superseded by #494. Needs your decision |
| #486 Android ring, #493, #449, #483/#485/#492/#496, #482/#497 | Already in the testers branch |
| #502 SMS readiness (draft) | Not included: draft |
| #489 onboarding polish (draft) | Already in the testers branch via a combined commit |
| #487 (draft) | **Dropped**, per owner |
| Notifications migration (uncommitted) | Not included: uncommitted, and its migration version `20270320000000` collides with #483 |

Checks run: no duplicate 14-digit migration versions on the candidate. Mobile types, lint, Jest, migration harness and web builds were **not yet run** on the candidate; `oneledger-mobile` has no installed dependencies in that worktree.

### Still open

- #495, #501: owning sessions asked to merge the candidate and report new heads.
- #412, #400: owners unidentified; the owner's direction is needed.
- Full validation on the final merged SHA, after the above.

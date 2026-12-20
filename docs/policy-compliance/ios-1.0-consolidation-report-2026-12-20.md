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

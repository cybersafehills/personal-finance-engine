# 5. Build 6 record

**BUILD 6 IS IN TESTFLIGHT**, for Owner and Testers only. The owner said yes on 27 December: "All fixes are in: tag, build, inspect, upload to Owner and Testers. Records stay unmerged". Built from the candidate below, inspected, then uploaded. Not submitted for App Review.

## Why a new build is needed

Build 5 loses the AI Insights choice, which fails a P1 test. Build 5's pages also lack the legal links at sign-up. Neither can be fixed from the server.

## Candidate

| Item | Value |
|---|---|
| Branch and commit | `main`, `6ff89e4fdd559ecf54835e80185814037e9ca6e1` |
| Version | 1.0.0 (6), `me.oneledger.app`, app 6846672560 |
| Was 6 free? | Yes: checked again just before the build |
| Pull requests since Build 5 | #550, 551, 552, 554, 555, 556, 557, 558, 560, 553 |
| Commits made by this review | Records only, on `docs/ios-build-6-certification`. Not needed for the build |
| Score | 62.8%, or 63.7% once the records are merged; last time 60.4% |
| Evidence, with the records merged | 15 of 99 checks fully proven, 74 partly, 10 not run |
| Findings | P0 0, P1 7, P2 16, P3 17. Two P1, B6-10 and B6-11, need app changes and so a new build |
| Gates | 4 pass, 4 fail, 5 not proven. All of these stop submission, not the build |
| Live services | Database 277 of 277; website and console ready. No deployment first |
| Signing | Same Expo profile and Apple credentials as Build 5. Proven on both |
| Production settings | Live server address and key only. Shortcut 3.3 and Sentry stay unset |
| iPhone tests left | 57 of 64 |
| Apple risk | CRITICAL today, MODERATE after report 6 |

## Tests on `6ff89e4f`

| Suite | Executed | Passed | Failed | Skipped | Blocked | Evidence |
|---|---|---|---|---|---|---|
| App tests | 3,992 | 3,992 | 0 | 0 | 0 | GitHub 52090629246 |
| Database updates | 3,212 | 3,212 | 0 | 0 | 0 | GitHub 52090629252 |
| Server functions | 2,207 | 2,207 | 0 | 0 | 0 | Same run, ten groups |
| Console | 115 | 115 | 0 | 0 | 0 | Same run |
| Website, Chromium | 342 | 338 | 0 | 4 | 0 | Same run |
| Website, Safari (does not block) | 553 | 503, and 18 on a repeat | **6** | 21, and 5 did not run | 0 | Same run; B5-07 |
| Apple purchase code | 18 | 18 | 0 | 0 | 0 | This Mac |
| Widget and Siri code | 14 | 14 | 0 | 0 | 0 | This Mac |
| Types, lint, Expo check (20 of 20) | 3 | 3 | 0 | 0 | 0 | This Mac; 17 lint warnings |
| Package audit, high level | 1 | 1 | 0 | 0 | 0 | 22 moderate |
| Release app bundle and simulator compile | 2 | 2 | 0 | 0 | 0 | This Mac |
| iPhone tests | 12 | 10 | 2 | 0 | 52 | 51 of the 52 accepted by the owner, 28 December. [Report 6](6-test-and-submission-plan.md) |

## Seen in the simulator, 27 December

A release compile of the exact candidate, on an iPhone 18 Pro with iOS 27.2, made-up data and a throwaway local server. Not an iPhone test.

| Step | Result |
|---|---|
| Clean install, onboarding, sign-up page, sign-in | Pass |
| Home: wallets, today, recent entries | Pass |
| Add a Bank of Kigali account, save its balance | Pass; only the last four digits show |
| Send money: choose that bank | Pass; its number fills in |
| AI Insights: message, Allow, quit, reopen | Pass; still on, and saved on the server |
| Government services | Pass; the independence line is there |
| Search in More | Pass |
| Open with no server | Opens with saved entries, but after 13 to 44 seconds (B6-03) |
| French, small screen, large text, Minimal, plan page | NOT RUN today |

Read in the compiled app: 1.0.0 (6), minimum iOS 16.4, both extensions, 15 privacy types, Purchase History and Product Interaction with Analytics, encryption marked exempt, no Sentry files.

## What the owner approved

| Item | Detail |
|---|---|
| Operation | 1. Tag `6ff89e4f` as `ios-1.0.0-6`. 2. One Expo production build from a clean checkout of that tag. 3. Inspect the signed app. 4. Upload it to TestFlight. 5. Enter the test notes and give it to Owner and Testers only |
| Systems | GitHub (one tag), Expo (one build), App Store Connect (one new TestFlight build) |
| Result | 1.0.0 (6) on the testers' phones |
| Needs first | The owner's word that no other fix is going in |
| Risks | Number 6 is used up even if a test fails; then the next is 7. Testers get an update |
| Way back | Expire Build 6 in TestFlight; Build 5 stays available and attached. The database is not touched |
| Separate | Merging pull request 561 (records). It starts the usual checks and the live database job, with no new database update. The build does not wait for it |
| Not included | App Review, public release, App Privacy, prices, live settings, outside testers |

## Live settings that matter

Names were read from the website's production settings; values stay hidden. "On" comes from live behaviour or the database.

| Setting | If not set | Live | Should be at release | Proof |
|---|---|---|---|---|
| App Experience, `APP_EXPERIENCE_ENABLED` | Off | Set | On | Name read |
| Apple billing, `BILLING_APPLE_ENABLED` | Off | On, test purchases allowed | On | Live database |
| Plan limits, `ENTITLEMENTS_ENABLED`, `four_plan_enabled` | Off | On | On | Live database |
| Credits, `CREDITS_ENABLED`; buying credits | Off | Set; buying is off | Buying off | Live database |
| AI, `INTELLIGENCE_ENABLED`, `INSIGHTS_CENTER_ENABLED` | Off | Set | On | Name read |
| Account deletion, two settings | Off | Set | On | Name read; MT-23 |
| Support, Spaces, Referrals, Scan to pay | Off | Set | On | Name read |
| Bills, with an allow list | Off | Set | Allow list only | Name read |
| Launch switch (console, Platform > Launch) | Not launched | Not launched. Holds website accounts only, never ones made in the app | Launched on launch day | Live database; code read |
| Shortcut 3.3 and Sentry in the app | Off | Not set | Off | Expo settings |

## The build

| Item | Value |
|---|---|
| Tag | `ios-1.0.0-6`, on `6ff89e4f` |
| Expo build | `affcb6e3-a2b8-45cb-bede-b399e3b4e4e6`, production, from a clean checkout of the tag; finished 27 December, 12:57 Kigali |
| SHA-256 | `41eaacac478753b09fec7a4b3864bb35b2a88fae3143692a2b9843f78f04c05b` |
| Signature | Valid on the app and both extensions; App Store profiles, team 57GGP7DT6W |
| Compared with Build 5 | Same permissions, texts, App Group, alerts, minimum iOS and list of files. Differences: the number, Purchase History also for Analytics, and the new app code |
| Sentry | Off: no Sentry address of ours, no native files. The new code library is inside but unused; it contains Sentry's own default addresses |
| Upload | 27 December, 12:59 Kigali, submission `4b42c939-eff3-4ab4-a86b-944b11f369b4`. Processed by Apple within about five minutes |
| Given to | Owner and Testers, 6 invitations, with the [test notes](testflight-what-to-test.txt). No outside group |
| App Store version | Not changed: Build 5 is still attached. Not submitted |
| F score | PENDING, after the iPhone tests |

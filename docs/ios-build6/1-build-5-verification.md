# 1. What the Build 5 assignment achieved

Checked 27 December 2026.

**BUILD 5 ASSIGNMENT REMAINS INCOMPLETE. 48% is verified.** Build 5 is real, traceable and in TestFlight. It was never properly tested on an iPhone, and one test recorded as passed had failed.

| Measure | Count | Share of 25 |
|---|---|---|
| Completed and verified | 12 | 48% |
| Completed but unverified | 6 | 24% |
| Partially completed | 6 | 24% |
| Not completed | 1 | 4% |
| **Completed, verified or not** | 18 | 72% |

These 25 areas are the ones the new assignment lists. The share says how much of the assignment was done, not how ready the app is.

| Requirement | Expected | Actual | Evidence | Status | Remaining |
|---|---|---|---|---|---|
| Check of the assignment before it | Each claim checked | 44 requirements marked | Build 5 report 1 | COMPLETED AND VERIFIED | None |
| Repository consolidated | One source | `main` at `074edb42` | GitHub | COMPLETED AND VERIFIED | None |
| Unsaved work recovered | Nothing lost | Nothing for iOS 1.0 was left out | Checked again today | COMPLETED AND VERIFIED | None |
| Branches integrated | Needed work merged | #546 to #549 merged | GitHub | COMPLETED AND VERIFIED | None |
| Regression testing | No new faults | Automated only; the owner then found two faults on an iPhone | `02e4c06a` | PARTIALLY COMPLETED | iPhone tests on Build 6 |
| Tester feedback | All read | One item, answered | App Store Connect | COMPLETED AND VERIFIED | None |
| Features complete | Every feature works | Tests and part of a simulator walk | CI | COMPLETED BUT UNVERIFIED | iPhone tests |
| Security | No P0 or P1 | Tests; nothing on an iPhone | CI | COMPLETED BUT UNVERIFIED | MT-02, 18, 21, N-05, N-06 |
| Money totals | Correct | Tests only | CI | COMPLETED BUT UNVERIFIED | MT-04 to 07 |
| Privacy | App and Apple agree | Matched Build 5; no real deletion | App Store Connect | PARTIALLY COMPLETED | B6-01, MT-23 |
| Plans agreed | One model | Four plans, confirmed 25 Dec | Owner | COMPLETED AND VERIFIED | None |
| Apple purchases | Whole cycle proven | Buy, cancel, expiry, buy again, renewal on the server. Not restore or change | Live database | PARTIALLY COMPLETED | MT-10 to 15 |
| Credits | Correct | Tests; selling credits is off | CI, live setting | COMPLETED BUT UNVERIFIED | None for 1.0 |
| Live database | Matches the code | 273 of 273 then, 277 of 277 now | Read live | COMPLETED AND VERIFIED | None |
| Live services | Match the build | Yes | Read live | COMPLETED AND VERIFIED | None |
| Phone alerts | Right person, no amounts | Tests; one real alert, on Build 3 | CI | COMPLETED BUT UNVERIFIED | MT-18 |
| Automated tests | All run | All blocking suites passed | CI | COMPLETED AND VERIFIED | None |
| Simulator walk | Whole app | Part of the app | Build 5 report 5 | PARTIALLY COMPLETED | iPhone tests |
| iPhone build settings | Correct | Read in the signed app | Build 5 report 5 | COMPLETED AND VERIFIED | None |
| App Store Connect | Ready | Text, pictures, privacy and sign-in done. Six pictures missing | Read 27 Dec | PARTIALLY COMPLETED | B4-04, B4-17 |
| Reviewer sign-in | Works | Works on the owner's report; not seen by the auditor | MT-03 | COMPLETED BUT UNVERIFIED | Repeat on Build 6 |
| Readiness score | Honest | Given, method kept | Build 5 report 3 | COMPLETED AND VERIFIED | None |
| Build 5 distributed | In TestFlight | Yes, 25 Dec, Owner and Testers | App Store Connect | COMPLETED AND VERIFIED | None |
| iPhone tests | 56 passed | 1 passed, 1 failed, 54 not run | Test sheet | NOT COMPLETED | Build 6 sheet |
| Submission prepared | Ready to press | Plan written; blockers remain | Build 5 report 6 | PARTIALLY COMPLETED | Report 6 |

## Build 5 itself

| Item | Value |
|---|---|
| App | 1.0.0 (5), `me.oneledger.app` |
| Source | `074edb42aa5f4c33ffbad8483bafc52ab7523470`, tag `ios-1.0.0-5` |
| Build | Expo `99d488c5-4a32-45d0-8205-f355898bfa9e`, production settings, live server |
| Uploaded | 25 December, 12:27 Kigali. Ready to Submit |
| Testers | Owner and Testers, 6 invited, 5 installs, 67 sessions, no crash reported. No outside testers, so no Beta App Review |
| Difference from its source | None found; the signed app was inspected on 25 December |

## What testers said

| Report | From | Class | Answer |
|---|---|---|---|
| AI Insights was off again after leaving the app | Owner, 25 December | FIXED BUT UNVERIFIED | #550. Repeat N-08 on Build 6 |
| Plan & billing said Free while Apple showed Personal Plus | Owner, 25 December | FIXED BUT UNVERIFIED | Free was right: the purchase belonged to another account. #550 explains it |
| Weekly plans on Apple's page | Owner, 25 December | FIXED BUT UNVERIFIED | Both products deleted 25 December, on the owner's yes |
| Does each report cost 80 credits? | TestFlight, iPhone 13, iOS 27.2.1 | ENVIRONMENTAL: a question, not a fault | Each AI Insight costs 80. Plan credits cover up to 12 a month. Reports have their own cost |

No other feedback was found. Four of five installs have said nothing, which proves nothing either way.

## Records that were wrong

| The record said | What is true |
|---|---|
| N-08 passed on Build 5 | It failed. The account was on Free and the server saved nothing that day. A correction was written on 25 December but never merged; it comes with these reports, in pull request 561 |
| 55 or 54 tests not run | 1 passed (MT-03), 1 failed (N-08), 54 not run |
| Eight subscriptions | Six. The two weekly ones were deleted on 25 December |

## Old findings

| Finding | First seen | Status before | Evidence now | Status now | Test again |
|---|---|---|---|---|---|
| B4-02 | Build 4 | Open | Sign-in saved; MT-03 passed on the owner's report | CLOSED AND VERIFIED | Yes, on Build 6 |
| B4-03 | Build 4 | Open | Build 6 is made and in TestFlight; Build 5 is still attached | STILL OPEN | Yes |
| B4-04 | Build 4 | Open | Six products, no review picture | STILL OPEN | No |
| B4-05 | Build 3 or before | Open | No Build 6 iPhone result | STILL OPEN | Yes |
| B4-06 | Build 4 | Open | Nine new pictures and the poster; video removed | CLOSED AND VERIFIED | Compare with Build 6 |
| B4-07 | Build 4 | Open | All 15 types published 25 Dec | CLOSED AND VERIFIED | Replaced by B6-01 |
| B4-29 | Build 4 | Recorded as closed | Failed on Build 5; fixed by #550; works in the simulator | FIXED BUT NOT VERIFIED | Yes, N-08 |
| D2: alerts after sign-out | Build 3 | Fixed | Tests | FIXED BUT NOT VERIFIED | Yes, MT-18 and N-05 |
| D3: lock after Face ID is removed | Build 3 | Fixed | Tests | FIXED BUT NOT VERIFIED | Yes, N-06 |
| Statement import for a new person | Build 3 | Fixed | Tests | FIXED BUT NOT VERIFIED | No |
| Interrupted purchase | Build 3 | Fixed | 18 of 18 tests, 27 Dec | FIXED BUT NOT VERIFIED | Yes, MT-14 |
| B5-01 | Build 5 | Open | Placeholder gone from the notes | CLOSED AND VERIFIED | No |
| B5-02 | Build 5 | Owner decision | Four plans | CLOSED AND VERIFIED | No |
| B5-03 | Build 5 | Open | No real Airtel or bank message | STILL OPEN | Yes, N-12 |
| B5-04 | Build 5 | Open | 63 messages still unread, two of them from 26 Dec | STILL OPEN | No |
| B4-11 | Build 3 or before | Owner decision | A person is the seller | STILL OPEN | No |
| B4-13 | Build 3 or before | Open | No deletion ever made | STILL OPEN | Yes, MT-23 |
| B4-14, 15, 16 | Build 4 | Open | No change found | STILL OPEN | No |
| B4-17 | Build 4 | Open | Grace period not set; Streamlined Purchasing on | STILL OPEN | No |
| B4-18, 19 | Build 4 | Open | No change | ACCEPTED NON-BLOCKING RISK | N-03 for 18 |
| B4-20 | Build 4 | Open | Crash reports off; restore never tried; uptime check runs hours apart | STILL OPEN | No |
| B4-21 | Build 4 | Owner decision | Not confirmed | STILL OPEN | No |

**Faults that keep coming back:** missing iPhone tests, and store pages one step behind the app. Both have the same cause: new work was merged before the last build was tested, so every build started the tests again. Only a real stop on new work fixes this.

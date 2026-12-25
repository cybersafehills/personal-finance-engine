# 1. What the Build 4 assignment achieved

Checked 25 December 2026 against GitHub, Expo, the signed app, the live services and App Store Connect (ASC).

**It delivered a real, traceable Build 4 on live services that match it. It did not deliver a qualified App Store release:** no iPhone testing is recorded, and App Store Connect is not ready.

**BUILD 4 ASSIGNMENT REMAINS INCOMPLETE**

| Measure | Count | Share of 44 |
|---|---|---|
| Completed and verified | 18 | 41% |
| Completed, not verified | 11 | 25% |
| Completed in total | 29 | 66% |
| Partly completed | 9 | 20% |
| Not completed | 5 | 11% |
| Blocked | 1 | 2% |

The 44 requirements below are the sections of the original Build 4 assignment. Section 15 is split by defect and section 46 into plan and tests. Sections 1 to 3 and 53 to 56 are working rules and report layout, and are not counted.

| Section | Requirement | Status | Evidence |
|---|---|---|---|
| 4 | Build 3 baseline | COMPLETED AND VERIFIED | Commit `22286ec5` named |
| 5 to 7 | Git, unsaved work, pull requests and branches sorted | COMPLETED AND VERIFIED | Checked again; nothing needed was left behind |
| 8 | Build 3 to Build 4 change list | COMPLETED AND VERIFIED | Written; matches the commits sampled |
| 9, 10, 41 | One frozen candidate | COMPLETED AND VERIFIED | Tag `ios-1.0.0-4` on `8f5dbb42` |
| 11 | Feature inventory | COMPLETED BUT NOT VERIFIED | From source only |
| 12 | Button and link check | COMPLETED BUT NOT VERIFIED | From source only; nothing tapped |
| 13 | Regression check against Build 3 | PARTIALLY COMPLETED | Automated tests; no iPhone |
| 14 | Security review | COMPLETED BUT NOT VERIFIED | Code and tests; no iPhone |
| 15 | Alerts stop at sign-out, also offline (D2) | COMPLETED BUT NOT VERIFIED | Code read and tests; no iPhone |
| 15 | App lock after Face ID is removed (D3) | COMPLETED BUT NOT VERIFIED | Code read and tests; no iPhone |
| 15 | Statement import for a new person | COMPLETED BUT NOT VERIFIED | Automated tests only |
| 15 | Interrupted Apple purchase | COMPLETED AND VERIFIED | 18 of 18 run again on 25 December |
| 15 | Account deletion | COMPLETED BUT NOT VERIFIED | No request has ever been made on the live service |
| 16 | Money totals | COMPLETED BUT NOT VERIFIED | Automated tests only |
| 17 | Privacy | PARTIALLY COMPLETED | AI Insights did not ask first (fixed later in #545); App Privacy not corrected |
| 18, 19 | Plans compared everywhere | COMPLETED AND VERIFIED | The owner chose four plans on 23 December; app, server and App Store agree |
| 20 | Purchase chain | PARTIALLY COMPLETED | One sandbox purchase and two renewals on the server; restore, change, cancel and expiry not proven |
| 21 | Database | COMPLETED AND VERIFIED | Read live |
| 22 | Live services and jobs | COMPLETED AND VERIFIED | Read live: website, console, public site, 21 jobs with no failure in 24 hours |
| 23 | Phone alerts | COMPLETED BUT NOT VERIFIED | One real alert, on Build 3 |
| 24 | Full tests | PARTIALLY COMPLETED | "Every suite passed" left out failures in the Safari website step, which does not block. The Apple purchase tests were not run again |
| 25 | Simulator walk through the app | PARTIALLY COMPLETED | Sign-up pages only |
| 26 | Speed and memory | NOT COMPLETED | Not measured |
| 27 | iPhone build settings | COMPLETED AND VERIFIED | Read in the signed app |
| 28 | Apple rules | COMPLETED AND VERIFIED | Read again on 25 December |
| 29 | Seller and account type | BLOCKED | Needs legal advice |
| 30 | App Store Connect read | COMPLETED AND VERIFIED | Matches what was found, apart from later changes |
| 31 | Rwanda only | COMPLETED BUT NOT VERIFIED | One country is available, read live. That it is Rwanda comes from the 24 December record |
| 32 | Listing and pictures | PARTIALLY COMPLETED | English text is in; the ten old pictures and the video remain |
| 33 | Reviewer account and notes | PARTIALLY COMPLETED | Notes are in, with a placeholder. The sign-in fields are empty |
| 34 to 38 | Readiness score | PARTIALLY COMPLETED | Some marks were too high: AI consent at 75 while B4-29 was open, and one current ledger at 100 |
| 39 | Separate verdicts | COMPLETED AND VERIFIED | Given |
| 40, 42 | Build number and approval request | COMPLETED AND VERIFIED | 4 was right; the owner approved |
| 43 | Build made and inspected | COMPLETED AND VERIFIED | Expo `a7c10390`; same SHA-256 today, `c78de749…34b85` |
| 44 | Uploaded to TestFlight | COMPLETED AND VERIFIED | Owner and Testers, 3 installs |
| 45 | TestFlight notes | COMPLETED BUT NOT VERIFIED | Written; not read back in this review |
| 46 | iPhone test plan | COMPLETED AND VERIFIED | Written |
| 46 | iPhone tests run | NOT COMPLETED | None recorded, except a cancel test on the owner's word |
| 47 | Update tests from Build 3 run | NOT COMPLETED | None recorded |
| 48 | Build 4 accepted as the final app | NOT COMPLETED | Its conditions were not met |
| 49 | Submission checklist | COMPLETED AND VERIFIED | Written |
| 50 | Submission on 24 December | NOT COMPLETED | Not submitted |
| 51 | One current ledger | PARTIALLY COMPLETED | It still said that no Build 4 exists |
| 52 | Six reports | COMPLETED AND VERIFIED | All six exist |

## Where the record and the facts differ

| The record says | What was found |
|---|---|
| Ledger: no Build 4 exists | Build 4 has been in TestFlight since 24 December |
| Every suite passed | All blocking suites passed. Safari website tests, which do not block, had failures on the current code |
| "One current ledger": 100 | The ledger on `main` was out of date |
| Consent for outside AI: 75 | AI Insights did not ask. The same report listed that as open (B4-29) |
| 0 crashes | That was Build 3. Build 4 itself now has 38 sessions and none reported |
| MT-13 cancel: Pass | Passed on the owner's word. The server shows Personal Plus renewed on 23 and 24 December, still active, with the paid day ending at 16:19 Kigali on 25 December. Look after that: Free means the cancel worked; another renewal means it did not |
| Build 4 is the release build | Three feature changes were merged after it |

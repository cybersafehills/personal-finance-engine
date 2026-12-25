# 1. What the Build 4 assignment achieved

Checked 25 December 2026 against GitHub, Expo, the signed app, the live services and App Store Connect (ASC).

**It delivered a real, traceable Build 4 on live services that match it. It did not deliver a qualified App Store release:** no iPhone testing is recorded, and App Store Connect is not ready.

**BUILD 4 ASSIGNMENT REMAINS INCOMPLETE**

| Measure | Count | Share of 35 |
|---|---|---|
| Completed and verified | 14 | 40% |
| Completed, not verified | 8 | 23% |
| Completed in total | 22 | 63% |
| Partly completed | 6 | 17% |
| Not completed | 6 | 17% |
| Blocked | 1 | 3% |

The 35 requirements below are taken from the Build 4 reports, its plan and its checklist, each counted once. The original assignment text was not available.

| Requirement | Status | Evidence |
|---|---|---|
| One consolidated source | COMPLETED AND VERIFIED | `8f5dbb42` is on `main` and holds #542 and #544 |
| Build 3 to Build 4 change list | COMPLETED AND VERIFIED | Written; matches the commits sampled |
| One frozen, tagged commit | COMPLETED AND VERIFIED | Tag `ios-1.0.0-4` is on GitHub |
| Build 4 made from that commit | COMPLETED AND VERIFIED | Expo build `a7c10390`, commit `8f5dbb42` |
| Signed app inspected | COMPLETED AND VERIFIED | Repeated on the file; same SHA-256, `c78de749…34b85` |
| Uploaded to TestFlight | COMPLETED AND VERIFIED | Read live: Owner and Testers, 3 installs |
| Production database updated | COMPLETED AND VERIFIED | Read live |
| Website deployed | COMPLETED AND VERIFIED | Read live; since moved on to `18037286` |
| Console and public site deployed | COMPLETED AND VERIFIED | Read live |
| Billing and credit jobs running | COMPLETED AND VERIFIED | 21 jobs, no failed run in 24 hours |
| Interrupted Apple purchase | COMPLETED AND VERIFIED | 18 of 18 run again on 25 December |
| Apple rules reviewed | COMPLETED AND VERIFIED | Read again on 25 December |
| App sold in Rwanda only | COMPLETED AND VERIFIED | One country available, read live. The 24 December record says it is Rwanda |
| Age rating 16+ | COMPLETED AND VERIFIED | Read live |
| Feature and button inventory | COMPLETED BUT NOT VERIFIED | Source check only; nothing tapped |
| Emailed code of 6 digits | COMPLETED BUT NOT VERIFIED | No real sign-up tested |
| Alerts stop at sign-out, also offline (D2) | COMPLETED BUT NOT VERIFIED | Code read and tests; no iPhone |
| App lock after Face ID is removed (D3) | COMPLETED BUT NOT VERIFIED | Code read and tests; no iPhone |
| Statement import for a new person | COMPLETED BUT NOT VERIFIED | Automated tests only |
| Account deletion | COMPLETED BUT NOT VERIFIED | No request has ever been made on the live service |
| Money fixes | COMPLETED BUT NOT VERIFIED | Automated tests only |
| Listing text | COMPLETED BUT NOT VERIFIED | English read back; French not read |
| Consent before outside AI | PARTIALLY COMPLETED | Done for bills, missing for AI Insights. Fixed later in #545 |
| Full test suites | PARTIALLY COMPLETED | "Every suite passed" left out failures in the Safari website step, which does not block. The Apple purchase tests were not run again |
| Readiness score | PARTIALLY COMPLETED | Some marks were too high: AI consent at 75 with B4-29 open, and one current ledger at 100 |
| One current ledger | PARTIALLY COMPLETED | It still said that no Build 4 exists |
| Reviewer account and notes | PARTIALLY COMPLETED | Notes are in, with a placeholder. User name and password are empty |
| Six subscriptions ready | PARTIALLY COMPLETED | Text, Rwanda and notes are in. No review pictures |
| 26 iPhone tests | NOT COMPLETED | None recorded, except a cancel test on the owner's word that the server did not confirm |
| Update tests from Build 3 | NOT COMPLETED | None recorded |
| New App Store pictures | NOT COMPLETED | The ten old ones and the old video are still there |
| App Privacy corrected | NOT COMPLETED | Still 13 types |
| Build 4 attached to version 1.0.0 | NOT COMPLETED | Expired Build 2 is still attached |
| Submission on 24 December | NOT COMPLETED | Not submitted |
| Seller question, 3.2.1(viii) and 5.1.1(ix) | BLOCKED | Needs legal advice |

## Where the record and the facts differ

| The record says | What was found |
|---|---|
| Ledger: no Build 4 exists | Build 4 has been in TestFlight since 24 December |
| Every suite passed | All blocking suites passed. Safari website tests, which do not block, had failures on the current code |
| "One current ledger": 100 | The ledger on `main` was out of date |
| Consent for outside AI: 75 | AI Insights did not ask. The same report listed that as open (B4-29) |
| 0 crashes | That was Build 3. Build 4 itself now has 38 sessions and none reported |
| MT-13 cancel: Pass | Passed on the owner's word. The server showed no cancellation at the last check |
| Build 4 is the release build | Three feature changes were merged after it |
| Five countries (older notes) | Now one |

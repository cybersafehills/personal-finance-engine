# 8. Build 7 record

**BUILD 7 IS IN TESTFLIGHT since 28 December, for Owner and Testers only. All three of its iPhone checks passed.** It is meant to be the final build. It is attached to App Store version 1.0.0, in place of Build 5, since 28 December, about 23:17 Kigali, with the owner's yes. Read back after a reload: Build 7, manual release. No encryption question appeared. Nothing was submitted.

| Item | Value |
|---|---|
| Source | `main` at `385d93f4d8d1bd7607d477cf3b13f5ddca55c7e0`, tag `ios-1.0.0-7`; every check on main passed before the build |
| Pull requests since Build 6 | #564, 563, 565, 566, 567 |
| Expo build | `b8b847dd-4ad9-47b9-b6a8-f86bcd5a3962` |
| SHA-256 | `85cace0728538e683f4f9f91f28012a0b3bf98773f1f41f6a1c655fc59c90159` |
| Compared with Build 6 | Three valid signatures; same permissions, privacy file and list of files. Only the number and the new code differ. Sentry and Shortcut 3.3 are off |
| Upload | 28 December, 19:44 Kigali, submission `53e388f2-daa5-462a-82a7-262cfd35bf0e` |
| Given to | Owner (1) and Testers (6) |

## iPhone checks, 28 December, owner's iPhone

| Check | Result | Proof |
|---|---|---|
| MT-07, B6-11: put a category in a budget group in the app | PASSED | Owner saw the spending in the budget. Server: Food is in Essentials, saved 20:13 |
| MT-08, B6-10: budget on the Free plan | PASSED | Picture, 23:01: "Upgrade your plan to create active budgets", with See plans and no retry. Server: no budget was added |
| Password reset inside the app | PASSED | Owner signed in. Server log: code asked 23:04:17, accepted 23:04:49, password saved 23:04:50, signed in 23:04:51 |

The other rows of [report 6](6-test-and-submission-plan.md) were not run again on Build 7. They stand on Build 6 and on the owner's decision of 28 December.

## Live change made with the owner's yes, 28 December

The password reset email in Supabase now matches `supabase/templates/recovery.html` on main, in English and French. It shows a code when the app asks and a button when the website asks. The version before it is in Git at `18e066e2`. The other account emails were not compared with the repository.

## Noticed, not investigated

The sign-in server answered about 20 `/user` requests a second for some seconds after that sign-in. No fault was seen on the iPhone. P3, after 1.0.

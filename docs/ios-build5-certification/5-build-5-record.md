# 5. Build 5 record

25 December 2026. **Build 5 is in TestFlight for Owner and Testers. It has not been submitted, and no iPhone test has been run.** The scores in report 3 are from before this build.

| Item | Value |
|---|---|
| App, version, build | `me.oneledger.app`, 6846672560, 1.0.0 (5) |
| Next valid number | 5. Expo and App Store Connect both end at 4 |
| App code | `efff0086`: `main` at `6427129c` plus the build number |
| Final commit | `074edb42aa5f4c33ffbad8483bafc52ab7523470`, tag `ios-1.0.0-5`. All GitHub checks and the live database job passed on it |
| Live services | Database 273 of 273 updates. Website `18037286`, four cosmetic lines behind. Console and public site current: nothing they are built from has changed. No deployment is needed first |
| Signed build | Expo `99d488c5-4a32-45d0-8205-f355898bfa9e`, finished 12:25 |
| SHA-256 | `a534a530a20c39f645c87bcb1489dd7b385dd1ce9ecb2f4ab6d7cd7640b88294` |
| Inspection | Signature valid in all three parts. Against Build 4: same permissions, live alerts, App Group, addresses and file list. Different: build number, and Other User Content makes 15 data types |
| TestFlight | Uploaded 12:27. Owner (1) and Testers (4) added by hand after processing. Test notes entered and read back |

## Is Build 5 needed?

**Yes.** Build 4 lacks the AI Insights permission question, still says 18 instead of 16, and its manifest lacks Other User Content. The App Store text already describes the newer behaviour.

## Tests

| Suite | Candidate SHA | Executed | Passed | Failed | Skipped | Blocked | Evidence |
|---|---|---|---|---|---|---|---|
| App tests | `6427129c` | 3,877 | 3,877 | 0 | 0 | 0 | GitHub 51672870428 |
| Database updates | `6427129c` | 3,123 | 3,123 | 0 | 0 | 0 | GitHub 51672870445 |
| Server functions and shared code | `6427129c` | 2,104 | 2,104 | 0 | 0 | 0 | Same run, ten groups |
| Console | `6427129c` | 106 | 106 | 0 | 0 | 0 | Same run |
| Website, Chromium | `6427129c` | 337 | 337 | 0 | - | 0 | Same run |
| Website, Safari (does not block) | `6427129c` | 520 | 489, and 23 on a repeat | **8** | 21, and 10 did not run | 0 | Same run; B5-07 |
| Apple purchase code | `efff0086` | 18 | 18 | 0 | 0 | 0 | This Mac |
| Widget and Siri code | `efff0086` | 14 | 14 | 0 | 0 | 0 | This Mac |
| Types, lint, Expo check (20 of 20) | `efff0086` | 3 | 3 | 0 | 0 | 0 | This Mac; 17 lint warnings |
| Package audit | `efff0086` | 1 | 1 | 0 | 0 | 0 | 20 moderate, in test tools only |
| Release app bundle | `efff0086` | 1 | 1 | 0 | 0 | 0 | This Mac |
| iPhone tests | Build 5 | 0 | 0 | 0 | 0 | 56 | NOT RUN: no Build 5 |

"-" means the count was not recorded. The pull request runs GitHub's checks again on the final code.

## Seen in the simulator

iPhone 18 Pro, iOS 27.2, candidate code inside an older development app, no server, invented data.

| Check | Result |
|---|---|
| Opens over older saved data | Pass |
| Type 5.000 | Shows RWF 5,000 |
| Add an entry offline | Saved, marked as not confirmed |
| Close by force and reopen | Entry still there, once. It is still waiting to send in that simulator app |
| Home, More, Plan, Add in dark mode | Drawn correctly |
| Plan without a connection | Says "Please sign in again": B5-05 |
| Check message, Home after a payment, AI Insights question | NOT RUN: they need a server |
| Speed and memory | NOT RUN |

## Gates before the build

| Gate | State |
|---|---|
| Source in one place | Yes |
| No open P0; no P1 that needs more code | Yes |
| Live services match | Yes |
| GitHub checks on the final code | Passed |
| Owner keeps the four plans chosen on 23 December | Yes, 25 December |
| Owner approves the steps below | Yes, 25 December |

**GO — BUILD 5**

Every condition was met, and all five steps below are done.

## Steps that need the owner's yes

| # | Step | Affects | Result | Way back |
|---|---|---|---|---|
| 1 | Merge the pull request into `main` | GitHub, then the live database job, which has no new update to apply | `main` says build 5 | Revert by pull request |
| 2 | When GitHub's checks pass on the merge itself, tag it `ios-1.0.0-5` | GitHub | Source frozen | Delete the tag |
| 3 | Make the production iPhone build from the tag | One paid Expo build, existing certificates | A signed app | Discard it |
| 4 | Inspect it: number, 15 data types, alerts, App Group, live addresses | Nothing | Proof or stop | Stop |
| 5 | Upload it for Owner and Testers only | TestFlight | They can install it | Expire it; Build 4 stays |

Not included: App Review, public release, prices, countries, App Privacy, live switches. Only one session should do this: the Build 4 session is offering the same build.

## App Store Connect, 25 December, 13:36 Kigali

Read back after a reload.

| Item | State |
|---|---|
| Build 5 attached to 1.0.0 | Done |
| App Privacy: 15 types, linked, no tracking | Published |
| Review notes without the placeholder | Done |
| Ten pictures, no video | Done: mascot poster first, then nine new ones ([list](store-pictures/index.md)) |
| Release after review | Manual |
| Reviewer account | Created on the live service by the owner, 26 December: Demo Personal and Demo Business, both on Free, one wallet and 18 made-up records each. Both are on the Apple test purchase list. Signing in from an iPhone works, on the owner's report (MT-03) |
| Reviewer sign-in | Saved: both fields filled when read back on 26 December. The password was not displayed |
| Six subscriptions | Texts in English and French, one country, review notes filled. Review picture missing on all six, so none is ready to submit |
| iPhone tests | 2 of 56 recorded, on the owner's reports: MT-03 (sign in as the reviewer) PASSED, 26 December; N-08 (AI Insights) FAILED, 25 December, replacing a wrong PASS entry. 54 NOT RUN |
| Submitted for review | No |

## Found on the iPhone, 25 December, 14:07 to 15:43 Kigali

| Finding | Cause | State |
|---|---|---|
| Plan & billing says Free while Apple shows Personal Plus Monthly, cancelled, ending 25 December | The test purchase belongs to another OneLedger account. The server has it as cancelled and still active on that account's Space until 16:19. The iPhone was signed in to an account with no subscription | Free was right, but unexplained. Fixed in source: the plan sheet now says the Apple subscription isn't linked to this Space |
| Weekly plans (Personal Weekly, VIP Weekly) on Apple's Available Plans page | Both products still exist in App Store Connect. Personal Weekly read back: Prepare for Submission, 0 of 175 countries. App and server already refuse to sell weekly | Both deleted in App Store Connect on 25 December, about 17:20 Kigali, on the owner's yes (VIP Weekly was also 0 of 175 countries). Read back: six subscriptions remain in the group. Not yet looked at again on the iPhone. In source, the app no longer asks Apple for them |
| AI Insights was off again after leaving the app | The switch was part of the form and saved only with Save schedule | Fixed in source: it saves by itself, or goes back and says why. Needs the website deployed before the next app build |

The fixes were seen on a simulator (iPhone 18 Pro, iOS 27.2) on 25 December, about 17:45 Kigali, against a throwaway local server. Allow alone saved AI Insights, it was still on after the app was quit and reopened, and turning it off saved too. On Free the switch is disabled and says why. "Your plan" explains an Apple subscription held elsewhere; there the subscription, products and prices were stand-ins, because a simulator gets none from Apple. This is not an iPhone test: N-08 stays FAIL until it is repeated on Build 6.

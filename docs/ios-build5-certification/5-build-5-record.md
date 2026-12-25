# 5. Build 5 record

25 December 2026. **Build 5 has not been built, uploaded or submitted.**

| Item | Value |
|---|---|
| App, version, build | `me.oneledger.app`, 6846672560, 1.0.0 (5) |
| Next valid number | 5. Expo and App Store Connect both end at 4 |
| App code | `efff0086`: `main` at `6427129c` plus the build number |
| Final commit | The merge of `release/ios-build-5-candidate` into `main`. Tag it `ios-1.0.0-5` |
| Live services | Database 273 of 273 updates. Website `18037286`, four cosmetic lines behind. Console and public site current: nothing they are built from has changed. No deployment is needed first |
| Signed build, SHA-256, TestFlight | Not yet |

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
| Source in one place | Yes, once this branch is merged |
| No open P0; no P1 that needs more code | Yes |
| Live services match | Yes |
| GitHub checks on the final code | Read them on the pull request before merging |
| Owner keeps the four plans chosen on 23 December | **Waiting**; a yes to the build counts as this |
| Owner approves the steps below | **Waiting** |

**GO — BUILD 5**

The conditions are the three open gates above.

## Steps that need the owner's yes

| # | Step | Affects | Result | Way back |
|---|---|---|---|---|
| 1 | Merge the pull request into `main` | GitHub, then the live database job, which has no new update to apply | `main` says build 5 | Revert by pull request |
| 2 | When GitHub's checks pass on the merge itself, tag it `ios-1.0.0-5` | GitHub | Source frozen | Delete the tag |
| 3 | Make the production iPhone build from the tag | One paid Expo build, existing certificates | A signed app | Discard it |
| 4 | Inspect it: number, 15 data types, alerts, App Group, live addresses | Nothing | Proof or stop | Stop |
| 5 | Upload it for Owner and Testers only | TestFlight | They can install it | Expire it; Build 4 stays |

Not included: App Review, public release, prices, countries, App Privacy, live switches. Only one session should do this: the Build 4 session is offering the same build.

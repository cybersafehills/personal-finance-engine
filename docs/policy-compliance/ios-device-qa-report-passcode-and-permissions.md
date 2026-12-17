# OneLedger iOS 1.0 device QA report

This is a second report, from a separate session. The main release-candidate report is [`ios-device-qa-report.md`](ios-device-qa-report.md); defect numbers here (D1 to D9) are this report's own.

App: me.oneledger.app 1.0.0 (1), `oneledger-mobile/`. Date: 2026-12-15.
Branch: `claude/ios-device-testing-dfe8cd-mkjir6` (device tested at `b8a43eec`; fixes in later commits).

**Verdict: device QA is partial. Do not treat the app as store-ready on this report alone.** One defect was found and fixed in code (D1) but not yet re-verified on a device. Several areas were not run (push, Shortcut, deep links, archive checks, parts of permissions and offline). Open decisions are listed at the end. Nothing was submitted to App Review, and this session made no production changes (no database, Vercel, flag, cron or App Store Connect writes).

## How to read the statuses

| Label | Meaning |
| --- | --- |
| OBSERVED | Seen by this session: simulator run, built-artifact inspection, tests I ran |
| USER-REPORTED | Done on the iPhone by the user and told to this session. Some had screenshots; most had no per-row evidence |
| OTHER AGENT | Reported PASS by another agent, relayed by the user. Not observed here, no evidence recorded |
| CODE READ | Read from source, never seen on a device |
| NOT RUN | Not observed. A guess is not a result |

## Setup

- Simulator: iPhone 17 Pro, iOS 27.2, Release build with no backend config (signed-out checks only).
- Device: iPhone 13, iOS 27.2.1. Release build from `b8a43eec`, Apple Development signed, production backend config, embedded JavaScript bundle (no Metro requests in launch logs). A device passcode is set.
- Account: one disposable test account on the production backend, invented data only. The go-ahead for production use was given as "Prod + test acct" and "Yes, I'll run the build", which is not an explicit yes to production writes; the writes made were on the test account only.
- Static checks at `b8a43eec` (earlier session): typecheck and `npm test` pass (242 suites, 2,171 tests); lint has no errors and one existing warning. After the later fixes I ran the lock, legal, policy and config suites (all pass) and the typecheck (clean); the full suite and lint were not re-run.

## Results by area

### 1. Offline-first (O0-O14)

| Row | Status | Result |
| --- | --- | --- |
| O0-O6, O13 | USER-REPORTED | Done and tested fully; no per-row observations given |
| O7 conflict resolution | OTHER AGENT | PASS |
| O9 sign out with pending entry | OTHER AGENT | PASS |
| O10 different user | OTHER AGENT | PASS |
| O11 expired session | OTHER AGENT | PASS |
| O14 delete app with pending entry, reinstall | USER-REPORTED | Entry gone, the known limit. Whether the app warns people about this was not answered (see Q1) |
| O8 clock +1 day | NOT RUN | Changes the phone clock; not requested |
| O12 failed write | NOT RUN | Not recommended on a daily phone. Native storage checks (encryption, migration, rollback, wrong-key recovery) were reported by Codex and were not re-run here |

### 2. Face ID and app lock

| Step | Status | Result |
| --- | --- | --- |
| Face ID prompt on unlock | USER-REPORTED (screenshot) | Shown |
| Face ID not recognised | USER-REPORTED (screenshot) | Lock screen stays, "Try again" offered |
| Cancel the prompt | USER-REPORTED (screenshot) | iOS passcode prompt shown |
| Background 30 s, return | USER-REPORTED | Relocks |
| Force-quit, reopen | USER-REPORTED | Stays locked |
| Face ID off for the app in iOS Settings | USER-REPORTED | **Defect D1**: App lock toggle disabled |
| D1 fix retest | NOT RUN | Needs a new Release build |

### 3. Keychain

CODE READ: all secret writes go through `src/lib/device-store.ts` with `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`.

| Row | Status | Result |
| --- | --- | --- |
| K1 reboot, unlock once, open | USER-REPORTED | Still signed in; app lock asked first |
| K3 sign out, force-quit, reopen | USER-REPORTED | Signed out, normal sign-in screens, no stale account details |
| K4 delete app, reinstall | USER-REPORTED | Signed out after reinstall. Reason not determined: I found no code that clears the Keychain, so this is an observation, not an explanation |
| K2 locked-phone background | NOT RUN | Needs push |
| K5 | NOT RUN | Not needed after K4 |
| K6 backup restore, K7 delete the test account | NOT RUN | Skipped by decision |

### 4. Push notifications

NOT RUN (rows N0-N12). CODE READ only. Delivery needs the APNs key, the server flag and a real event, all production changes. The development-signed build uses the sandbox push environment, so it could not prove production delivery.

### 5. iPhone Shortcut (MoMo)

NOT RUN (rows S0-S10). A real MTN SIM was not available; the path is **not verified with a real message**.

### 6. Permissions

| Row | Status | Result |
| --- | --- | --- |
| Camera prompt, Allow | USER-REPORTED | Shown and allowed; wording not recorded |
| Camera denied | USER-REPORTED | Screen shows a way out; wording not recorded |
| Contacts | USER-REPORTED | System picker showed, no permission prompt |
| Profile photo | USER-REPORTED | System photo picker showed, no permission prompt |
| Camera re-enable without relaunch, revoke while Scan open | NOT RUN | |
| Pick and cancel in the pickers, Settings toggle list | NOT RUN | |

### 7. Deep links

NOT RUN on the device (rows L1-L12). On the simulator, signed out, `oneledger://actions/pay` showed iOS's "Open in OneLedger?" prompt and the app stayed on the welcome screen (OBSERVED); query rejection was not exercised there. The link rules are CODE READ (`native-actions/routes.ts`): only `oneledger://`, navigation only, queries on `actions/` links rejected, no associated domains.

### 8. Privacy manifest and artifact checks

| Item | Status | Result |
| --- | --- | --- |
| Usage strings: Face ID, camera, contacts, photos present; no microphone | OBSERVED (simulator `.app` plist) | Present, match `app.json` at that build |
| URL schemes | OBSERVED | `oneledger`, `me.oneledger.app`, and **`exp+oneledger` is still present in the Release build** (see D2) |
| Associated domains | OBSERVED | None |
| ATS, encryption flag | OBSERVED | ArbitraryLoads false, AllowsLocalNetworking true; `ITSAppUsesNonExemptEncryption` false |
| App-level privacy manifest | OBSERVED | Tracking false; UserDefaults CA92.1, FileTimestamp C617.1, SystemBootTime 35F9.1; collected data types empty |
| Third-party manifests | OBSERVED | 14 found; none in SDWebImage, SDWebImageWebPCoder, ZXingObjC, hermes |
| `aps-environment`, `get-task-allow` on the device build | OBSERVED | `development` and `true`, expected for development signing |
| App Store archive checks A1-A8, manifest steps M1-M4 | NOT RUN | Need the exported App Store build |
| Manifest versus App Store Connect | NOT RUN | App Store Connect was not read |

Usage strings versus the published privacy policy: compared by code read. Contacts, photos and Face ID statements match. Differences were found and fixed in code (see D1, D3, D9).

## Defects and open issues

| ID | Issue | Status |
| --- | --- | --- |
| D1 | App lock unavailable when Face ID is off for the app, even with a passcode set. Cause: availability used `isEnrolledAsync`, which counts biometrics only on iOS | **Fixed in code** (`5a4e861`); unit test added. Not re-verified on a device |
| D2 | The Release build still registers the `exp+oneledger` URL scheme. An earlier note said it did not; that was wrong | OPEN, owner decision |
| D3 | The published privacy policy still says "Face ID or fingerprint" until the web app is deployed; the in-app copy changes only with a new build | Code changed; deploying the website is a production change and needs the owner's yes |
| D4 | The app privacy manifest lists no collected data types while App Store Connect lists collected data | OPEN, owner decision. Do not edit to silence a warning |
| D5 | SDWebImage, SDWebImageWebPCoder, ZXingObjC and hermes ship no manifest | OPEN. Check against Apple's current SDK list and the upload report before calling it a gap |
| D6 | Production `aps-environment` unverified | OPEN, needs the App Store archive |
| D7 | Keychain items might survive delete and reinstall (no clearing code found) | NOT REPRODUCED on this phone and build (K4). Reason unknown; watch item |
| D8 | App Store Connect count unclear: the review sheet says 11 existing types, an earlier note said 13; three recommended types are not applied | OPEN, read App Store Connect |
| D9 | Camera permission text was set by two plugins; the contacts text did not mention saving a new contact | **Fixed in code**: image-picker camera key set to `false`, contacts text updated. Confirm in the next build's `Info.plist` |

Changes made in this session (code and docs only): `LockProvider.tsx` and its test (D1); `app.json` camera and contacts strings (D9); passcode wording in `web/components/legal/PrivacyPolicy.tsx` and `oneledger-mobile/src/features/legal/content.ts` (D3).

## Open questions

- **Q1:** does the app tell people that unsynced entries can be lost if they delete it, and where? Not answered after O14.
- **Q2:** Is `exp+oneledger` acceptable in the store build? (D2)
- **Q3:** which App Store Connect data-type list is current, and should the three recommended types be added? (D4, D8)

## Remaining before submission

1. **Build and re-verify (the owner runs the signing steps).** New Release build from the branch head; retest D1 (App lock on, Face ID off for the app, unlock with the passcode); confirm the camera and contacts strings in the generated `Info.plist`.
2. **App Store archive.** Export with `method: app-store`; run A1-A8 and M1-M4; confirm `aps-environment` is `production`, `get-task-allow` is false and a Distribution profile is used; read the Xcode privacy report; Validate in Organizer (this does not submit to App Review).
3. **Run what was not run.** Deep links (L1-L12), push (N rows, which need production changes the owner must approve), Shortcut (S rows, ideally with a real MTN SIM), the remaining permission rows, and offline O8 and O12.
4. **Owner decisions.** Q1-Q3; deploying the website policy change; aligning the manifest and App Store Connect answers.
5. **Evidence gaps.** O0-O6 and O13 (user-reported) and O7, O9, O10, O11 (other agent) have no per-row evidence. Add screenshots or notes if they exist.

The step-by-step sheet for the unrun rows is `docs/policy-compliance/ios-device-run-sheet.md`.

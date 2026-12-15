# iOS 1.0 device QA report (partial: artifact and simulator checks only)

Date: 2026-12-15. Commit `b8a43eec` (branch `claude/ios-device-testing-dfe8cd`), me.oneledger.app 1.0.0 (1).
Build: Release, iOS Simulator (iPhone 17 Pro, iOS 27.2), unsigned/ad-hoc, **no** `EXPO_PUBLIC_*` backend config, local `xcodebuild` from `expo prebuild`.
Screenshots are kept outside the repo (scratchpad). Nothing was installed on or run against the physical iPhone 13: another session owns that device. No production system was touched.

Statuses: PASS = observed. NOT RUN = not observed (a guess is not a result).

## Artifact checks (built `.app`, `plutil` / `codesign`)

| Item | Result | Evidence |
|---|---|---|
| NSFaceIDUsageDescription present | PASS | "Allow OneLedger to use Face ID to unlock the app." |
| Camera / Contacts / Photos strings | PASS | Present and match app.json; contacts string says picker only, not read or kept; camera string says poster photos deleted after reading. **Not yet compared with the published privacy policy text.** |
| Microphone string absent | PASS | Not in plist |
| Dev-only strings absent in Release | PASS | No NSLocalNetworkUsageDescription, no dev launcher scheme (`exp+oneledger`) |
| URL schemes | PASS | `oneledger`, `me.oneledger.app` |
| Associated domains / universal links | PASS (none) | None in app.json or plist; universal links are not offered |
| ATS | PASS | ArbitraryLoads false; AllowsLocalNetworking true (harmless, review) |
| ITSAppUsesNonExemptEncryption | PASS | false |
| aps-environment | NOT RUN | Simulator build has no entitlements. Generated entitlements file says `development`; production value needs the signed App Store archive |
| Privacy manifest, app level | PASS with gap | Declares UserDefaults CA92.1, FileTimestamp C617.1, SystemBootTime 35F9.1; tracking false; **NSPrivacyCollectedDataTypes is empty** |
| Third-party manifests | Gap | 14 manifests found (React, RN deps, Expo modules; ExpoFileSystem adds DiskSpace). **No manifest in SDWebImage, SDWebImageWebPCoder, ZXingObjC, hermes, other Expo frameworks** |
| Compare with App Store Connect's 13 data types | NOT RUN | Requires reading App Store Connect |

## Keychain (code review only, not run on a device)

All secret writes (Supabase session chunks, offline DB key, lock preference, pairing and growth stores) go through `src/lib/device-store.ts` with `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`. Not observed on a device: reboot survival, sign-out clearing, backup restore, and whether Keychain items survive delete and reinstall.

## Behaviour rows

| Row | Result | Note |
|---|---|---|
| App launch, signed out | PASS (simulator) | Welcome screen shown, no crash |
| `oneledger://actions/pay` signed out | PARTIAL | iOS "Open in OneLedger?" prompt, app stays on welcome. Action is not in this commit (not on main) so no further routing expected; queries rejection not exercised |
| O0-O14 offline-first | NOT RUN | Needs sign-in and a backend; no backend/account agreed |
| Face ID/app lock, push, Shortcut, permissions allow/deny/revoke, deep links needing sign-in | NOT RUN | Need a signed-in session and/or the physical iPhone |
| Push delivery | NOT RUN | APNs key, flag and schedule are open in docs/mobile-push.md; enabling is a production change |
| Restore to new phone, real MTN message | NOT RUN | Needs hardware/SIM |

## Defects / open issues

1. Privacy manifest declares no collected data types while App Store Connect declares 13. Confirm intended; do not edit to silence warnings. (open)
2. SDWebImage and ZXingObjC ship no manifest in the built app; Apple's SDK list includes SDWebImage. Check the upload report. (open)
3. Production `aps-environment` unverified. (open)

## Before submission

Superseded: see "Remaining before submission (current)" and "Defect list (current)" at the end of this report.

## Update: physical iPhone 13 (iOS 27.2.1), Release build

Build: Release, Apple Development signed, production backend config, commit `b8a43eec`, installed over the Debug build; launched from the embedded bundle with no Metro requests (observed in launch logs).
Device: iPhone 13, iOS 27.2.1 (from the run sheet header), Release build from `b8a43eec`.

Offline-first rows O0-O6 and O13: **user-reported as done and tested fully on this build; individual observations were not given to Claude, so per-row evidence is not recorded here.** Rows O7-O12 and O14 (data-losing or not reported) remain NOT RUN.
`aps-environment` on this development-signed build is `development`; production value still needs the App Store archive. Correction: the built Info.plist still contains the `exp+oneledger` URL scheme (the local-network string is absent).

## Defect D1: app lock unavailable when Face ID is off for the app (found on iPhone 13, fixed in code, not re-verified on device)

- Observed (user-run, Release build from `b8a43eec`): with Face ID access switched off for OneLedger in iOS Settings, the App lock toggle was disabled with "needs a fingerprint, face or passcode set up", although a device passcode is set. Cancel and failed-Face-ID prompts fell back to the passcode as expected while the lock was on.
- Cause: availability used `isEnrolledAsync`, which on iOS counts biometrics only.
- Fix: availability now uses `getEnrolledLevelAsync() >= SECRET`, so a device passcode is enough. Unit tests added; typecheck clean.
- Still to verify on the phone with a new build: toggle App lock on and unlock via passcode while Face ID is off for the app.

## Face ID and app lock: user-reported results (iPhone 13, Release build from `b8a43eec`, iOS version not yet recorded)

| Step | Result |
| --- | --- |
| Face ID prompt shown on unlock | Observed in user screenshot |
| Failed Face ID (not recognised) | Lock screen stays up, "Try again" offered (user screenshot) |
| Cancel Face ID prompt | iOS passcode prompt shown (user screenshot) |
| Background 30 seconds, return | Relocks (user-reported) |
| Force-quit and reopen | Stays locked (user-reported) |
| Face ID off for the app in iOS Settings | App lock toggle disabled: defect D1 |

## Permissions: user-reported results (iPhone 13, Release build from `b8a43eec`)

| Row | Result |
| --- | --- |
| P2 Camera prompt, Allow | Prompt shown and allowed (user-reported). Exact wording not recorded. |
| P3 Camera denied | Screen shows a way out (user-reported). Wording and what the way out does not recorded. |
| P4 Camera re-enabled, no relaunch | NOT CONFIRMED |
| P5 Revoke while Scan open | NOT RUN |
| P0 Settings toggle list | NOT RECORDED |
| P6 Contacts button | Picker showed, no permission prompt (user-reported). Picking and cancel not confirmed. |
| P7-P8 Contacts cancel, Contacts toggle | NOT RUN |
| P9 Profile photo | Photo picker showed, no permission prompt (user-reported). Pick and result not confirmed. |
| P10-P11 Photo cancel, limited access | NOT RUN |
| P12 Prompt wording vs privacy policy | NOT RUN |

## Permission strings versus the privacy policy (P12): findings and changes

Compared `oneledger-mobile/app.json` usage strings with the Phone permissions section of the policy (`web/components/legal/PrivacyPolicy.tsx` and the in-app copy in `oneledger-mobile/src/features/legal/content.ts`). Code read plus your device observations; the built `Info.plist` was not re-inspected after these edits.

| # | Finding | Change made | Status |
| --- | --- | --- | --- |
| 1 | Two plugins set the iOS camera string. `expo-camera` mentions poster deletion; `expo-image-picker` gave a shorter version. The app only opens the photo library and never launches the camera from the picker (no `launchCameraAsync`). | Image picker camera key set to `false` so only the `expo-camera` string (which matches the policy) is generated. Also removes an unneeded permission declaration. | Changed in code; confirm in the next build's `Info.plist` |
| 2 | The policy said "Face ID or fingerprint", but app lock also accepts the phone passcode. | Policy (web and in-app copy) now says "Face ID, fingerprint or phone passcode" and that we never receive biometric data or the passcode. | Changed; published when the web app deploys |
| 3 | Contacts string covered picking a person but not saving a new contact, which the app does via the system new-contact form. | String now says "to pick one person to pay or to save a new contact". | Changed in code |
| 4 | Push token and alerts statements in the policy not compared (push not tested). | None | NOT RUN |
| 5 | App Store Connect data-safety answers not compared. | None | NOT RUN |

Privacy notes from the review: contacts and photos use the system pickers, which on the tested iPhone showed no permission prompt, so the app receives only what the person picks. No microphone access is requested. Nothing here widens data collection.

Verification: mobile typecheck clean; legal, policy and config test suites pass (6 suites, 19 tests). Web tests were not run (web dependencies not installed here). Policy text on the website changes only when the web app is deployed; that is a production change and was not done.

## Privacy manifest (code and dependency review; Mac steps M1-M6 not yet run)

What was checked from the repository and installed dependencies, not from a built app:
- `app.json` has no `privacyManifests` block. The app-level manifest is generated at prebuild from the native modules, as found earlier: tracking false, accessed-API reasons UserDefaults CA92.1, FileTimestamp C617.1, SystemBootTime 35F9.1, collected data types empty.
- Manifests exist in the packages for expo-application, expo-constants, expo-device, expo-file-system, expo-notifications, expo-system-ui and React Native. None exist in the packages for expo-camera, expo-contacts, expo-crypto, expo-haptics, expo-image-manipulator, expo-image-picker, expo-local-authentication, expo-secure-store, expo-sqlite or expo-router.
- A source search of those manifest-less Expo packages' iOS code found none of the common required-reason APIs (UserDefaults, file timestamps, system uptime, disk space, `stat`). Partial: it covers JS-package iOS sources only; CocoaPods such as SDWebImage, ZXingObjC and hermes are not installed here, so they were not searched.
- Nothing was changed: the manifest is generated, and no edits were made to silence a warning.

Findings:
| # | Finding | Status |
| --- | --- | --- |
| PM1 | App manifest lists no collected data types, but the App Store Connect sheet (`app-store-connect-review.md`) says the app collects name, email, phone, financial info, contacts, photos, user ID, device ID, purchase history and product interaction, all linked to the user and none for tracking. The two should tell the same story. Apple does not require the manifest list to match, but a reviewer reading the Xcode privacy report will see the difference. | OPEN, owner decision |
| PM2 | The sheet says "11 existing types" while the earlier note says App Store Connect lists 13. Which is current was not read from App Store Connect. | OPEN, read ASC |
| PM3 | Frameworks without a manifest (SDWebImage, SDWebImageWebPCoder, ZXingObjC, hermes). Check each against Apple's current list of third-party SDKs that must ship a manifest and signature before treating as a gap or not. | OPEN, M1-M3 and Apple's list |
| PM4 | Three data types recommended in the sheet (message text from the Shortcut, payment info, free-text user content) are not yet applied in App Store Connect. | OPEN, owner decision |
| PM5 | Tracking: none declared, none found (no advertising SDK, no tracking domains). | PASS on code read |

## Offline-first: O7, O9, O10, O11

| Row | Result | Source |
| --- | --- | --- |
| O7 conflict, Keep mine / Use OneLedger's | PASS | Reported by another agent, relayed by the user. Not observed by this session; no per-row evidence or wording recorded |
| O9 sign out with pending entry, same user | PASS | Same source and limits |
| O10 different user, separate data | PASS | Same source and limits |
| O11 expired session, pending kept | PASS | Same source and limits |

Still NOT RUN: O8 (clock +1 day), O12 (failed write), O14 (delete and reinstall).

## Defect list (current)

| ID | Issue | Status |
| --- | --- | --- |
| D1 | App lock unavailable when Face ID is off for the app, even with a passcode set | Fixed in code (`5a4e861`). Not re-verified on a device; needs a new Release build |
| D2 | The Release build still registers the `exp+oneledger` URL scheme | OPEN, owner decision (row L12 shows the behaviour) |
| D3 | The published privacy policy still says "Face ID or fingerprint" until the web app is deployed; the in-app copy changes only with a new build | OPEN, production deploy needs the owner's yes |
| D4 | App privacy manifest lists no collected data types while App Store Connect lists collected data | OPEN, owner decision. Do not edit to silence a warning |
| D5 | SDWebImage, SDWebImageWebPCoder, ZXingObjC and hermes ship no manifest in the built app | OPEN, check against Apple's current SDK list and the upload report |
| D6 | Production `aps-environment` unverified (the dev-signed build shows `development`) | OPEN, needs the App Store archive |
| D7 | Keychain items may survive delete and reinstall (no clearing code found) | NOT REPRODUCED: K4 came back signed out on this phone and build. Reason unknown, so do not assume it holds for every reinstall path (for example an App Store install over a restored backup). Keep as a watch item |
| D8 | App Store Connect count mismatch (sheet says 11 existing types, earlier note said 13) and three recommended types not applied | OPEN, read App Store Connect |

## Remaining before submission (current)

Nothing has been submitted to App Review, and this session made no production changes (no database, Vercel, flag, cron or App Store Connect writes).

**1. Build and re-verify (you run the build; I cannot sign)**
- Make a new Release build from the branch head. Then retest D1 (App lock on, Face ID off for the app, unlock with the passcode) and confirm the camera string in the generated `Info.plist`.
- Make the App Store archive. Check `aps-environment` is `production` and `get-task-allow` is false. Generate the Xcode privacy report (M5).

**2. Rows still NOT RUN or without evidence**
- Face ID: passcode-only retest (D1).
- Permissions: P0 Settings toggle list, P4 camera re-enable without relaunch, P5 revoke while Scan is open, picking and cancelling in the contact and photo pickers.
- Push: all N rows. Real delivery needs the APNs key, the server flag and a real event, which are production changes.
- Shortcut: all S rows. A real MoMo message needs an MTN SIM; without one, state "not verified with a real message".
- Deep links: all L rows, including L11 and L12.
- Keychain: K1 to K7, especially K4 (reinstall).
- Offline: O8, O12 and O14. O12 is recommended as not run on a daily phone.
- Privacy manifest: M1 to M4 on the built app.

**3. Results with weak evidence (recorded as reported, not observed)**
- O0 to O6 and O13: user-reported done.
- O7, O9, O10, O11: PASS reported by another agent, relayed by the user, with no per-row evidence. Add screenshots or notes if they exist.

**4. Owner decisions**
- Keep or remove the `exp+oneledger` scheme in the store build (D2).
- Manifest and App Store Connect data answers: align them, and decide on the three recommended additions (D4, D8).
- Deploy the website policy change (D3).
- Production use for push delivery testing and any further test-account writes.
- Clear Keychain on first launch, if K4 shows items survive reinstall (D7).

**5. Accuracy checks before anyone relies on this report**
- Statements marked "code read" were not observed on a device.
- The iPhone was tested on a development-signed Release build from `b8a43eec`; the D1 fix and policy copy are in later commits.

## Keychain: user-reported device results (iPhone 13, iOS 27.2.1, Release build from `b8a43eec`)

| Row | Result |
| --- | --- |
| K1 reboot, unlock once, open app | Still signed in; app lock asked first (user-reported). No crash reported |
| K3 sign out, force-quit, reopen | Signed out; sign-in screen shown; no stale account details; the welcome, sign-in and sign-up pages shown are the normal signed-out screens (user-reported) |
| K4 delete app (not signed out first), reinstall same Release build | Signed out after reinstall (user-reported). Reason not determined: I found no code that clears the Keychain, so this is an observation, not an explanation |
| K2, K5-K7 | NOT RUN |

## Offline-first: O14 (user-reported)

| Row | Result |
| --- | --- |
| O14 delete app with a pending entry, reinstall | Entry gone after reinstall (user-reported), as the known limit says. Whether the app tells the person this can happen, and where: NOT ANSWERED |

# iOS 1.0 device QA report

A second report, from a separate session that tested app lock with Face ID off and the permission prompts, is in [`ios-device-qa-report-passcode-and-permissions.md`](ios-device-qa-report-passcode-and-permissions.md). Its defect numbers (D1 to D9) are its own and do not match the ones below.

Run 15 December 2026. `me.oneledger.app` 1.0.0 (1). iPhone 13, iOS 27.2.1.
The owner performed every on-device step. PASS means the owner reported the
result or a screenshot shows it; the evidence column says which.

## Builds

| Id | What | Commit | Installed (local time) | Used for |
|---|---|---|---|---|
| A | Debug, local Xcode build, JavaScript from Metro | `b8a43eec` | 13:56 | O0 only |
| B | Release, local Xcode build, production backend | `24904ff3` (`b8a43eec` plus the D1 push fix) | 14:43 | O1 to O7 |
| C | Release, local Xcode build, production backend | `b8a43eec` | about 15:05 | Replaced B. No per-row results |
| D | Release, local Xcode build, production backend | `d7a7feb2` (with D1 and D5 to D7 fixed) | after 18:30 | On the phone now, for the remaining rows |

All four are development-signed. None is an EAS or App Store build (an earlier
version of this report called build A an EAS build; that was wrong).

**Branch state.** Build D includes later work on
`claude/gallant-newton-5j1x2m` that builds A to C did not have. It does not change the offline engine apart from one message in
`status.ts`, but it changes sign-out, push and screens. Run the remaining rows
on a build of the release commit, and repeat a short O3, O5 and O6 there.

## Offline-first

| Row | Result | Build | Evidence |
|---|---|---|---|
| O0 storage card | PASS | A, B | Screenshots: "Encrypted offline storage: on", database version 3 of 3 |
| O1 first download | PASS | B | Screenshot: list loaded, synced 14:45 |
| O2 offline force-quit and reopen | PASS for session and list | B | Screenshots, plus owner confirmed the force-quit. **App lock was off, so "lock still gates the UI" is NOT RUN** |
| O3 add expense offline | PASS | B | Screenshots: "Saved on this phone", "Offline · 1 saved", row badge, 1 waiting |
| O4 Home offline | PARTIAL | B | Screenshot: reported balance and unsynced note shown, but no estimate (D6). Today's totals not confirmed |
| O5 reconnect | PASS on the phone | B | Owner: entry appears once. Count on a second device or web not stated |
| O6 force-quit mid-sync | PASS on the phone | B | Owner: each of three entries appears once. Count on web not stated |
| O7 conflict | PASS | B | Screenshots of the conflict and both buttons; owner confirmed both buttons work |
| O8 clock +1 day | NOT RUN | | |
| O9 sign out with pending entry | NOT RUN | | |
| O10 different user | NOT RUN | | |
| O11 session expires offline | NOT RUN | | |
| O12 storage full or failed write | NOT RUN | | |
| O13 Sync screen | PARTIAL | B | Screenshots show waiting, attention and decision counts. Reset cursor not shown |
| O14 delete app with pending entry | NOT RUN | | |

In a second session the owner also reported "that stage was done and tested
fully" for O0 to O6 and O13, without per-row detail. It is not used as evidence.

## Other areas

| Area | Result | Note |
|---|---|---|
| Face ID and app lock | NOT RUN | Owner confirmed a passcode is set. Steps sent, no results yet |
| Keychain: reboot, sign-out, restore to a new phone | NOT RUN | Code: every secret uses `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` |
| Push: prompt, register, delivery, tap, denied | NOT RUN | APNs key, server flag and schedule are listed as open in `docs/mobile-push.md` |
| iPhone Shortcut end to end | NOT RUN | Not verified with a real message |
| Permissions: contacts, camera, photos | NOT RUN | Strings below |
| Deep links | NOT RUN on device | No associated domains, so no universal links |

## Build artifact (build B, read with `plutil` and `codesign`)

| Item | Result | Evidence |
|---|---|---|
| Face ID, camera, contacts, photos strings | PASS | Present and equal to `app.json`. Not yet compared with the privacy policy |
| Microphone and local-network strings | PASS (absent) | |
| `exp+oneledger` URL scheme | Open (D9) | Dev launcher scheme is still in the Release plist |
| `aps-environment` | NOT PROVEN | `development`, normal for development signing. Needs the App Store archive |
| App privacy manifest | Gap (D10) | UserDefaults CA92.1, FileTimestamp C617.1, SystemBootTime 35F9.1, tracking false, collected data types **empty** |
| SDK manifests | Gap (D11) | From the second session's simulator build: 14 manifests; none for SDWebImage, SDWebImageWebPCoder or ZXingObjC |
| Comparison with the 13 App Privacy types | NOT RUN | |

## Defects

| # | Defect | Status |
|---|---|---|
| D1 | An old notification tap could re-open after sign-out and sign-in | Fixed in `c5fd93ec` with a test. Not checked on device |
| D2 | Signing out offline drops the local push token while the server row stays, so the old account's alerts can still reach the phone | Fixed on the release candidate: the phone revokes itself without a session, and the sender skips ended sessions. Tested over HTTP. Not checked on a device |
| D3 | App lock turns itself off at launch if biometrics are removed or not enrolled, even with a passcode set | Fixed on the release candidate: stays on, the phone passcode unlocks it, and with no passcode only a fresh password sign-in does |
| D4 | No universal links | Confirm intended |
| D5 | "1 local changes", "1 change clash" | Fixed, tests added |
| D6 | Offline Home card gave no estimated balance | Fixed, test added. Recheck O4 on the next build |
| D7 | Saving a category offline says the rule "couldn't be" saved without saying the phone is offline | Fixed, test added |
| D8 | Sync screen, with the encryption status, is unreachable when synced and Integrations is off for the account | Fixed: Settings has a Device sync row |
| D9 | `exp+oneledger` scheme in Release builds | Fixed, absent from the Release build |
| D10 | Manifest lists no collected data types; App Store Connect declares 13 | Fixed: the manifest lists the same 13 types as App Store Connect |
| D11 | Some SDKs ship no privacy manifest | Fixed for SDWebImage (built from source). Check Apple's upload report |
| D12 | On a row with the "Saved on this phone" badge the category is cut off ("Gr…"), and the badge also shows when only a category change is unsynced | Badge shortened to "Not synced" so the category fits. Still shown for category-only changes, which is accurate |
| D13 | Profile save offline says "Please try again" without saying the phone is offline | Fixed, test added |
| D14 | iOS kept database responses and sign-in tokens in an unencrypted web cache, also after sign-out. Affects builds A to D | Fixed, checked on a simulator. The next build deletes the old files |

## Test data

The owner confirmed on 15 December 2026 that the account on the phone is a
disposable test account, so O9, O10 and O14 may be run on it.
The invented entries ("Test Coffee",
"Dup A", "Dup B", "Dup C") are in the production database and were not removed.
Screenshots are not committed.

## Before submission

1. Finish O8 to O12 and O14, the O2 lock check, and the areas above.
2. Build the release commit, recheck O3 to O6, then check the store-signed
   archive for `aps-environment`, the URL schemes and the privacy report.
3. Confirm D4 (no universal links) is intended.

Nothing was submitted to App Review.

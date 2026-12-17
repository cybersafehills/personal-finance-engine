# iPhone 13 run sheet (user performs, Claude records)

Device: iPhone 13, iOS 27.2.1. App: me.oneledger.app 1.0.0 (1) already installed (build provenance unknown: record the commit if known).
Use the disposable test account and invented data only. Tell Claude the result of each step in one line (PASS / FAIL / what you saw). No real data in screenshots.

Safe rows (no data loss) first:
1. O0: More > Sync > "Storage on this phone". Read the encryption line and the code in brackets, if any.
2. O1: Signed in, open Transactions. List loads?
3. O3/O4: Airplane mode. Add an expense ("QA test 1", 1,000). Chip says offline and saved? Pending badge? Home totals updated?
4. O2: Force-quit with airplane mode still on, reopen. Still signed in, list present, lock (if on) asks first?
5. O5: Airplane mode off. Chip clears? On web, exactly one "QA test 1"?
6. O6: Airplane on, add 3 entries, off, force-quit within 2 s of reconnect, reopen. Count of those entries on web (expect 3).
7. O13: Sync screen counts. 
8. Face ID: More > lock on (prompt wording). Background 30 s, return: relock? Cancel Face ID: falls back to passcode? Settings > OneLedger > Face ID off: behaviour? Force-quit: still locked? (Needs a device passcode: Claude saw passcodeRequired=false.)
9. Permissions: Contacts (picker only), Scan (camera allow/deny/revoke), Profile photo (photos). Wording of each prompt.
10. Push: More > Turn on phone alerts: prompt wording, allow, then deny path. Delivery stays NOT RUN (server flag off).
11. Shortcut: More > Automatic tracking walkthrough; paste a synthetic message from docs/momo-ingest-contract.md only.

Needs your explicit yes first (loses data): O8 clock +1 day, O9 sign out with pending entry, O10 user switch, O11 expired session, O14 delete and reinstall, backup restore.

## Permissions (P rows): non-destructive, disposable account only

Code read (not observed on a device): camera is requested on the Scan screen (`scan.tsx`, `useCameraPermissions`). Contacts uses the system contact picker (`phone-contacts.ts`, `presentContactPickerAsync`). Profile photo uses `launchImageLibraryAsync`. On iOS the contact picker and photo picker are expected to need no permission prompt. Treat that as a hypothesis to check, not a result.

For each row record: exact prompt wording, what the app showed, PASS/FAIL. Screenshots of prompts only; no real contacts, photos or codes in frame.

| Row | Steps | Expect |
| --- | --- | --- |
| P0 | Settings > OneLedger: note which toggles exist (Camera, Contacts, Photos, etc.). | Only permissions the app actually uses |
| P1 | Fresh state (reset via Settings > General > Transfer or Reset > Reset Location & Privacy would affect other apps: do NOT; instead delete and reinstall the Release build only if you accept losing local data). If not resetting, skip to P3. | n/a |
| P2 | Scan > first open. Read the camera prompt text. Tap Allow. | Prompt matches `cameraPermission` in app.json; viewfinder works |
| P3 | Settings > OneLedger > Camera off. Reopen Scan. | A clear explanation and a way to open Settings or enter the code manually; no crash or blank screen |
| P4 | Turn Camera on again, reopen Scan. | Camera works without relaunch |
| P5 | Revoke Camera while Scan is open (switch to Settings and back). | App recovers; no crash |
| P6 | Pay > tap the contact button. | Record whether a prompt appears; picker shows; pick one invented contact |
| P7 | Cancel the contact picker. | Returns cleanly; nothing stored |
| P8 | Settings > OneLedger > Contacts off (if the toggle exists). Tap the contact button. | Record behaviour: picker still works, or clear message |
| P9 | Profile > change photo. Record whether a prompt appears. Pick an invented image. | Photo set; app did not need full library access |
| P10 | Cancel the photo picker. | Returns cleanly |
| P11 | Photos set to None/Limited if shown in Settings; repeat P9. | Clear behaviour, no crash |
| P12 | Compare each prompt wording against the privacy policy text. | Wording matches actual use |

## Push notifications (N rows): disposable account only

Code read (not observed on a device): turning alerts on calls `enablePush` (`push.ts`): it asks iOS for permission, gets an Expo push token, and registers it with the server. Turning off calls `disablePush`, which asks the server to delete this install's token. On launch the app silently re-registers if alerts are on and never prompts. Tapping a notification routes by `resourceType` (`push-routing.ts`); anything unexpected opens the notifications list.

Rules: never paste or screenshot a push token. Prompt and banner screenshots only. Sending a real push needs a real server event on the test account, which writes production data: ask first, one event at a time.

| Row | Steps | Expect |
| --- | --- | --- |
| N0 | Find where alerts are switched on in the app (PhoneAlerts). Before touching it, check Settings > Notifications > OneLedger: is OneLedger listed, and what is the state? | Record state |
| N1 | Turn alerts on. Read the iOS prompt wording, tap Allow. | App shows alerts on; no error |
| N2 | Settings > Notifications > OneLedger. Record Allow Notifications, Banners, Sounds, Badges. | Matches what the app needs; note anything surprising |
| N3 | Force-quit, reopen. | Alerts still on; no second prompt |
| N4 | Server check, counts only: is there exactly one push-device row for the test account? (assistant can run a read-only count if you say yes) | 1 |
| N5 | With the app in the background, cause one real event on the test account (needs a yes; name the event). | Banner arrives; text has no financial detail beyond what the policy allows |
| N6 | Tap the banner. | Opens the right screen (transaction, request, support, forecast or notifications list) |
| N7 | App in the foreground, cause the same event type. | Banner shows (handler is set to show it) |
| N8 | Tap a notification from a force-quit state. | App launches into the right screen |
| N9 | Turn alerts off in the app. | Alerts off; N4 count drops to 0 |
| N10 | Turn alerts on, then deny in iOS Settings > Notifications > OneLedger. Reopen app and try to turn on. | Clear message pointing to Settings; no crash; no token kept |
| N11 | Sign out while alerts are on. Count again. | Token removed for that account (note: removal needs to run while signed in) |
| N12 | Deny the permission prompt on first ask (needs a state where it has not been asked yet; otherwise NOT RUN). | Same clear message as N10 |

Caveat: this phone has a development-signed build, so it registers with the sandbox push environment. A push failing to arrive here is not proof that the App Store build fails. The production APNs check needs the archive build and is a separate step.

## Deep links (L rows): non-destructive

Code read (`native-actions/routes.ts`, not observed on a device): only the `oneledger://` scheme is handled, and the app has no associated domains. Links may only navigate. `oneledger://actions/<name>` works for: wallets, pay, send-money, request-money, scan, record-expense, record-income, transactions, services, airtime, utilities. Any query string on an `actions/` link, a fragment, a port, credentials, whitespace or a link over 2048 characters sends the person to the home screen. Detail links need a valid UUID and keep only the ID. Pair links need one `c` parameter in the `olp_` format. While signed out or in MFA, a valid target is held in memory only and opened after sign-in.

How to open a link on the phone: type it into Safari's address bar, or paste it in Notes and tap it. iOS shows "Open in OneLedger?"; record that. Use invented values only.

| Row | Link or step | Expect |
| --- | --- | --- |
| L1 | Signed in: `oneledger://actions/pay` | Pay sheet opens; nothing pre-filled; no payment started |
| L2 | Signed in, one at a time: `actions/scan`, `actions/transactions`, `actions/wallets`, `actions/request-money`, `actions/send-money`, `actions/record-expense`, `actions/services` | Each opens its own screen |
| L3 | `oneledger://actions/pay?amount=5000&to=test` | Home screen. Pay sheet NOT opened and amount not used |
| L4 | `oneledger://actions/pay#x` and `oneledger://actions/notreal` | Home screen |
| L5 | `oneledger://transaction/00000000-0000-4000-8000-000000000000` (invented, not a real ID) | Not-found state or home, no crash, no other person's data |
| L6 | `oneledger://pair?c=bad` | Home screen |
| L7 | Signed out: open `oneledger://actions/pay` | Sign-in screen; after signing in with the test account, Pay sheet opens. Force-quit before signing in: the link is forgotten |
| L8 | App lock on, app locked: open `oneledger://actions/pay` | Lock screen first; record where you land after unlocking |
| L9 | Force-quit app, then open `oneledger://actions/pay` | Cold start lands on the right place |
| L10 | MFA prompt showing (only if MFA is on for the test account) | Link does not skip MFA |
| L11 | Tap an `https://` link to the OneLedger website from Safari or Notes | Opens the website, not the app (there are no associated domains) |
| L12 | `exp+oneledger://expo-development-client/?url=http://example.invalid` | Record what happens. The Release build still registers this scheme; decide whether that is acceptable for the store build |

Optional on the Mac for scripted launches: `xcrun devicectl device process launch --device <id> me.oneledger.app --payload-url 'oneledger://actions/pay'`. Not needed for the rows above.

## Keychain (K rows)

Code read (`src/lib/device-store.ts`, not observed on a device): every secret write (session chunks, offline database key, app-lock preference, push token, pairing and growth stores) goes through `expo-secure-store` with `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`. That means readable after the first unlock following a reboot, and never synced to iCloud Keychain or carried to another device by a backup. I found no code that clears the Keychain on a fresh install. iOS normally keeps Keychain items after an app is deleted, so a reinstall may still be signed in. That is the main thing to check, and the app's own privacy claim should match whatever you see.

Use the disposable account only. K1–K3 are non-destructive. K4–K6 change or remove data and need a yes from you first.

| Row | Steps | Expect |
| --- | --- | --- |
| K1 | Signed in. Restart the iPhone (power off and on). Unlock the phone once, then open OneLedger. | Still signed in; app lock (if on) asks for Face ID or passcode; no crash |
| K2 | Restart the iPhone but open OneLedger only after the first unlock. Repeat with the phone locked and an alert arriving (if push is on). | Background refresh does not fail; record anything odd |
| K3 | Sign out, force-quit, reopen. | Signed out; sign-in screen; no stale account name shown |
| K4 | (needs yes, loses local data) Signed in with a known offline entry. Delete the app, reinstall the same Release build, open it. | RECORD whether you are still signed in, and whether the old offline entry is gone. If still signed in, this is a finding for the report |
| K5 | (needs yes) If K4 left you signed in: sign out, delete, reinstall again. | Fresh signed-out state |
| K6 | (needs yes, uses a second device or an encrypted backup restore) Restore a backup onto another iPhone, or onto this one after a reset. Open OneLedger. | Signed out and asked for sign-in, because items are this-device-only. If it opens signed in, that is a defect |
| K7 | Account deletion on the test account (only if you want it tested; irreversible for that account). | Keychain entries removed; reinstall is signed out |

Record for each: iOS version, build and commit, what you saw. No tokens, keys or screenshots of Keychain contents. I cannot read the device Keychain from here, so these rows can only report behaviour, not stored values.

## iPhone Shortcut, MoMo capture (S rows)

Code read (`src/app/(app)/shortcuts.tsx`, `ios-shortcuts/`, not observed on a device): iOS does not let the app read messages. The person sets up a shortcut named "OneLedger Capture" and a Messages automation that passes each matching message to it as Input; the shortcut sends the text to the account. Setup pairs the phone to the account (pairing code `olp_...`), then the app polls for device status and shortcut delivery. The built-in test input is `oneledger:test`. Troubleshooting entries in the app cover: shortcut not found, "Configure Sender", confirm-every-time, nothing recorded, new iPhone.

Privacy points to confirm (the policy says the Shortcut sends the text of matching messages to the account, and that deleting the automation stops it):
- only messages that match are sent, not the whole inbox
- the automation can be stopped from the phone and from the app
- no message text is stored on the phone beyond what the shortcut does

Real MoMo messages come from a real MTN SIM and contain real money details. Do NOT use them for this test. Use the built-in test input, and invented text typed into another phone if you want a message-triggered run.

| Row | Steps | Expect |
| --- | --- | --- |
| S0 | Open the Shortcuts setup screen in the app (More > Shortcuts). Record the three steps and their wording. | Matches the policy description; says what is sent |
| S1 | Tap through step 1, add "OneLedger Capture" in the Shortcuts app. Note every iOS prompt (permissions, sharing). | Only expected prompts; record wording |
| S2 | Use the app's test button (sends `oneledger:test`). | App reports the test arrived; no transaction created from it |
| S3 | Run the shortcut on its own from the Shortcuts app with no input. | Does nothing harmful; clear result or error |
| S4 | Create the Messages automation as the app describes. Record the sender filter and the Run Immediately / Confirm Before Run setting. | Matches the instructions on screen for this iOS version (record the version) |
| S5 | Send an invented message from another phone that contains the filter text (for example "RWF"), nothing real. | Automation fires; app shows delivery; no real account data in the text |
| S6 | Send a message that does NOT match. | Nothing sent |
| S7 | Turn the automation off in Shortcuts. Send a matching message again. | Nothing sent |
| S8 | In the app, remove the device (clear credential). | Device status shows disconnected; a later test run is rejected |
| S9 | Compare each prompt and instruction with the policy text on iPhone Shortcuts. | Statements are accurate |
| S10 | Real MoMo message end to end. | NOT RUN unless a real MTN SIM and a disposable wallet are available. Without one, state "not verified with a real message" in the report |

I cannot inspect the Shortcut contents from here. If you share a screenshot of the shortcut's actions, blur anything personal first.

## Privacy manifest (M rows): done on the Mac, no phone or account needed

Run these against the Release build you installed (`DerivedData/.../Release-iphoneos/OneLedger.app`) and, later, the App Store archive. Read only; change nothing.

| Row | Command or step | What to record |
| --- | --- | --- |
| M1 | `find OneLedger.app -name PrivacyInfo.xcprivacy` | Every manifest path in the built app |
| M2 | `ls OneLedger.app/Frameworks` | Every embedded framework |
| M3 | Frameworks in M2 with no manifest in M1 | Names (earlier run: SDWebImage, SDWebImageWebPCoder, ZXingObjC, hermes and other Expo frameworks) |
| M4 | `plutil -p` on the app-level `PrivacyInfo.xcprivacy` | NSPrivacyTracking, NSPrivacyTrackingDomains, NSPrivacyAccessedAPITypes, NSPrivacyCollectedDataTypes |
| M5 | In Xcode, Organizer > the archive > right-click > Generate Privacy Report | The PDF Xcode produces. Keep it out of the repo if it names data you consider private |
| M6 | Compare M4 and M5 with the App Privacy answers in App Store Connect | Every difference, with the ASC type and the manifest entry |

## Offline-first, remaining rows (O7-O12, O14)

O0-O6 and O13 are recorded as user-reported done. Full expectations are in `docs/ios-device-test-checklist.md`. Order below is least to most disruptive. Test account only, invented entries named "QA test ...". Say yes to each row before you start it; the data-losing ones are marked.

| Row | Steps | Expect | Cost |
| --- | --- | --- | --- |
| O7 | Airplane on. Edit the category of "QA test 1" in the app. On web, change the same entry's category to a different one. Airplane off. | Conflict shown with "Keep mine" and "Use OneLedger's". Try both on two different entries. Nothing silently overwritten | Edits test-account data on production. Needs yes |
| O9 | Airplane on, add "QA test 9". Sign out (read any warning text). Airplane off, sign in as the same user. | Entry syncs once. Record the warning wording on sign-out | Sign-out with a pending entry. Needs yes |
| O11 | Add an entry offline, let the session expire (or ask me to shorten it if your backend allows; otherwise NOT RUN). Reopen offline, then go online. | "Sign in to sync" shown; entry kept; syncs after sign-in | Needs yes; may need a backend setting I will not change |
| O10 | Sign in as a second disposable account. | None of the first account's data is visible; the first account's pending entries stay out of view | Needs a second test account and a yes |
| O8 | Settings > General > Date & Time: turn off Set Automatically, set +1 day. Add "QA test 8" offline, reconnect. | Entry held with a plain-language reason, not lost. THEN turn Set Automatically back on and confirm the held entry resolves | Changes the phone clock. Needs yes. Restore the clock right after |
| O12 | Simulate a failed write only if you can do it safely. Filling the iPhone's storage is NOT recommended on a daily phone. | Error shown; nothing half-saved | Recommend NOT RUN on device. Native evidence was reported by Codex for the storage layer and was not re-run by me |
| O14 | Add "QA test 14" offline. Delete the app. Reinstall the same Release build. Sign in. | Entry is gone (known limit: the key is device-only). Check whether the user was told this could happen, and where | Loses local data. Needs yes. Also answers Keychain K4 |

Record per row: PASS, FAIL or what you saw in one line, the exact wording of any message, and the iOS version (iOS 27.2.1 per the header above). Never use real transactions.

## App Store archive checks (A rows): read-only, on the Mac

I cannot sign, so you make the archive and export. I do not create or revoke certificates or profiles, and I do not upload anything. Validate in Organizer is fine (it does not submit to App Review). Uploading to App Store Connect or TestFlight is a separate step and needs your yes.

Make it from the branch head, so the D1, camera string and policy fixes are in. Then:
1. `xcodebuild archive -workspace ios/OneLedger.xcworkspace -scheme OneLedger -configuration Release -archivePath ~/OneLedger.xcarchive` (no `-allowProvisioningUpdates`).
2. Export with `method: app-store` to `~/OneLedgerExport`, and unzip the `.ipa` to a folder; call its `Payload/OneLedger.app` `APP` below.

| Row | Command | Expect |
| --- | --- | --- |
| A1 | `plutil -p APP/Info.plist` (version, build, bundle id, minimum iOS) | 1.0.0, build 1 or higher, `me.oneledger.app` |
| A2 | `codesign -d --entitlements :- APP` | `aps-environment` = `production`; `get-task-allow` absent or false; no `associated-domains`; nothing unexpected |
| A3 | `security cms -D -i APP/embedded.mobileprovision` | Distribution profile: no `ProvisionedDevices`, `get-task-allow` false, expiry in the future |
| A4 | `plutil -p APP/Info.plist` usage strings and URL schemes | Camera string is the expo-camera one; Face ID, contacts, photos strings present; no microphone string; schemes listed (note `exp+oneledger`, D2); ATS: `AllowsLocalNetworking` noted; `ITSAppUsesNonExemptEncryption` false |
| A5 | `ls APP/Frameworks` and `ls APP \| grep -i bundle` | No dev launcher or dev menu frameworks; `main.jsbundle` present |
| A6 | M1 to M4 from the privacy manifest section, on this APP; then Organizer > archive > Generate Privacy Report | Manifest list; frameworks without a manifest (D5); report saved outside the repo |
| A7 | `strings APP/main.jsbundle \| grep -iE 'service_role\|sb_secret\|BEGIN PRIVATE KEY'` | No matches. The public anon key is fine; only secrets matter |
| A8 | Organizer > Validate App | Pass or the exact messages |

Send me the output of each, with device IDs, profile names and any key-like strings removed. Then I will fill D3 (policy), D5 and D6 in the report with what you observed. Until then A rows stay NOT RUN.

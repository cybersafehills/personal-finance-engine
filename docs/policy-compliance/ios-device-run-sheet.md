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

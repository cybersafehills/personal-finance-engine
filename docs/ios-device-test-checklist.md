# iOS device test checklist: offline-first and system actions

Prepared 12 December 2026. Docs only: no EAS, signing, Xcode project or shared build changes.
Build, signing and device registration belong to Codex (see `docs/IOS_XCODE_CODEX_SETUP.md`).

## 0. Status of the code under test

- **Offline-first is already on main** (`oneledger-mobile/src/offline`, migrations `20270102000000` and `20270103000000`, both byte-identical to `origin/feat/offline-first-foundation`). Main's copy is the newer one: it adds database-recovery handling (an unreadable database is preserved, never deleted), a recovery test and hardened balance and sync code. The branch `feat/offline-first-foundation` is superseded; do not merge it.
- `docs/offline-first.md` still says "not yet merged or device-tested". The merged part is stale; the device-tested part is still true.
- **iOS system actions** (`docs/ios-system-integration.md`) are behind `ONELEDGER_IOS_ACTIONS=1`. Simulator evidence exists for the app icon actions and the small widget only.
- **Reported by Codex (not independently re-run by me):** on the physical iPhone 13, SQLCipher encryption, database migration, transaction rollback, wrong-key recovery and Keychain persistence all passed. Rows O12 and the Keychain check below therefore have native evidence for the storage layer; the user-visible behaviour (rows O1 to O14) is still to be run.
- Since the first version of this checklist, the Sync screen has a "Storage on this phone" card (PR #417). Use it first (row O0).

## 1. Preconditions (Codex-owned)

- [ ] Development build installed on the iPhone (not Expo Go: SQLCipher and the extension need a native build).
- [ ] The build includes SQLCipher. Confirm `PRAGMA cipher_version` returns a row. If the app shows offline storage switched off, the build lacks it.
- [ ] `EXPO_PUBLIC_OFFLINE_DISABLED` is unset.
- [ ] For system actions: `ONELEDGER_IOS_ACTIONS=1` in the same local and remote build environment, and extension id `me.oneledger.app.actions` is signed.
- [ ] Disposable test account, sandbox data only. A second device or web session on the same account.
- [ ] Record iOS version, build id and commit for every run.

## 2. Offline-first on device

Each row: do the step, expect the result, tick when observed.

| # | Step | Expected |
|---|---|---|
| O0 | Open Sync, read "Storage on this phone" | "Encrypted offline storage: on". Database version equals the expected version. If "off", the code in brackets says why: `no_encryption` (build lacks SQLCipher), `key_lost` (key unreadable, data preserved) or `open_failed`. Stop and report if off |
| O1 | Sign in online, open Transactions | First download completes; list appears |
| O2 | Airplane mode, force-quit, reopen | Stored session opens the app; list still present; app lock still gates the UI |
| O3 | Add an expense offline | "Saved on this phone"; header chip "Offline · 1 saved"; row has a pending badge |
| O4 | Check Home | Today's totals update; balance shows confirmed and estimate separately |
| O5 | Reconnect | Chip clears; badge goes; row appears exactly once on the second device or web |
| O6 | Add 3 entries offline, force-quit mid-sync after reconnect | No duplicates after relaunch (idempotent replay) |
| O7 | Edit a category offline, change the same row's category on web, reconnect | Conflict shown; "Keep mine" and "Use OneLedger's" both work; nothing silently overwritten |
| O8 | Set device clock +1 day, add an entry, reconnect | Held with a plain-language reason; record kept; not lost |
| O9 | Sign out with a pending entry, sign in as the same user | Entry syncs |
| O10 | Sign in as a different user | The other user's data is not visible; separate database |
| O11 | Let the session expire offline | "Sign in to sync" shown; pending work kept; resumes after sign-in |
| O12 | Fill storage on a test device, or simulate a failed write | Error shown; nothing half-saved |
| O13 | Sync screen | Shows pending, held and failed counts; reset cursor keeps unsynced work |
| O14 | Delete the app with a pending entry, reinstall | Entry is lost (known limit, device-only key). Confirm the user is told this is possible |

**Keychain check (iOS specific).** After O3, restore the device from a backup or move to a new phone if you can. The key is `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, so the database must be unreadable there: the app should report the data as preserved but unreadable, never delete it, and re-download synced data. Confirm no plaintext `.db` file is created.

## 3. iOS system actions on device (flag on)

Needs a build that includes PR #412 (system actions) and PR #417 (diagnostics). Merge state of #412: see `docs/ios-system-actions-review.md`. Do not run this section on a main-only build: the actions do not exist there.

Run each P0 action (send-money, scan, services, record-expense) from: app icon quick action, widget, Control Center and Lock Screen control (iOS 18+), Shortcuts and Siri.

| # | Scenario | Expected |
|---|---|---|
| S1 | Cold, warm and background launch | Lands on the exact screen; no duplicate navigation |
| S2 | Locked phone, app lock on | Local authentication first, then the destination |
| S3 | Signed out | Sign-in, then the destination (action under 120 seconds old) |
| S4 | Expired session or MFA required | Re-auth, then the destination |
| S5 | Switch Space or sign out with an action pending | Stale action discarded |
| S6 | Camera denied (scan) | Recovery path shown |
| S7 | Offline launch of record-expense | Screen opens; entry saves locally (ties to O3) |
| S8 | Double tap the same control within 1.2 seconds | One navigation |
| S9 | Large text, VoiceOver, Reduce Motion, dark and tinted modes, StandBy | Usable; labels read correctly |
| S10 | Remove the flag and rebuild | Extension absent; app unaffected |

Never complete a payment during these tests. Cancel before submitting or dialling.

## 4. Evidence to record

Device model, iOS version, build id, commit, date, pass or fail per row, a screenshot for each failure. No personal data in screenshots.

## 5. Open items that need Codex

1. Signed development build with the iPhone UDID registered.
2. Confirm SQLCipher is linked in the iOS binary (an iOS runtime check has never run).
3. Extension provisioning for `me.oneledger.app.actions`.
4. Refresh `docs/offline-first.md` status once O1 to O14 are checked. I will do this after results, as it is documentation only.

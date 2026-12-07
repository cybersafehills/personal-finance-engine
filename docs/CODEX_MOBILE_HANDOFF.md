# OneLedger mobile Codex handoff

Updated 4 December 2026. Work continues in `/Users/yvesdolton/Projects/personal-finance-engine/.worktrees/current-mobile-email`, branch `codex/mobile-foundation`, based on freshly fetched main `938ff2ff445e3dea056f9cbb0d2adf09da99fdc7` (PR #343). Changes are local and uncommitted. The older dirty parent checkout on `fix/mobile-pay-saveon-ui` was preserved; do not reset or merge it wholesale.

## Implemented

- Recoverable session, MFA and app-lock startup with bounded requests, retry screens and protection against stale results. Signup, sign-in and email verification release busy states after failures; resend cooldown survives reopening.
- Resumable onboarding intent and tracking setup, guarded saves, account lookup recovery and reuse of confirmed account creation on completion retry. Supported tracking pairs active, unarchived MTN MoMo accounts in RWF.
- Tracking distinguishes setup tests from real accepted messages, waiting, newer rejections and unavailable status. iPhone setup preserves saved credentials on transient errors; native Android status and test failures offer recovery.
- Pay checks receiver, amount, payer and available fee basis before handoff. Drafts expire after 24 hours and are scoped by user and Space, preserve idempotency keys and exclude arbitrary dial codes. Failed handoff recording is separate from dialer failure; opening the dialer does not prove payment.
- Offline sync isolates database runs, stops old-account work safely and retains operation IDs for replay. Queue read failures and conflicts are visible; discard requires confirmation. Unreadable encrypted databases are preserved instead of deleted, and failed sync does not report up-to-date.
- Small-screen layout fixes, Expo patch updates, development-client profiles, Node 22 setup and lint cleanup. The critical cross-spawn tooling advisory was resolved; 26 moderate dependency advisories remain without forced dependency changes.

See `oneledger-mobile/README.md` for commands and behavioral details. Read `oneledger-mobile/AGENTS.md` before editing. Preserve server authorization, financial units, user/Space isolation and payment reconciliation. Configure native projects through Expo configuration/plugins and local modules, never manual edits to generated native directories.

## Validation

Final JavaScript validation passes: 210 suites and 1,935 tests, TypeScript, and lint with no warnings. Expo Doctor passed 20/20. Production JavaScript exports pass for Android, iOS and web, including the latest auth changes. Browser smoke checks covered welcome, empty sign-in validation and signup navigation without credentials or account creation.

Android native development build succeeded with `:app:assembleDebug`, arm64-v8a only, and its APK signature verifies. All 45 Kotlin capture tests pass across nine test classes. Generated configuration enables SQLCipher; its runtime persistence/recovery still needs a device check. The manifest includes the capture notification listener and boot receiver, without READ_SMS or RECEIVE_SMS.

APK: `/Users/yvesdolton/Projects/personal-finance-engine/.worktrees/current-mobile-email/oneledger-mobile/android/app/build/outputs/apk/debug/app-debug.apk`

SHA256: `1181b1b1d5577ab613251f35550d2140f08241ab5ec86c533cf8a7f66b6352ee`

This is a debug development client requiring Metro, not a standalone release. No app was installed or uninstalled. Full Xcode is unavailable, so no local iOS native compilation was attempted.

## Development environment

Use Node 22.22.3 (`.nvmrc`). Metro uses LAN port 8090 and Expo Go at `exp://192.168.1.14:8090`; browser preview is `http://localhost:8090`. If the process stops, run `npm run start:go` from the mobile directory. Stop it before switching to `npm run start:dev` for the APK. Use the link printed for the selected runtime. The LAN IP can change.

Ignored local environment values were reused without printing secrets. The app targets the existing live API `https://www.oneledger.me`; use disposable data. Both www and app API origins returned the expected unauthenticated 401 on `/api/mobile/inbox`. This is reachability evidence, not authenticated authorization certification.

The two existing public Supabase values were configured in EAS's development environment only. Production settings, database migrations and feature flags were not changed. No commit, push, store submission or production deployment was performed. The approved internal iOS Simulator build was uploaded to Expo and completed successfully.

## iOS cloud build submitted

The user explicitly approved the archive upload on 4 December 2026 after automatic approval review required specific authorization. Expo accepted build `0fcbeddc-e47f-4195-96e9-1a179f4f1543` with profile `development-simulator`; it is an internal iOS Simulator build, not a store submission. Build completed successfully on 4 December 2026 at 07:45 Africa/Kigali. [Build details](https://expo.dev/accounts/dolyindesign/projects/oneledger/builds/0fcbeddc-e47f-4195-96e9-1a179f4f1543).

A local EAS archive inspection succeeded. The archive contains repository source and Git metadata; configuration candidates were example env files only, with no live env, signing credentials or provisioning profiles. The compressed upload was 15.2 MB. EAS CLI downloaded the completed 55.4 MB artifact successfully. Its Info.plist confirms `me.oneledger.app`, version `2.0.0` (1), targeting iPhoneSimulator. Local app: `/var/folders/nd/s0mtdgmd4gn_7g0qhwjw100c0000gn/T/eas-cli-nodejs/eas-build-run-cache/6c66451a-7901-4f47-9f6d-05b73ebd96bb_0fcbeddc-e47f-4195-96e9-1a179f4f1543.app`. Local archive directory: `/private/tmp/oneledger-ios-local-archive`.

## Remaining acceptance work

Install and test the completed internal iOS Simulator build on a Mac with full Xcode. Test native Android capture under background/permission restrictions, encrypted storage recovery, real iPhone Shortcut automation, push delivery, biometrics, signup/email/MFA, cross-Space access and sync on devices with disposable accounts. Real USSD handoff and settlement need provider-message checks. Refresh older release/privacy documents before store submission; they contain historical implementation assumptions.

Official references consulted: [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/), [Expo CLI](https://docs.expo.dev/more/expo-cli/) and [development builds](https://docs.expo.dev/develop/development-builds/introduction/).

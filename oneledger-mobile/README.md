# OneLedger unified mobile development

The Expo SDK 58 app lives here. Follow `AGENTS.md` for implementation rules. The repository's separate top-level `android/` directory is the older capture companion; the current app's Kotlin capture engine is in `modules/oneledger-capture/`.

## Local setup

Use Node 22, matching mobile CI. With nvm installed:

```sh
cd oneledger-mobile
nvm use
npm ci
```

Copy `.env.example` to the ignored `.env.local` if it does not already exist, and set the three required public values. Never put a Supabase service-role key in this app. `EXPO_PUBLIC_API_BASE_URL` chooses the web server providing `/api/mobile/*`; a production URL means development actions use that live backend. Use disposable test accounts and data.

## Preview on the phone

```sh
npm run start:go
```

This starts Metro on LAN port 8081. Open the printed `exp://<computer-LAN-IP>:8081` address in Expo Go on the same network. Browser preview uses `http://localhost:8081`. If the phone cannot connect, check the computer's current LAN address and firewall.

Expo Go supports screen development, but cannot validate the custom capture/poster modules or SQLCipher storage. Push and biometric behavior also need a suitable native build and device.

## Native development builds

`expo-dev-client` is installed. `eas.json` includes `development` for physical devices and `development-simulator` for an iOS Simulator. These are separate from preview and production profiles.

Cloud builds need the public Supabase values in Expo's `development` environment; ignored `.env.local` files are not uploaded. The existing setup helper now targets development, preview and production:

```sh
# Deliberately uploads the two public Supabase values from .env.local.
./scripts/set-eas-env.sh
```

The API origin is set in each EAS profile. After signing into the EAS CLI, choose the required build:

```sh
npx eas-cli@latest build --platform android --profile development
npx eas-cli@latest build --platform ios --profile development
npx eas-cli@latest build --platform ios --profile development-simulator
```

Install the resulting build, then start its development server:

```sh
npm run start:dev
```

Only one server can use port 8081. Stop the Go server before starting the development-client server. Use the URL printed for that runtime; the native development client uses a different link from Expo Go. Rebuild the native binary when native dependencies or native app configuration change.

Local builds use `npm run android` or `npm run ios` with the appropriate Android toolchain or full Xcode installation. Native projects are generated; configure behavior through `app.json`, `app.config.ts`, plugins and the local modules.

## Checks

```sh
npm run typecheck
npm run lint
npm test -- --ci --runInBand
npx expo-doctor
npm run test:web-build
```

Session restoration, app-lock initialization and password sign-in have 30-second deadlines. Startup failures show a retry action and keep account screens closed until session restoration, MFA assurance and app-lock initialization succeed. Transport, startup failure, retry and late-result behavior have regression coverage.

JavaScript tests and exports do not replace native builds or phone checks. Before release, verify real signup/email delivery, MFA, cross-Space access, offline persistence/sync, capture recovery, push and USSD handoffs with disposable accounts.

## Onboarding and tracking behavior

Account setup resumes from the server's saved profile, preferences and intent. The optional tracking step uses the iPhone Shortcut flow on iOS and the native connection flow on supported Android builds. Tracking currently pairs active MTN MoMo accounts in RWF; other account providers remain available outside this tracking setup. If the account lookup fails, setup offers a retry rather than assuming an account exists. Once account creation is confirmed, retrying a failed completion in the same setup form reuses that account; reopening setup checks for a supported existing account before offering creation.

The iPhone tracking console distinguishes setup confirmation, waiting for a message, a real accepted message, a recent rejection and unavailable status. A successful test or credential use alone does not prove a message arrived. Status reads refresh while focused and when returning to the app. A failed read preserves the saved connection and offers recovery instead of silently restarting pairing. Android status and test failures also offer retries. These states reflect observed delivery; they do not certify that the operating system's automation or background service will always run.

## Pay and offline recovery

Pay shows the receiver, supplied name, source account, amount and available fee basis before handoff. An unknown fee stays explicitly unknown. Opening the dialer is never proof of payment, and a failed handoff-recording request is distinguished from a failed dialer launch. An unrecorded launch disables another launch of the same draft and offers a status refresh.

Unfinished payment forms are saved in the device store, scoped to the signed-in user and active Space, and expire after 24 hours. Explicit contacts, links and scans take precedence over old drafts. Restored forms retain their request key so retries can reuse the same server intent; changing the payment changes that key. Arbitrary dial codes are excluded because they can contain a PIN. Check provider messages before continuing a recovered draft. Device-store failure means recovery cannot be guaranteed; the form reports that limitation.

The sync screen shows pending changes, conflicts, failed actions and online-only mode. A failed queue read does not look like an empty queue. Discarding an unsent change requires confirmation. Sync tasks are isolated by database and stop when their account is no longer active; an interrupted delivery can be replayed with its existing operation ID. Unreadable encrypted databases are preserved instead of automatically deleted. A failed sync or unfinished first download does not show an up-to-date status.

Email verification and resend recover from thrown failures and have request deadlines. Resend cooldowns use elapsed clock time, including time spent outside the app, and cannot run concurrently with verification.

## Current native build verification

On 4 December 2026, the Android development client compiled successfully for arm64-v8a and passed APK signature verification. All 45 native capture unit tests pass. The generated debug APK is at `android/app/build/outputs/apk/debug/app-debug.apk`. It requires the development Metro server and is not a standalone release build. No phone installation or acceptance test has been performed. A differently signed existing installation can prevent an update; preserve unsynced data before deciding how to install a development build.

The user approved uploading the source archive to Expo on 4 December 2026. Internal iOS Simulator build `0fcbeddc-e47f-4195-96e9-1a179f4f1543` completed successfully. [Build details and download](https://expo.dev/accounts/dolyindesign/projects/oneledger/builds/0fcbeddc-e47f-4195-96e9-1a179f4f1543). Simulator runtime testing still requires full Xcode. JavaScript exports for iOS, Android and web pass independently of native compilation.

## Unified preview source

This integration is on `codex/unified-mobile-preview`, combining current main with the preserved startup, verification, onboarding, drafts, tracking, offline and amber changes from the former port-8090 checkout. Use this checkout and port 8081 going forward. See `../docs/UNIFIED_MOBILE_PREVIEW.md`.


## Growth onboarding in iOS Simulator

Run `npm run start:onboarding:ios` in this checkout, then open the development
client using the development-client URL below. This dedicated command enables the new-user
journey and keeps trial screens off. It leaves the ordinary development, preview
and production flags unchanged. The native billing adapter remains unavailable.

For a future native rebuild, use the `development-onboarding-simulator` EAS
profile. It extends the existing internal simulator development profile; it is
not an App Store build and does not submit anything. JavaScript-only onboarding
changes can reuse the existing SDK 58 development client.

For the existing native client, connect it explicitly (replace `<simulator-udid>`
with the desired simulator's ID):

```sh
xcrun simctl openurl <simulator-udid> 'exp+oneledger://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8093&disableAutoLaunch=1'
```

The `expo-development-client` link works with the installed client; a generic
HTTP link opens a browser, and the newer `__expo_url` link can leave this client
on its launcher. `disableAutoLaunch=1` suppresses the developer-menu overlay.

Use the separate **OneLedger Growth Signup** simulator to start with clean app
storage. The configured backend is live, so use an email address you control and
a dedicated test account. Walk through welcome → goals/questions → saved plan
selection → signup → email verification → account setup → plan review → Home.
Close and reopen during signup/verification to check resumption. Continue with
existing access at plan review; no purchase or trial can start. No test account
is created automatically. Keep Metro running while using this development app.

## Growth onboarding in Expo Go

Run `npm run start:onboarding:go` in this checkout. This starts a separate Expo Go
preview on LAN port 8094, enables the new questions, and keeps trial screens off.
Use the terminal QR code in Expo Go on the same Wi-Fi network. On a physical
iPhone, Expo CLI and Expo Go must be signed in to the same Expo account.
Use SDK 58-compatible Expo Go and a dedicated test email on the live backend.

This preview covers signup, email verification, preferences, plan review, and Home.
Expo Go does not include the custom capture/poster modules or SQLCipher, so it
cannot validate those native features; the existing online-only fallback preserves
the encrypted-storage requirement. Billing remains unavailable. Use a development
build for native capture, device push, biometric, and encrypted offline checks.

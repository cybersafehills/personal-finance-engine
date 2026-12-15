# App Store Connect readiness: OneLedger for iOS

Prepared 15 December 2026 from the repository (branch base `b8a43ee`). Every
status is derived from the code and configuration, not from App Store Connect:
**nothing here was entered in, or read from, App Store Connect, and no iOS build
exists yet.** Where a statement depends on a build artifact it is marked
OWNER-ACTION with the command that proves it.

Status key: **PASS** verified in source or in a local `expo prebuild`;
**FAIL** was wrong and is **fixed in this change** (noted); **OWNER-ACTION**
needs a decision, an account step or a build to verify. Paths are relative to
the repo root; `app.json` means `oneledger-mobile/app.json`.

How the native output was checked: `npx expo prebuild --platform ios --no-install`
was run on a scratch copy of `oneledger-mobile/` (Expo SDK 58.1). The generated
`Info.plist`, entitlements and privacy manifest are quoted below. This proves
the configuration; it does not replace inspecting the real EAS archive.

## 0. Summary for the owner

| # | Item | Status |
|---|---|---|
| 1 | Bundle id, version, build number, icon, splash, display name | PASS |
| 2 | Permission strings (camera, contacts, photos, Face ID) match code; none missing, none requested without a use | PASS |
| 3 | `ITSAppUsesNonExemptEncryption` set to false | PASS (see 1.5, SQLCipher decision) |
| 4 | App-level Apple privacy manifest | **FAIL, fixed** (was absent) |
| 5 | `eas submit` had no iOS block (would prompt for the app) | **FAIL, fixed** (`ascAppId` added) |
| 6 | Account deletion (5.1.1(v)) | PASS in code; **OWNER-ACTION** (production switches and cron are not confirmed on) |
| 7 | Sign in with Apple (4.8) | PASS, not applicable (email and password only) |
| 8 | In-app purchase, restore purchases (3.1.1, 3.1.2) | PASS for 1.0 only while plans stay hidden; recorded, paywall audited elsewhere |
| 9 | Financial-app seller identity (3.2.1(viii)) | **OWNER-ACTION, highest rejection risk** |
| 10 | Support URL | OWNER-ACTION (use `/help`; `/legal/support` is a 404 until an env var is set) |
| 11 | Screenshots | OWNER-ACTION (existing set is 6.3 inch; capture 6.9 inch) |
| 12 | Demo account and review notes | OWNER-ACTION (text drafted in section 6) |
| 13 | Production build, TestFlight, privacy label, age rating, release option | OWNER-ACTION |

Files changed in this task: `oneledger-mobile/app.json` (privacy manifest),
`oneledger-mobile/eas.json` (iOS submit block),
`oneledger-mobile/src/__tests__/config/app-store-config.test.ts` (13 guards),
and this file.

## 1. Configuration (`app.json`, `app.config.ts`, `eas.json`)

`app.config.ts` only adds the Android `google-services.json`; it does not touch
iOS. `app.json` is the iOS source of truth.

### 1.1 Identity

| Item | Value | Status | Evidence |
|---|---|---|---|
| Bundle identifier | `me.oneledger.app` | PASS | `app.json:12`; prebuild `CFBundleIdentifier` = `$(PRODUCT_BUNDLE_IDENTIFIER)` |
| Marketing version | `1.0.0` | PASS | `app.json:6` (prebuild `CFBundleShortVersionString`) |
| Build number | `1` | PASS, **OWNER-ACTION each upload** | `app.json:13`. `eas.json:4` has `appVersionSource: local` and `eas.json:31` `autoIncrement: false`, so EAS never bumps it. Raise `ios.buildNumber` for every TestFlight/store upload or App Store Connect rejects the duplicate |
| Home-screen name | `OneLedger` | PASS | `app.json:3` (prebuild `CFBundleDisplayName`) |
| iPad | iPhone only (`supportsTablet: false`, `TARGETED_DEVICE_FAMILY = 1`) | PASS | `app.json:11`. No iPad screenshots are needed |
| Minimum iOS | 16.4 | PASS | prebuild `IPHONEOS_DEPLOYMENT_TARGET`; the poster module's podspec needs 16.0 |
| Orientation | Portrait (plus upside-down in plist) | PASS | `app.json:7` |
| Appearance | `userInterfaceStyle: automatic`; dark splash configured | PASS | `app.json:9,92`. `docs/mobile-release.md` still says "light-only"; that line is stale. Capture screenshots in light mode unless the listing should show dark |

### 1.2 Icon and splash

| Item | Status | Evidence |
|---|---|---|
| App Store icon: 1024 x 1024, opaque (RGB, no alpha) | PASS | `assets/branding/ios-app-icon-1024.png`, PNG colour type 2. Guarded by the new test. Apple rejects icons with transparency |
| Splash: logo on white, dark variant on `#0d0e11` | PASS | `app.json:92-103`; generated `SplashScreen.storyboard` |
| Provenance and softness of the 1024 icon | OWNER-ACTION (cosmetic) | `docs/ONELEDGER_BRAND_ASSETS.md`, `docs/mobile-release.md` "Known limits": the 1024 source is interpolated about 2.2x; a vector source would be sharper. Not a rejection reason |

### 1.3 Permissions: strings against what the code uses

Generated `Info.plist` keys, and the code that justifies each:

| Capability | Plist key and string | Code that uses it | Status |
|---|---|---|---|
| Camera | `NSCameraUsageDescription`: "Allow OneLedger to read payment QR codes and merchant posters. Poster photos are processed on your phone and deleted after reading." (`app.json:73`) | `src/app/(app)/scan.tsx:1,50,161` (`CameraView`, `useCameraPermissions`); poster text recognition via `modules/oneledger-poster/ios` (Vision) | PASS. Used and described. The image-picker plugin repeats a camera string (`app.json:114`) but the app never calls `launchCameraAsync`; harmless, consistent wording |
| Contacts | `NSContactsUsageDescription`: "OneLedger opens your contacts only when you tap the contact button ... It does not read or keep your address book." (`app.json:107`) | `src/features/pay/phone-contacts.ts:69,85,104` (`presentContactPickerAsync`, `presentFormAsync`; permission is requested at runtime only on Android, line 58) | PASS. On iOS the picker and the new-contact form are system UI and show no prompt, but Contacts.framework is linked, so the string must stay. It is accurate |
| Photo library | `NSPhotoLibraryUsageDescription`: "Choose a profile picture for your OneLedger account." (`app.json:113`) | `src/features/profile/photo-picker.ts:4` (`launchImageLibraryAsync`, system picker) | PASS. Used. (File is owned by the profile work stream; no change made) |
| Photo library "add" | none | No `saveToLibraryAsync`/media-library import anywhere in `src/`. Exports use the share sheet (`src/features/account/save-export.ts`) | PASS, none needed |
| Face ID | `NSFaceIDUsageDescription`: "Allow OneLedger to use Face ID to unlock the app." (`app.json:67,81`) | `src/features/lock/LockProvider.tsx:54,67` (`authenticateAsync`, `hasHardwareAsync`) | PASS. Without this key a Face ID device would crash or fall back; it is present |
| Microphone | not present | Plugins set `microphonePermission: false` (`app.json:74,115`); no audio API in `src/` | PASS. Nothing requested, so nothing to justify |
| Notifications | no plist string (iOS has none) | `src/features/push/push.ts:70-72` asks only when the person turns alerts on | PASS. Prompt is user-initiated, not at launch |
| Local network | `NSLocalNetworkUsageDescription` and `NSBonjourServices` appear in the prebuilt plist | Added by `expo-dev-client`. `node_modules/expo-dev-launcher/plugin/build/withDevLauncher.js:62-85` adds a release-build script that deletes both keys | PASS in theory. **OWNER-ACTION:** after the first production build confirm they are absent: `unzip -p OneLedger.ipa 'Payload/*/Info.plist' | plutil -p -` (or `eas build:inspect`). If present, Apple may ask why a finance app discovers local devices |
| Tracking (ATT) | `NSUserTrackingUsageDescription` absent | No `expo-tracking-transparency`, no ad or analytics SDK (`package.json`); the guard test fails if one is added | PASS. ATT prompt not needed (section 2.3) |
| Location, Bluetooth, health, calendar, motion | absent | Not imported anywhere | PASS |
| Background modes | none | Push is foreground registration plus Apple's default delivery; no `UIBackgroundModes` in the plist | PASS |

No permission is requested without a use, and none is used without a string.

### 1.4 Entitlements, URL scheme, universal links, ATS

| Item | Finding | Status | Evidence |
|---|---|---|---|
| Push entitlement | `aps-environment = development` in the generated entitlements | PASS, **OWNER-ACTION to confirm** | Generated `OneLedger.entitlements`. The `expo-notifications` plugin (`app.json:85`) defaults to `development`; EAS re-signs store builds with the distribution profile, which carries `production`. Verify on the archive: `codesign -d --entitlements :- OneLedger.app` shows `production`. Needs an APNs key: `npx eas-cli credentials -p ios` (EAS can create and store it; `docs/mobile-apple-developer-setup.md` step 4) |
| Other capabilities | none (no App Groups, Sign in with Apple, Associated Domains, HealthKit, Apple Pay) | PASS | Entitlements file holds only `aps-environment`. The register the bundle id in the developer portal needs just Push Notifications |
| URL schemes | `oneledger`, `me.oneledger.app`, and `exp+oneledger` (the development client's own scheme) | PASS | prebuild `CFBundleURLTypes`; scheme at `app.json:5`. `exp+oneledger` stays in release builds; harmless |
| Associated Domains / universal links | not declared | PASS (nothing to match) | No `associatedDomains` in `app.json`/`app.config.ts`. The web app publishes **no** `apple-app-site-association` (no file under `web/public/`, `web/app/`, `web/proxy.ts` or `web/vercel.json`; `marketing/` neither). The app never receives `https://` links: deep links are `oneledger://` only (`src/app/+native-intent.tsx`, `docs/ios-system-actions-review.md` section 2). Do **not** add `associatedDomains` unless the AASA file is published first, or installs fail provisioning checks |
| App Transport Security | `NSAllowsArbitraryLoads = false`, `NSAllowsLocalNetworking = true` | PASS | Generated `Info.plist`. The API and Supabase are HTTPS (`eas.json:33`) |
| Orientation / launch | portrait, `UILaunchStoryboardName=SplashScreen` | PASS | Generated plist |
| iOS system actions (App Intents, widgets, Control Center) | **Not in this build.** `with-native-actions.cjs` only enables them with `iosAppIntents: true`; the plugin is applied with defaults at `app.json:50` | PASS, **do not enable for 1.0** | `docs/ios-system-actions-review.md` verdict "Not ready to merge" (never run on a device). No extension target means no extra bundle id or signing is needed for 1.0 |

### 1.5 Export compliance

`ITSAppUsesNonExemptEncryption` is **false** (`app.json:14-16`, prebuild plist), so
App Store Connect will not show the export-compliance question on each upload.

| Check | Status |
|---|---|
| All network traffic is HTTPS via the system (exempt) | PASS |
| Local database encryption: `expo-sqlite` with `useSQLCipher: true` (`app.json:61`) | **OWNER-ACTION** |

SQLCipher is encryption beyond the plain operating-system HTTPS stack. The
repository's own note (`docs/policy-compliance/app-store-listing.md`, "Other
checks") is that it is built to use Apple's CommonCrypto (`SQLCIPHER_CRYPTO_CC`),
which is how the `false` answer was justified. That is a reasonable reading but
it is a legal declaration by the account holder, not an engineering fact. If
the owner or counsel prefers the cautious path, set `usesNonExemptEncryption`
to `true` and answer "standard encryption, mass-market, no annual report needed
for self-classification under ECCN 5D992" in App Store Connect. France has a
separate declaration requirement if the app is distributed there; the listed
territories (Rwanda, Kenya, Uganda, Tanzania, DR Congo) are not affected.

### 1.6 EAS profiles and exact commands

`eas.json` profiles: `development`, `development-simulator`,
`development-onboarding-simulator`, `preview`, `production`. Only `production`
produces an App Store build (`distribution` defaults to `store`).

| Item | Status | Evidence |
|---|---|---|
| `production` points at `https://www.oneledger.me` | PASS | `eas.json:33`; guarded by test |
| Growth onboarding and trial paywall flags absent from `production` | PASS | `src/lib/config.ts` defaults both off unless set to `"true"`; they are set only in the simulator profile (`eas.json:15-19`). **OWNER-ACTION:** `npx eas-cli env:list --environment production` must not contain `EXPO_PUBLIC_GROWTH_ONBOARDING` or `EXPO_PUBLIC_TRIAL_PAYWALL`, because EAS environment variables can override a profile |
| Supabase URL and anon key in the production environment | OWNER-ACTION | `oneledger-mobile/scripts/set-eas-env.sh` copies them from `.env.local` to development, preview and production. An empty value makes `isConfigured` false and the app cannot sign in. Confirm with `env:list` |
| `eas submit` iOS target | **FAIL, fixed** | `eas.json` had only an Android submit block. Added `submit.production.ios.ascAppId = "6846672560"` (the Apple ID recorded in `docs/policy-compliance/app-store-connect-review.md`). Submission no longer prompts for, or mistypes, the app |
| EAS build image / Xcode version | OWNER-ACTION | `eas.json` sets no `ios.image`, so EAS uses its current default. Apple only accepts uploads built with the current minimum Xcode/SDK; if the upload is refused with "SDK version" (ITMS-90725), set `"ios": { "image": "latest" }` on `production` |

## 2. Privacy manifest and App Privacy labels

### 2.1 Privacy manifest

| Item | Status | Evidence |
|---|---|---|
| App-level `PrivacyInfo.xcprivacy` | **FAIL, fixed** | Prebuild of the original config produced **no** `.xcprivacy` in the app target (`docs/policy-compliance/audit-register.md` D17 predicted this). Added `ios.privacyManifests` to `app.json:18-32`; a second prebuild now writes `ios/OneLedger/PrivacyInfo.xcprivacy` with the declarations below and `NSPrivacyTracking = false`, no tracking domains, no collected-data entries |
| SDK manifests | PASS | `expo-application`, `expo-constants`, `expo-device`, `expo-file-system`, `expo-notifications`, `expo-system-ui` ship their own `PrivacyInfo.xcprivacy`; React Native ships `React/Resources/PrivacyInfo.xcprivacy`. Pod privacy aggregation is on (generated `Podfile`: `privacy_file_aggregation_enabled` unless `apple.privacyManifestAggregationEnabled == 'false'`), so the archive merges them |
| Required-reason API declarations (app level) | PASS | User defaults `CA92.1` (app's own data), file timestamp `C617.1`, system boot time `35F9.1`. These are the categories React Native, Reanimated and Expo's file and SQLite layers touch, and what Apple flags most often (email ITMS-91053). The app's own Swift (`modules/oneledger-poster/ios/OneLedgerPosterModule.swift`) uses none of them |
| Confirm on the real archive | OWNER-ACTION | In Xcode: Product > Archive > Generate Privacy Report, or inspect the uploaded build's email from Apple. Add any category it names to `app.json:ios.privacyManifests` and rebuild. The libraries with native code and no manifest of their own (expo-sqlite, expo-secure-store, expo-camera, expo-contacts, expo-image-picker, expo-local-authentication, reanimated, worklets, screens, svg) are the usual source |

### 2.2 App Privacy nutrition label: data types actually collected

Rule used (Apple): "collected" means it leaves the device and is readable for
longer than needed to serve the request. There is no third-party analytics,
advertising or crash SDK (`package.json`); the only third-party recipients are
the push delivery services (Expo, Apple). Everything below is **not used for
tracking**. This agrees with `docs/policy-compliance/app-store-connect-review.md`;
the table adds the code evidence checked in this pass.

| Data type | Collected | Linked to user | Tracking | Purpose | Evidence |
|---|---|---|---|---|---|
| Email Address | Yes | Yes | No | App Functionality | Supabase sign-up `src/features/auth/SessionProvider.tsx:155` |
| Name | Yes | Yes | No | App Functionality | Profile display name; payee and requester names |
| Phone Number | Yes | Yes | No | App Functionality | Payee numbers saved in the account; a single contact the user picks (`phone-contacts.ts`) |
| Payment Info | Yes | Yes | No | App Functionality | Recipient bank account numbers typed or picked and stored |
| Other Financial Info | Yes | Yes | No | App Functionality | Transactions, balances, budgets, goals, fees |
| Purchase History | Yes | Yes | No | App Functionality | The user's own transaction history; no App Store purchases exist |
| Emails or Text Messages | Yes | Yes | No | App Functionality | The iOS Shortcut sends MoMo message text to the user's account (`docs/momo-ingest-contract.md`) |
| Photos or Videos | Yes | Yes | No | App Functionality | Profile photo upload. Scan and poster photos stay on the device and are deleted after reading |
| Contacts | Yes (conservative) | Yes | No | App Functionality | One chosen contact's name and number can be saved. The address book is never uploaded |
| Other User Content | Yes | Yes | No | App Functionality | Transaction notes, payment-request descriptions, support requests |
| User ID | Yes | Yes | No | App Functionality | Supabase user id |
| Device ID | Yes | Yes | No | App Functionality | Expo push token, only after the user turns alerts on (`push.ts`); capture pairing credential |
| Product Interaction | Yes | Yes | No | App Functionality (add Analytics only if growth events are on) | Notification read state; growth events are off in the `production` profile |
| Customer Support | Yes **now** | Yes | No | App Functionality | In-app OneLedger Support exists in this tree (`src/app/(app)/support/`); the older audit's "possible removal" is no longer true if the support gate is on in production |
| Biometrics, location, health, browsing/search history, advertising data, diagnostics | No | | | | Face ID is handled by the OS and never received. No crash or diagnostics SDK |

Notes for the owner:

- "Customer Support" and "Other User Content" depend on whether the in-app
  support gate is on in production (`docs/in-app-support-runbook.md`). Declare
  them if it will be on at release, which this tree assumes.
- If AI report commentary or partner offers become reachable from the iOS app,
  re-read section 5.1.2 below before changing any answer.
- The Privacy Policy URL is `https://app.oneledger.me/legal/privacy`
  (`web/app/legal/privacy/page.tsx`). The **User Privacy Choices URL** is
  `https://app.oneledger.me/legal/privacy-choices`
  (`web/app/legal/privacy-choices/page.tsx`); confirm both return 200 signed
  out and that it is entered.

### 2.3 App Tracking Transparency

Not needed. No data is combined with other companies' data for advertising, no
advertising identifier is read, and no SDK tracks across apps. Leave the "Do you
use data to track?" answer as No and do not add `NSUserTrackingUsageDescription`.

## 3. Review-guideline risks

| Guideline | Finding | Status | Evidence |
|---|---|---|---|
| **5.1.1(v) account deletion** | A person can start deletion in the app: Settings > Delete account and Settings > Privacy > "Export or delete your data" both open `/delete-account`. Flow: GET state, hold-to-confirm "Schedule deletion", cancellable for 30 days, data export offered first. Server: `POST /api/mobile/account/deletion` schedules (guarded by `ACCOUNT_DELETION_ENABLED`) and enforces MFA; a daily cron route `process-account-deletions` (guarded by `ACCOUNT_DELETION_EXECUTE_ENABLED`) calls `erase_account`, which deletes the data, queues and purges the stored files, and deletes the `auth.users` row | PASS in code. **OWNER-ACTION, blocks submission** | App: `src/app/(app)/delete-account.tsx`, `src/features/account/api.ts`, `settings.tsx:56`, `privacy.tsx:24`. Server: `web/app/api/mobile/account/deletion/route.ts`, `web/lib/account-deletion.ts`, `web/app/api/cron/process-account-deletions/route.ts`, `supabase/migrations/20270304000000_account_erasure_files.sql`, `supabase/migrations/20261203000000_account_erasure.sql:365`. **Not confirmed in production** (`docs/policy-compliance/audit-register.md` D1): the cron job is applied by hand (`supabase/scheduling/activate_account_deletions.sql`), and both switches must be `true` in Vercel production. **If `ACCOUNT_DELETION_ENABLED` is not true when the reviewer opens the screen, the app shows "Account deletion isn't available yet" (`delete-account.tsx:132`), which fails 5.1.1(v).** Verify with the demo account before submitting |
| 5.1.1(v) detail: 30-day delay | Apple permits a confirmation step and a short grace period if the user is told clearly; the screen states the date and the cancel option | PASS | `delete-account.tsx:107-146`. Put the 30-day behaviour in the review notes (section 6) |
| **4.8 Sign in with Apple** | Sign-in is OneLedger's own email and password through Supabase (`SessionProvider.tsx:128,155`). No Google/Facebook/other third-party login (no `signInWithOAuth`, no OAuth SDK) | PASS, not applicable | grep of `src/` and `package.json` |
| **3.1.1 / 3.1.2 subscriptions and IAP** | The app has no purchase SDK. `billingAvailable()` returns `false` (`src/features/plan/billing.ts:18`), `plansVisible()` follows it (`src/features/plan/visibility.ts:5`), `startTrial` and `restorePurchases` are stubs that say "isn't available yet". The trial flag is off in `production`. No IAP products exist in App Store Connect | PASS for 1.0 as long as plans and prices stay hidden. **Recorded only: the plan/paywall work stream is auditing this.** If subscriptions are enabled before submission: StoreKit products, a visible Restore Purchases, renewal and cancellation text, links to Terms of Use and the Privacy Policy in-app and in the listing, and the Paid Apps agreement are all required (3.1.2). `/legal/terms` does not exist yet (`docs/policy-compliance/audit-register.md` D6; draft in `docs/policy-compliance/drafts/`). Any plan screen that shows prices but cannot sell is a 2.1 rejection |
| **1.1 / 1.2 user-generated content** | No chat, feed or public profile. Content one user authors that another can see: a payment-request page opened by link (`web/app/r/[token]/page.tsx:107` shows the sender's description), a profile name and photo shown to a payee, and Space members. No report or block control exists for the public request page | PASS with a low residual risk, **OWNER-ACTION** | 1.2 mandates filtering, a report path, blocking and published contact for apps with UGC. Mitigations to state in the notes: requests are one-to-one by private link, rate-limited (`web/lib/payment-requests/rate-limit.ts`), and OneLedger Support / `contact@cybersafehills.com` handles abuse reports. If a reviewer pushes back, add "Report this request" to the page and a line in the policy |
| **5.1.2 data sharing** | No data sold or shared for advertising. Report AI commentary sends figures to an outside AI provider **only** when switched on from the web (the mobile app has no toggle); bill reading likewise (`docs/policy-compliance/audit-register.md` D9). Push tokens go to Expo and Apple | PASS for iOS 1.0. **OWNER-ACTION:** if `BILLS_ENABLED` or AI commentary is reachable on iOS, the policy and in-app disclosure must name the provider and ask permission first (5.1.2(i)) |
| **5.1.1 privacy policy** | Linked in the listing and in the app (sign-up screen `src/app/sign-up.tsx:92`, `src/app/privacy-policy.tsx`, Settings) | PASS | Policy text is not legally reviewed (`audit-register.md` section 4); owner decision |
| **3.2.1(viii) / 5.1.1(ix) financial apps** | Apple expects apps that provide financial services to be submitted by the legal entity that provides them. OneLedger is record-keeping only, but the developer account is an **Individual** while the operator is a company (`docs/mobile-apple-developer-setup.md` section 0; `app-store-connect-review.md` risk 5) | **OWNER-ACTION. Highest rejection risk** | Options: (a) enrol the company as an Organization (needs a D-U-N-S number) and submit from it; (b) keep the individual account, state clearly in the notes that the app does not provide financial services (wording in section 6), and accept the risk that review asks for a transfer. Individual accounts cannot be converted; an app transfer later keeps the bundle id but needs push keys redone |
| **2.1 app completeness** | The Shortcut automation needs a real MTN MoMo message; the reviewer has none | OWNER-ACTION | Demo account with seeded data, notes in section 6. The Shortcut step is optional in the app and can be skipped |
| **2.1 / 2.5 USSD dialling** | Pay actions open `tel:` with `*` and `#` encoded (`src/features/pay/saved-codes.ts:26`, `src/app/(app)/pay-new.tsx:416`). Apple's dialer may refuse codes containing these characters, and they only work on a Rwandan network | OWNER-ACTION | Device test on an iPhone before submitting (`docs/ios-device-test-checklist.md`; `app-store-listing.md` blocker 4). Say in the notes that a failed dial is expected outside Rwanda |
| 5.1.1(i) permission prompts | Camera and Face ID prompts are user-initiated; contacts and photos use system pickers; push is requested only on tap | PASS | Section 1.3 |
| 4.2 minimum functionality | Full ledger, budgets, goals, reports, import, offline storage | PASS | Provide seeded data so the reviewer sees it |
| 1.4 / 5.2 third-party marks | Descriptions mention MTN MoMo | OWNER-ACTION | Use the name only descriptively ("supports ... MTN MoMo messages"), as the draft does, and say OneLedger is not affiliated. Do not put "MTN" or "MoMo" in keywords |

### 3.1 Licensing statement for the financial-app question (honest wording)

Use in the review notes and, if App Store Connect asks:

> OneLedger is a personal finance record-keeping and budgeting tool. It is
> non-custodial: it does not hold, transmit, exchange or lend money, it is not
> a bank, payment institution or mobile money provider, and it does not
> initiate payments. Where the app helps with a payment it only prepares a
> USSD dial code for the user's own mobile operator; the user completes and
> confirms the payment on their phone with the operator, and OneLedger never
> receives a PIN. Because OneLedger provides no regulated financial service, it
> holds no financial-services licence. It is operated by CyberSafeHills &
> Partners Ltd and submitted by [account holder name]; [if the account stays
> individual: the company will take over the listing through App Store
> transfer].

The owner (and counsel) must confirm the last sentence and that no Rwandan
regulatory authorisation is needed for preparing USSD codes
(`audit-register.md` section 4 lists this as unsettled).

### 3.2 Age rating questionnaire answers

Rating currently recorded as 4+ (`app-store-listing.md`). Recommended answers:

| Question | Answer |
|---|---|
| Cartoon or fantasy violence, realistic violence, sexual content, nudity, profanity, horror, alcohol/tobacco/drugs, medical or treatment information, gambling and contests, simulated gambling | None |
| Unrestricted web access | No (links open in the system browser, not an in-app browser: `Linking.openURL`) |
| Messaging and chat, user-generated content | None. State in the notes that payment-request descriptions are one-to-one |
| Parental controls, age assurance | None |
| Result | 4+ (account terms say 18+, which is a policy statement, not the rating) |

## 4. Listing metadata (paste-ready)

Existing saved drafts are in `docs/policy-compliance/app-store-listing.md`;
the values below keep those where they are right and fix the two limits that
were off.

| Field | Limit | Draft | Count |
|---|---|---|---|
| App name | 30 | `OneLedger: Financial Companion` | 30 (at the limit; the home-screen name stays `OneLedger`) |
| Subtitle | 30 | `Budgets, goals and wallets` | 26 |
| Promotional text | 170 | `See where your money goes. Keep wallets, budgets and savings goals together, and record MTN MoMo messages automatically with an Apple Shortcut.` | 143 |
| Keywords | 100 | `budget,expenses,spending,tracker,savings,goals,wallet,income,cash,ledger,RWF,Rwanda,Kigali,momo` | 95 (no brand names of other companies; do not repeat words from the name or subtitle) |
| Support URL | | `https://www.oneledger.me/help` | live (`marketing/src/pages/help.astro`, shows `contact@cybersafehills.com`). Do **not** use `https://app.oneledger.me/legal/support` yet: it returns 404 until `SUPPORT_PUBLIC_EMAIL` is set (`web/app/legal/support/page.tsx:17`) |
| Marketing URL | | `https://www.oneledger.me` | live |
| Privacy Policy URL | | `https://app.oneledger.me/legal/privacy` | exists (`web/app/legal/privacy/page.tsx`) |
| User Privacy Choices URL | | `https://app.oneledger.me/legal/privacy-choices` | exists (`web/app/legal/privacy-choices/page.tsx`); confirm deployed |
| Copyright | | `2026 CyberSafeHills & Partners Ltd` | |
| Category | | Primary **Finance**; secondary **Productivity** | The saved draft says Productivity first. Finance is accurate and invites the 3.2.1(viii) scrutiny already discussed; Productivity-first is defensible for a budgeting tool. Pick one deliberately |
| What's New (1.0.0) | 4,000 | Not shown for a first version. For the first update: `Clearer Home, Pay and More screens, faster loading, and a profile picture sticker you can change any time.` (adjust to what actually ships) | |
| Availability | | Rwanda, Kenya, Uganda, Tanzania, DR Congo (already chosen) | |

Description: use the saved text in `app-store-listing.md` (4,000 limit, well
under). Before pasting, confirm each bullet exists in the submitted build, and
add or remove lines for features finished in this release (stickers, sign-out
from More, notifications); delete "Turn on two-step verification" if it is not
reachable from the build.

### 4.1 Screenshots

| Requirement | Status |
|---|---|
| Required set: iPhone **6.9 inch**: 1320 x 2868, 1290 x 2796 or 1260 x 2736 (PNG/JPEG, no alpha, 1 to 10 images). iPad not needed | OWNER-ACTION |
| Existing set `docs/policy-compliance/app-store-screenshots/01..07` is **1206 x 2622** (the 6.3 inch size), RGB, no alpha | Valid only as a 6.3 inch set. App Store Connect may still require 6.9; capture a Pro Max simulator or device set and keep these as fallback |
| Content | Invented data only. Recapture after this release's UI changes, from a production build, not the local database used for the current set |

Screens to capture (in this order, matching `docs/policy-compliance/app-store-screenshots/`):
Home, Transactions, Plan (check the "On track" pace wording noted in the listing
doc or omit it), Goals, Insights, Send money, More. Do not show real phone
numbers, payee photos or a screen displaying the dark paywall.

## 5. Build and submit

All commands run from `oneledger-mobile/`. Prerequisites: paid Apple Developer
Program membership; `npx eas-cli login`; the app record exists in App Store
Connect (Apple ID `6846672560`).

1. Register `me.oneledger.app` with the Push Notifications capability; no other.
2. `npx eas-cli credentials -p ios` - let EAS create the distribution certificate, provisioning profile and APNs key (`docs/mobile-apple-developer-setup.md` sections 4 and 5).
3. `./scripts/set-eas-env.sh` once, then `npx eas-cli env:list --environment production` (section 1.6).
4. Raise `ios.buildNumber` in `app.json` (it is `"1"` now) if any build was already uploaded.
5. `npx tsc --noEmit && npx jest` (green at this change; results at the end).
6. `npx eas-cli build -p ios --profile production` (or the manual **Mobile cloud build** workflow with `ios` and `production`).
7. `npx eas-cli submit -p ios --profile production` (uses `ascAppId` from `eas.json`; sign in with the Apple ID when prompted).
8. In App Store Connect: wait for processing, attach the build to version 1.0.0, answer export compliance only if prompted, enter App Privacy (section 2.2) and the age rating (3.2), add review notes and demo account (section 6), set price (free) and **manual release** (the web launch hold applies until 1 January 2027 per `app-store-listing.md`), then Submit for Review.
9. TestFlight first: install the same build on a physical iPhone and run the QA list below before pressing Submit.

### 5.1 Pre-submission QA (on the TestFlight build)

- [ ] Cold start to sign-in with the demo account; no crash; Face ID prompt text is correct if app lock is on.
- [ ] Sign up with a new email: code arrives, Privacy Policy link opens.
- [ ] Settings > Delete account shows the schedule screen (not "isn't available yet"); schedule then cancel works; export opens the share sheet.
- [ ] Sign out works and returns to sign-in (verify from Home and from More).
- [ ] Camera permission: allow, deny, revoke in Settings; Scan to pay handles each without a blank screen.
- [ ] Contacts picker opens from Pay; no prompt appears on iOS and nothing is uploaded.
- [ ] Profile picture picker opens; photo uploads.
- [ ] Notifications: off by default; turning on prompts once; test push arrives; turning off stops it.
- [ ] USSD pay: confirm what the dialler does with `*500%23`-style codes on iPhone.
- [ ] No plan, price or "Payments coming soon" screen is reachable (3.1.1).
- [ ] Airplane mode: stored session opens, offline entry saved and synced later.
- [ ] `plutil -p` of the shipped Info.plist: no `NSLocalNetworkUsageDescription`, no `NSBonjourServices`; entitlements show `aps-environment = production`.
- [ ] Xcode privacy report shows no unexplained required-reason API.
- [ ] Screenshots, name, subtitle and keyword counts re-checked against section 4.

## 6. App Review information (drafts)

**Sign-in required:** Yes.

**Demo account** (owner creates it; `app-store-listing.md` "Demo account setup"):
username `contact+appreview@cybersafehills.com` (or `contact@cybersafehills.com`
if the mail host rejects `+`), password chosen by the owner and used nowhere
else. Verify the email on the iPhone app first, leave two-step verification
off, then seed: an MTN MoMo wallet in RWF, a cash wallet, about ten invented
transactions, one budget and one goal. Enter the credentials in App Review
Information yourself. Add a review contact name, email and phone (App Store
Connect will not save the notes without a phone number).

**Notes for the reviewer** (paste):

> OneLedger is a personal budgeting and record-keeping app. It is non-custodial:
> it does not hold funds, send money, process payments, lend or invest, and it
> holds no financial-services licence because it provides no regulated
> financial service. Any "pay" button only prepares a USSD dial code for the
> user's own mobile operator, which the user completes on the phone's own
> screen. The app never sees a mobile-money PIN.
>
> Sign in with the demo account in the sign-in fields. It is email-verified,
> has sample data, and two-step verification is off, so no code is needed. A
> new account can also be created with any email address (a code is emailed).
>
> You do not need an MTN MoMo number to test anything. Automatic recording from
> MTN MoMo messages (Home > Automatic Tracking) uses an optional Apple Shortcut
> that needs a real Rwandan MTN message; it can be skipped and nothing else
> depends on it. To see the ledger, use Transactions > Add to add an entry by
> hand, or Settings > Import a statement to load a CSV. The demo account
> already contains example MoMo-style transactions.
>
> Account deletion: Settings > Delete account. It lets you export your data,
> then schedule deletion; the account and its files are erased after a 30-day
> window that you can cancel at any time. Privacy Policy and Privacy choices
> are in Settings and on the sign-up screen.
>
> Permissions: the camera is used only to read a payment QR code or merchant
> poster (nothing is saved or uploaded; the decoded text is sent for checking);
> Face ID unlocks the app; Contacts is a one-person picker; Photos is for a
> profile picture. Notifications are optional and off by default.
>
> Payment codes (USSD) only work on a Rwandan mobile network, so a failed dial
> outside Rwanda is expected. No in-app purchases or subscriptions exist in
> this version and no prices are shown.

## 7. Defects found outside the files I may change

Reported, not edited (other work streams own them):

1. **Sign-out**: `SignOutRow` exists on Settings (`settings.tsx:54`); the product owner reports it is missing from the More profile icon. Not changed here (those files belong to another work stream). Apple expects sign-out to be easy to find, so confirm it in QA.
2. **Account deletion screen can say "isn't available yet"** if `ACCOUNT_DELETION_ENABLED` is false in production. This is a server setting, not a code defect, but it is a 5.1.1(v) rejection (`delete-account.tsx:132`). Also note the screen falls back to opening the website when the endpoint is missing (`delete-account.tsx:107-108`).
3. **No Terms of Use** page (`/legal/terms` 404; draft in `docs/policy-compliance/drafts/terms-of-service.md`). Required only when subscriptions ship.
4. **No Report control** on the public payment-request page (`web/app/r/[token]/page.tsx`), see 1.2 above.
5. **Stale doc**: `docs/mobile-release.md` still says "light-only", "Play and App Store screenshots: none", and lists the App Store nutrition label as three types; `docs/policy-compliance/app-store-connect-review.md` (13 types) supersedes it.
6. **`/legal/support`** is a 404 until `SUPPORT_PUBLIC_EMAIL` is set (`docs/in-app-support-runbook.md`); the Support URL in section 4 avoids it.

## 8. Verification run for this change

- `npx tsc --noEmit` in `oneledger-mobile/`: clean.
- `npx jest` (full): 243 suites, 2,184 tests passed (includes the 13 new guards in `src/__tests__/config/app-store-config.test.ts`).
- `npx expo prebuild --platform ios --no-install` on a scratch copy: before the change no app privacy manifest; after it, `ios/OneLedger/PrivacyInfo.xcprivacy` with the three required-reason declarations and `NSPrivacyTracking = false`.
- Not run: any EAS or Xcode build, device test, App Store Connect access.

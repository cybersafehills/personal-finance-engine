# OneLedger iOS system actions • Assignment 02

The iOS system action preview is available in development builds with `ONELEDGER_IOS_ACTIONS=1`. A signed build and device validation are required before enabling it for distribution.

## Findings and architecture

Expo SDK 58.1.2, Expo Router, continuous native generation, app ID me.oneledger.app. Preserve the generated iOS directory policy in oneledger-mobile/AGENTS.md. The existing Android XML shortcuts, existing capture automation, payment screens and backend contracts stay in place. The prior opt-in Swift generator defined 11 intents and excluded Send Money from automatic shortcuts. The original native link hook returned a protected destination and queued it again. The new hook leaves protected dispatch to RootNavigator. Baseline builds still receive the shared JS routing changes on both mobile platforms.

The config plugin writes shared intent code at prebuild. The Podfile runs `actions-target.rb` before CocoaPods integrates the project. It creates and embeds the extension, shares the host's intent file and excludes `UIApplication` from the extension with `OL_EXTENSION`. The four Control Center and Lock Screen buttons use a shared `OpenIntent` with a fixed destination per control. Foreground intents require local device authentication. An unexpected extension-side invocation fails closed. The app opens fixed `oneledger://actions/<key>` URLs. A link establishes no identity or authority, and its payload can be observed by any app that registers the scheme. [Apple WidgetKit documentation](https://developer.apple.com/documentation/widgetkit/creating-controls-to-perform-actions-across-the-system)

The JS queue retains one validated target in process. The latest distinct action wins. Dispatch checks foreground, startup, session expiry, MFA, setup, app lock, obscuring and active Space. Legacy pairing can proceed without a Space. Sign-out and changes away from an established user or Space clear pending work. A signed-out launch may resume after login. Entries older than 120 seconds are rejected on consumption. Repeated identical actions within 1.2 seconds are suppressed. This debounce does not provide payment idempotency. All creation, provider selection, camera consent, feature flags, entitlements, RLS and confirmation remain responsibilities of the existing screens and services. No new write endpoints. Entitlement enforcement and offline recovery need runtime tests.

## Action inventory

Every row is exposed as an authenticated App Intent and as a primary widget choice. C means a fixed Control Center and Lock Screen control plus an app icon action. S means an automatic App Shortcut eligible for Siri, Spotlight discovery and assignment. Paths are checked by the Node suite. Runtime behavior awaits Apple testing.

| Priority | Key | Destination | Additional entry points |
| --- | --- | --- | --- |
| P0 | send-money | /pay-new, existing general recipient form | C S |
| P0 | scan | /scan, camera permission and review | C S |
| P0 | services | /ussd, provider directory | C S |
| P0 | record-expense | /add-transaction, outgoing default | C S |
| P1 | request-money | /request-new | S |
| P1 | record-income | /add-transaction?entry=income | S |
| P1 | wallets | /wallets | |
| P1 | utilities | /ussd?category=utilities | S |
| P1 | bills | /bills, uploaded bill review only | |
| P2 | transactions | /(tabs)/transactions | S |
| P2 | insights | /insights | |
| P2 | budgets | /budgets | |
| P2 | goals | /goals | |
| Existing | pay | /pay-sheet | S |
| Existing | airtime | /ussd?category=airtime_data | S |

Wallets remains an intent and widget choice. Airtime replaced it in the ten automatic shortcuts on 2026-12-22, together with new icons and a two-button small widget (see `quick-action-guides-plan.md` for the device checks; the simulator results below predate that change). No universal bill payment execution was established. Provider availability depends on the existing directory. The app's pay-new.tsx records dialer_opened or dialer_unsupported. The payment orchestration migration distinguishes manual confirmation from verified payment. Neither is suitable evidence of live settlement. ActivityKit, Dynamic Island and APNs progress are deferred until a specific provider supplies an authoritative lifecycle. No fabricated progress, push setup or database changes.

## Integration and verification matrix

| Scope | Minimum iOS | Status and dependency |
| --- | --- | --- |
| App Intents, App Shortcuts, Siri and Spotlight suggestions | 16 API floor, subject to host minimum | The simulator build extracted host metadata for all ten App Shortcuts. Siri and Spotlight discovery remain open. |
| App icon actions | Host minimum | All four items appeared on the iOS 27.2 simulator. Send Money foregrounded the running signed-out app. Cold icon invocation remains open. |
| Action Button and Back Tap | Host plus compatible hardware and Shortcuts | User assignment only. Device verification blocked. |
| Small, medium, large, circular, inline and rectangular widgets | 17 | The small Home Screen widget rendered on the iOS 27.2 simulator and opened the signed-out app. Other families, gallery, VoiceOver, resizing, tint, Today View and StandBy require testing. |
| Control Center and Lock Screen buttons | 18 | Four stateless controls generated. Gallery and app-process handoff require device tests. Per-control provider preferences remain open. |
| Settings guide | Host minimum with flag | Version-conditional text. Verify layout and accessibility. English strings need localization review. |
| Left to spend widget | 17 | Built 2026-12-22, see below. The only widget that holds an amount. Rendered on the iOS 27.2 simulator; hiding while locked needs a real iPhone. |
| Other financial snapshots and interactive financial data | Undetermined | Deferred. No balances, contacts, transactions or widget network requests. |
| Live Activities and Dynamic Island | Not applicable to current handoff | Deferred pending provider evidence. |
| Monitoring | Host | No new telemetry. Review anonymized build and crash reports during pilot. Validate privacy before adding any event collection. |

Static action widgets need no App Group or Keychain sharing. The timeline uses never because only the chosen action changes. Future wallet, spending, goals, bills, recent activity and cash-flow summaries need approved App Group provisioning, explicit opt-in, verified aggregates, timestamp and expiry, account-bound protected snapshots, purge and reload on logout or switch, and device privacy validation.

## Left to spend widget

Shows what remains of the budget Home shows: small, medium, and two Lock Screen sizes. It is off until the person turns it on in Settings, Left to spend, for one Space on one iPhone.

- **Its own extension.** `OneLedgerBudget` (bundle ID `<app>.budget`, source in `plugins/ios-budget-widget.cjs`) carries `com.apple.developer.default-data-protection` = `NSFileProtectionComplete`. iOS then shows the placeholder, which has no amount, while the phone is locked. The setting covers a whole extension, so the action widgets stay in theirs and cannot read the figures.
- **One file.** `modules/oneledger-widget` writes `left-to-spend.json` to the App Group `group.<app>`: complete file protection, no backup. It holds the formatted amount, total, up to three categories, the end date, the time of the figures and an opaque person and Space ID. The widget never goes online.
- **Cleared** when turned off, on sign-out or an ended session, and on a Space change. An answer that arrives after that is dropped. With amounts hidden in OneLedger the file holds no amount, even when the budget cannot be loaded.
- **Freshness.** It updates while the app is open. A figure from an earlier day shows its date, and nothing is shown after the budget's last day.
- **Before the next build.** EAS registers `<app>.budget` and the App Group, and adds App Groups and Data Protection to the profiles, only when someone signs in with the Apple Account in a terminal. With an API key it skips App Groups. Steps: `ios-build4-release-checklist.md`, section 3.
- **Check on a real iPhone.** The amount is hidden while locked, on the Lock Screen, in Today View and in StandBy, and comes back after unlocking. A tap opens Budgets, or the Left to spend page when it is off. Also check tinted and clear Home Screens and larger text.

## Build, validation and rollback

1. From `oneledger-mobile`, install the locked dependencies with `npm ci`.
2. Run `node --test plugins/tests/system-actions.check.mjs plugins/tests/native-actions.check.cjs`, `npm run typecheck`, `npm run lint` and `npm test -- --runInBand`. Check Android links, pairing, capture, authentication, onboarding, paywall, lock overlay, notification links, settings and account switches.
3. For a disposable development checkout set ONELEDGER_IOS_ACTIONS=1 for config resolution and native build. Use npx expo prebuild --platform ios and pod install in ios on macOS. The extension is added at pod installation. Inspect the generated workspace in Xcode 26 or newer. Confirm one embedded OneLedgerActions.appex and one OneLedgerBudget.appex, matching versions, correct dependency order, extension-safe compilation, host-only App Shortcuts and successful metadata extraction. Repeat pod install to check idempotence. Build Debug simulator and Release archive. Expo Go cannot load this extension.
4. Before device distribution verify the team, extension identifier me.oneledger.app.actions, separate development and distribution provisioning, archive signatures and EAS extension metadata. Use the same flag in local and remote development build environments. Registration and signing changes require owner authorization. Keep production off. Never deliver a flag-enabled JS update to an incompatible binary.
5. To disable native surfaces, unset the flag and regenerate in a fresh checkout. Rebuild and verify the extension is absent.

## Setup and device checks

Hold the app icon for quick actions. In Shortcuts find OneLedger and select an action. Use its suggested phrase with Siri or assign the shortcut in Settings under Action Button or Accessibility > Touch > Back Tap where supported. Add OneLedger from the Home Screen widget gallery or Lock Screen customization. Edit the widget to select its first two actions. Medium shows four destinations and large shows eight. On iOS 18 or later hold Control Center, add a control and select OneLedger. Test replacing a Lock Screen control separately.

Exercise every P0 action on cold, warm, background, locked, logged-out, expired, offline and MFA sessions. Confirm exact routing after authentication and no duplicate navigation. Deny camera access and verify recovery. Switch Space or sign out during pending work. Confirm no stale action. Cancel before submitting or dialing. Use sandbox data only. Test large text, VoiceOver, Reduce Motion, dark and tinted modes, StandBy, unavailable providers and older OS fallback. Record screenshots and device/OS/build details without personal data.

## Acceptance evidence

| Criteria | Classification | Evidence or missing test |
| --- | --- | --- |
| AC01, 03, 06, 07 | Blocked | Control gallery, Lock Screen, Shortcuts, Siri and hardware discovery need iOS. |
| AC02, 04, 14, 15, 21 | Verified and passing for isolated logic only | Node route, gate, reset, replay and expiry tests. End-to-end navigation and lifecycle untested. |
| AC05, 18 | Source review only | Fixed navigation inputs, no native financial submission or completion. Provider tests outstanding. |
| AC08, 09, 10, 19 | Blocked | Generated action views and enum choices require rendering, configuration and accessibility checks. |
| AC11, 12, 16, 17 | Written for the action-only build | Only the Left to spend snapshot has been added since; provider status is deferred. |
| AC13 | Verified and passing for generator checks only | No financial fields in generated views. Device privacy testing outstanding. |
| AC20, 22, 23 | Partial | Baseline and opt-in prebuild, JS regression suite, and full Release simulator build passed. Signed archive and broader runtime regressions remain open. |
| AC24 | Partial | Setup and rollback documented. Pilot monitoring remains open. |
| AC25 | Partial | The iOS 27.2 simulator build and signed-out checks are recorded below. Physical-device and distribution evidence remain open. |

Local validation passed for 10 Node checks, mobile TypeScript and lint, and 2,116 Jest tests across 233 suites. Clean Expo prebuilds verified flag-on generation and flag-off omission. The generated host intent source type-checked for the iOS 16.4 deployment target. The extension installer's second run left the generated project identical.

On 2026-12-12, CocoaPods 1.16.2 and Xcode 27.2 built the full flagged arm64 Release app for an iPhone 17 simulator running iOS 27.2. The app contained one `OneLedgerActions.appex` with matching version and build numbers. Xcode passed embedded binary validation, extracted metadata from both targets, and generated all ten host App Shortcut phrases. The extension contained the control intent metadata.

On a fresh signed-out simulator, the Send Money link opened the welcome screen. After skipping the welcome, the Scan link opened while the app was running and the sign-in screen stayed visible. All four app icon actions appeared in SpringBoard. The small Home Screen widget rendered with Send Money as its primary action. Tapping Send Money in the icon menu or on the widget returned to sign-in. The build used a loopback-only test endpoint and no account credentials. Post-sign-in routing, local device authentication, and physical-device handoff still need runtime verification.

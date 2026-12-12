# PR #412 review: iOS system actions

Reviewed 13 December 2026 against main `1be0ca7a` (PR head `a5f9e152`, plus review tests `7a1753e4`).
Merging main into the PR head is conflict-free; on that merge, type-check and the full suite pass (239 suites, 2,154 tests), and the 10 plugin checks pass.

## Verdict

**Not ready to merge.** The code review found no authentication or financial-authorization defect, but the acceptance criteria that matter most (cold-start, Control Center, Lock Screen, widget gallery, Siri) have never run on a device. Merge only after the section 4 rows pass on the iPhone 13.

## 1. What each surface can do

| Surface | Mechanism | Authentication | Can it move money? |
|---|---|---|---|
| App Intents (15) and App Shortcuts (10) | `perform()` opens `oneledger://actions/<key>` | `requiresLocalDeviceAuthentication` on every intent; foreground only | No. Navigation only |
| Control Center / Lock Screen controls (4, iOS 18) | `OpenOneLedgerControlIntent`, fixed destination per control | Same policy | No |
| Widgets (small to large, accessory) | `Link` and `widgetURL` to the same URLs | None in the widget itself; the app's own lock and session gate apply on arrival | No. Static: no balances, amounts or names; timeline policy `.never` |
| App icon quick actions (4) | `performActionFor` allow-list of 4 keys | App lock and session gate on arrival | No |

## 2. Why no action can bypass authentication or confirm a payment

1. The URL grammar accepts only a fixed table of 15 action keys (`NATIVE_ACTIONS`), a pairing link, and bare resource ids. Any query on an action URL is rejected. Amounts, recipients, tokens and Spaces cannot be supplied. Covered by `routes.test.ts` and the new `dispatch-gate.test.ts` (traversal, encoded dots, userinfo, port, fragment, `__proto__`, oversize, control characters).
2. `+native-intent.tsx` lets only `/`, `/sign-in` and `/mfa` through to the router. Every other target is held in memory and dispatched by `RootNavigator` only when `canDispatchAction` is true: foreground, startup done, session unexpired, no MFA pending, no setup pending, app not locked or obscured, and an active Space exists. Each guard has a test.
3. A held action expires after 120 seconds, is dropped on sign-out or when the user or Space changes, is never persisted, and a repeat within 1.2 seconds is ignored.
4. The destination screens (`/pay-new`, `/request-new`, `/scan`, `/add-transaction`, `/ussd`) still need the user to review and confirm. Opening the dialer is recorded as a handoff, not as a payment.
5. The shared intent file is also compiled into the widget extension. There `openLedgerAction` throws (`OL_EXTENSION`), so an unexpected extension-side invocation fails closed.

## 3. Findings

| # | Severity | Finding | Action |
|---|---|---|---|
| F1 | Medium | Dispatch gate, expiry, repeat suppression and link parsing had no unit tests. | Fixed: 36 tests in `dispatch-gate.test.ts` (pushed to the PR) |
| F2 | Medium (process) | The PR changes `app.config.ts` to add EAS `appExtensions` metadata. That is shared build configuration. | Coordinate with Codex before the candidate build. Do not merge without Codex sign-off |
| F3 | Low | `app.config.ts` builds the extension id as `${config.ios?.bundleIdentifier}.actions`. If the bundle id were ever unset this becomes `undefined.actions`. It is set in `app.json` today. | Note only; add a guard when Codex next edits this file |
| F4 | Low | If the Space list fails to load, a held action never dispatches and just expires after 120 seconds with no message. Fails closed. | Accept; revisit after device testing |
| F5 | Info | Widgets and icon actions have no OS-level authentication prompt; they rely on the app lock. Acceptable because they carry no data and only navigate, but it differs from intents and controls. | Documented here; verify the app lock appears (S2) |
| F6 | Info | `OpenOneLedgerControlIntent` has no explicit `openAppWhenRun`. This is the pattern Apple documents for `OpenIntent`, but the control button handoff is unproven. | Device test S1 (Control Center, cold) |

No defect was found in the routing or gate logic, so no source code was changed.

## 4. Remaining before merge

Device (iPhone 13, build containing #412 and #417, `ONELEDGER_IOS_ACTIONS=1`): checklist rows S1 to S10, in particular cold launch from each surface, locked phone, Control Center and Lock Screen controls, widget gallery and sizes, Siri phrase, VoiceOver and large text. Older iOS: confirm behaviour on the lowest supported version (controls absent below 18, widgets below 17, Settings guide text version-gated).

## 5. Candidate build (needs Codex)

- Source: `feat/ios-system-actions-pr` at `7a1753e4` or later, merged with current main (conflict-free), so it includes #417.
- Environment: `ONELEDGER_IOS_ACTIONS=1` in the same local and remote build environment.
- Codex owns: signing, provisioning for `me.oneledger.app.actions`, EAS extension metadata, and installation on the iPhone 13.
- Codex is also responsible for the secure staging API and authenticated device testing. This review made no change to Apple, EAS or production configuration.

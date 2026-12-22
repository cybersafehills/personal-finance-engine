# Mobile signup and onboarding QA

Completed 12 December 2026 on branch `codex/mobile-onboarding-development`,
using the separate **OneLedger Signup QA** iOS 27.2 simulator and the existing
SDK 58 development client. The original checkout and its unrelated changes were preserved.

## Native simulator results

- Welcome pages → sign-in → Create an account opens the enabled growth questions.
- Required intent blocks Continue until selected; household-specific options appear.
- Household challenge/goal selections, optional habit skip, and MTN MoMo category work.
- Restarting during questions resumes the saved step and selected wallet category.
- Preview and summary recommend VIP for household use; VIP yearly remains selected.
- Registration rejects empty fields and creates a dedicated QA account on the live backend.
- Confirmation email arrived in the dedicated test inbox. Invalid code is rejected.
- Restarting pending signup resumes email verification from Create an account.
- Resend succeeds, delivers a new email, and enforces the actual send-time cooldown.
- The received code (eight digits then, six since 2026-12-22) verifies the account and opens profile setup.
- Profile, RWF currency, and Kigali timezone save. Household intent carries forward
  without repeating the question after verification.
- Optional Automatic Tracking asks for the first supported wallet; creating an
  empty MTN MoMo wallet succeeds and setup completes. No financial transactions created.
- Plan review restores VIP yearly. Continue with VIP opens a selection preview
  with Payments coming soon disabled. Current plan remains Existing access (free).
- Continue to my finances opens the chosen optional Shortcuts setup. Back opens Home.
- Relaunch restores the signed-in account directly to Home, with its wallet,
  without replaying signup, profile setup, or the plan review.

## Fixes

- Sign-in account creation now respects the growth onboarding flag.
- Registration and verification sign-in links explicitly dismiss to sign-in,
  independent of the questionnaire's navigation history.
- Verification restores the resend deadline from the saved send timestamp even
  when navigation supplies the email; it ignores another email's saved timestamp.
- Setup errors are beside the pinned Continue action, so a long country list
  cannot hide validation or save feedback.
- Corrected eight-digit-code wording and documented the tested native-client URL.

## Validation and limits

`npm run typecheck`, `npm run lint`, and seven focused screen suites pass
(**61 tests**). `git diff --check` passes.

A stale plan refresh warning after the interrupted development-server session
cleared on Refresh current plan; existing access was retained. The first wallet
has no statement balance, so Home appropriately reports it as unavailable.

The QA account and empty wallet remain in the separate QA simulator. No actual
Shortcuts automation was installed; simulator routing to its setup screen was checked.
The skip-tracking branch and failure/retry cases are covered by the focused tests.
Email-link authentication was not consumed in a browser; native code verification
was exercised, and its sign-in escape has a regression test.

Billing is disabled in the native adapter. The development commands keep trial
screens off. No payment or trial was started. No entitlement was granted.
No App Store submission was made.

## Expo Go compatibility

The initial native journey above used the installed SDK 58 development client
before the dependency alignment. CI subsequently identified six outdated SDK 58
packages. Expo's installer aligned Expo, Router, Camera, Dev Client, File System,
and SQLite with the supported SDK 58 versions in the lockfile. Rebuild a
development client before validating those native package changes.

`npm run start:onboarding:go` serves the onboarding-enabled, billing-disabled
preview on port 8094. Physical iPhones must share the Mac's Wi-Fi network and
sign into Expo Go with the same Expo account as the local CLI.

Updated Expo Go 58.0.9 testing completed the personal-finance path with optional
questions skipped, real signup/email-code verification, visible first-name
validation, RWF/Kigali preferences, tracking skip, no-payment plan review, and Home.
No wallet or transaction was created in this second QA account.

A cold restart exposed Home queries waiting for a focus callback despite the
route already being focused. The shared query hook now follows `useIsFocused`
for its initial read and later focus lifecycle. New regression tests cover
initially focused startup, delayed focus, ignored results after blur, and refocus.
Expo Go was relaunched and Home data resolved without navigating away and back.

Final release validation under Node 22: typecheck and lint passed; all 237 mobile
suites / 2,141 tests passed; Expo Doctor passed all 20 checks. The two new focus
regressions failed before the query change and passed afterward.

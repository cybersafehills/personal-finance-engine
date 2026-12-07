# Mobile first run: build plan

Status: plan only. No app or server code has changed.
Mockups: https://claude.ai/artifact/FXgyHUREqA9Ei4z1sXnyxf#page-first-run (boards F01 to F26, with F14A and F14B: 27 boards).
Checked against the code on 2026-11-29. Production settings were **not** checked.

## Step 0: save the earlier redesign

The Home, Transactions, dial pad and success pop-up work is uncommitted in the
`oneledger-design-concepts-29a600` worktree; PR #324 holds only its first two commits.
The latest round has not been checked on a phone. On 2026-11-29 #324 showed as mergeable with its checks passing; those checks
do not cover the uncommitted work. This plan builds on its colours,
type and buttons, so: check it, commit it to #324 (leave out `.agents/`, `.claude/`,
`skills-lock.json`), merge, then branch each stage from the updated `main`.

## What the app can already use, and what is missing

| Screen | Today | Needed |
| --- | --- | --- |
| Sign in (F07), two-step (F09) | In the app. Sign-in goes through `/api/mobile/auth/sign-in` (lockout, attempt log, security emails) | New look. Keep that route. For F21 and F22, `parseSignInResponse` (and its test) must also keep the error code |
| Reset password (F08) | Web only | First version: "Forgot password?" opens the web reset page. Calling `resetPasswordForEmail` from the app would **not** work with today's web callback (see stage 2) |
| Create account, email code (F05, F06) | Web only | App calls Supabase `signUp`, `verifyOtp({type:"email"})`, `resend`. Mirror `web/lib/registration.ts` (8 to 256 characters, a letter and a number). The email must carry a code (see stage 4) |
| Profile, preferences, use (F10 to F12) | Web only | Database functions are granted to signed-in users: `save_onboarding_profile`, `save_onboarding_preferences`, `complete_profile_onboarding`, `set_onboarding_intent` |
| First account (F13) | The app can already create wallets | Reuse `features/wallets/actions.ts`, which calls `create_supported_wallet` (source and account in one step; RWF, USD or EUR; owner of a personal or organisation Space; needs the second factor if enrolled). The web setup step inserts into `accounts` only; whether that completes its "financial source" milestone was not confirmed |
| Connect (F14A, F14B) | In the app (`connect.tsx`, `shortcuts.tsx`) | Restyle, add to the setup order, handle "not on your plan" |
| Alerts, app lock (F15, F16) | In the app | Setup screens around the existing switches |
| All set, first Home (F17, F18) | Partly | Show real states, never assumed ones |
| Delete account (F19, F20) | Web only, behind a server switch | First version: a link to the web page (see stage 3) |
| Export data (button on F19) | Web only | On the same web page in the first version |
| Launch (F01) | Native splash | Needs a logo decision and a new build |

## Stages (one pull request each)

For every stage: mock the missing states, get approval, build with tests, check on
a phone in light, dark and large text, then merge. Size is relative: S, M, L.

### 1. Shared setup pieces (S)
Screen frame with a pinned bottom button, step bar, choice tile, 6-digit code input
(system keyboard, paste and one-time-code autofill), password field with strength,
icon card. No behaviour change.
Done when: components are tested, including large text and screen-reader labels.

### 2. Welcome and sign-in (M) — works in Expo Go
F02 to F04, F07, F09. A signed-out route group: welcome (shown once per phone) and
sign-in. Until stage 4, "Create account" keeps opening the web.
**Forgot password opens the web reset page.** `web/app/auth/callback` completes a reset
only when the link carries a `code` it can exchange in the same browser that asked for
it. The app's Supabase client does not set that flow, so an app-started reset would end
on the "missing link" error. Building F08 inside the app later means a code-based reset
(a recovery email containing a 6-digit code, then `verifyOtp` with type `recovery` and
`updateUser`), which changes the email template. Not designed or tested yet.
Also in this stage: restyle the existing unlock screen.
Approved screens (2026-11-29): wrong details (F21), too many attempts (F22), can't
connect (F23), wrong two-step code (F24), unlock (F25), unlock failed (F26). F08 is
for later and is not part of this stage.
- F21 and F22 need the app to keep the server's `error` code. Today
  `parseSignInResponse` keeps only the message, so Supabase's wording is shown as is.
  F21: `invalid_credentials` becomes "Email or password is incorrect", without saying
  which. That code also covers other Supabase sign-in errors (an unconfirmed email, for
  one), so check the message too and leave others their own text. Sturdier: have the
  sign-in route also pass on Supabase's own error code (small web change, needs a deploy).
- F22 covers `locked_out` and `rate_limited`. The server sends no retry time or
  attempt count, so there is no countdown. Use "a few minutes" or "a minute" to match.
  Whether a password reset lifts a lockout was not checked, so don't promise it.
- F25 and F26 rely on the phone's own fingerprint, face or passcode prompt. The
  app-switcher cover is F25 without buttons. They are drawn white; today's screen is
  navy, so settle this with the logo decision.
- F23 also appears when the server fails without sending a message, so its wording and
  icon don't claim the phone is offline.
- No separate board: empty fields, "Couldn't find your authenticator" and sign-in not
  switched on use F21's inline message style.
- Not checked: whether Face ID prompts inside Expo Go on iPhone. If only the passcode
  appears, F25 and F26 need an app build to check fully.

### 3. Account deletion (S first, M later)
Comes **before** in-app sign-up. The small first version is also needed for the Google
Play release itself, because people can already sign up on the web.
- Apple: deletion must be startable in the app; a link straight to the web page that
  completes it is allowed, as are confirmation and identity checks.
  <https://developer.apple.com/support/offering-account-deletion-in-your-app>
- Google Play (applies to the Android release, which comes first): apps that offer
  sign-up, even outside the app, need deletion reachable in the app, which may be a web
  link, and the web link declared in the Data safety form. Search results were mostly
  from 2023: re-read the current policy.
  <https://support.google.com/googleplay/android-developer/answer/13327111>
- **Small first version:** a "Delete account" row in Settings that opens
  `/settings/privacy/data` on the web (export is on that page). The person may have to
  sign in on the web. That page shows deletion only when `ACCOUNT_DELETION_ENABLED` is on.
- **Later, to match F19 and F20:** mobile routes built with `mobilePost` and `mobileGet`
  from `web/lib/mobile-request.ts`, using `mobileSessionFresh` to require a recent
  sign-in. Do not call `request_account_deletion` straight from the app: that skips the
  web's switch.
- Erasing data is a second switch, `ACCOUNT_DELETION_EXECUTE_ENABLED`, plus a scheduled
  job. The "removed in 30 days" promise needs both on and the job scheduled.
- Show the server's "sole owner of a shared Space" refusal.
Test only with a throwaway account.

### 4. Create account and email code (M)
F05, F06. Release behind a build setting until stage 3 is live.
Before building, confirm in Supabase (production):
- the "Confirm signup" email contains the 6-digit `{{ .Token }}`. The copy in the repo,
  `supabase/templates/confirmation.html`, has only a link. The web page already asks for
  a code, so production may differ: check, and bring the repo in line;
- the app passes the same `emailRedirectTo` the web uses (`/auth/confirm`), so a tapped
  link still confirms the address in the phone's browser. It does not sign the app in;
  the person comes back and signs in. F06 therefore asks for the code only;
- sign-up rate limits, and whether captcha is required (it would block a plain app sign-up).
States: email already used (without revealing it if Supabase hides it), weak password,
wrong or expired code, address already confirmed by the link (offer sign-in), resend
countdown, app closed mid-verification. Signing in with an unconfirmed email should
lead to F06, not show an error.

### 5. Profile, preferences, use (M)
F10 to F12. Show setup only when `profiles.onboarding_step` is `profile` or
`preferences`. If it cannot be read, **let the person into the app**; never trap an
existing user. Before release, confirm that no existing account still sits at
`profile` or `preferences`.
Offer RWF, USD and EUR only for now: the app formats only those, and wallet creation
accepts only those. The web list has ten; an account already set to another currency
must be left as it is. Which countries to offer is a product decision.
Saving preferences moves the person to `setup`. The web wizard then continues without
calling `complete_profile_onboarding` (only the older checklist calls it); have the app
call it on "All set", after checking what marking setup complete changes.
**Resuming:** `onboarding_step` only resumes F10 and F11. From `setup` onwards, let the
person into the app and show a "Finish setup" card on Home. Work out what is left from
the saved setup milestones or a note kept on the phone (choose while building; the card
is not mocked yet). Choosing Household or Business only records the choice;
it creates no Space.
The web records onboarding analytics in its server actions; calling the database
directly loses those events. Add mobile routes instead if the funnel numbers matter.

### 6. Connect and finish (L)
F13 to F18 (seven setup steps in all: F10 to F16). F13 could also offer "Cash". Add the account, then the platform's
connect flow, alerts, app lock, summary.
- "All set" reads real states; recording stays "Waiting for first message" until one arrives.
- If plan limits are on, free plans lack automatic capture: skip Connect, offer manual
  entry, and soften welcome screen F03. How the app learns this is **not settled**: the
  web setup step's "not available on your plan" message follows the device-pairing
  setting, not the plan. Expect to add an answer to the mobile config route.
- The app already offers its short guide to accounts under seven days old. Make F18's
  "Take the short tour" open that guide and suppress the automatic offer, or drop the tile.
- Every step after the account can be skipped and found again later.
- First Home: no invented wallet or balance.
Android capture cannot be tested in Expo Go: it needs a build and a real phone.
The iPhone Shortcut needs a real iPhone and a real MoMo message.

### 7. Launch screen and logo (S)
F01. Needs the logo choice and artwork without the wide margins. Native splash changes
show only in a new build. Expo's free Android builds reset on 1 December 2026.

## Order and dependencies

0 → 1 → 2 → 3 → 4 → 5 → 6. Stage 7 can ride with any build once the logo is decided.
Any new server route (stage 3's later version, stage 5's analytics, stage 6's plan
answer) needs the web app deployed before the phone app can use it.

## Safety while testing

The development app talks to the live service. Use a separate test email you own.
Never test deletion on a real account. Do not make test payments.

## Decisions and checks

1. Production: are plan limits on? Are both deletion switches on and the job scheduled?
2. Logo: keep navy and blue beside green screens, or make a green version?
3. Welcome and launch wording is draft copy.
4. Keep alerts and app lock as setup steps, or offer them later from Home?
5. Which countries should setup offer?

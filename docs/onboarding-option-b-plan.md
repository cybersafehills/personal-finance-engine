# Onboarding Option B: build plan

Status: stages 1 to 6 are built, and the journey is on in every build. A build returns to the earlier
screens with EXPO_PUBLIC_JOURNEY_ONBOARDING=false (it also needs EXPO_PUBLIC_GROWTH_ONBOARDING, on by
default). The flag notes further down describe the plan before it was switched on. Stage 6 adds
`supabase/migrations/20270305000000_profile_contact_phone.sql`, which reaches production when this is
merged to `main`. The privacy policy covers the mobile number; the Apple and Google data declarations
still need updating before a store release (see "Still needed for the mobile number").
Not yet confirmed on a real iPhone or Android phone.
Design: `docs/design-previews/onboarding-journeys` (Option B), [hosted preview](https://claude.ai/artifact/Y91dH3mYmaB9c6GuyyYYLs).
Read against the code at `58bcb3b8` (one commit behind `origin/main`; that commit does not touch the
mobile app, `web/shared` or migrations). Production settings and data were **not** checked.
Scope: the mobile app (iPhone and Android). The website's onboarding is not included.

## Where the preview and the app disagree

These are corrections to the design, found in the code. They apply whatever we decide below.

| Preview shows | The app today | What we build |
| --- | --- | --- |
| 6-digit email code | 6 digits since 2026-12-22 (`SIGNUP_CODE_LENGTH`; it was 8) | 6 boxes |
| "Continue on Free" | Leaving the current paywall reads "Continue to my finances". Free allowances were approved on 2026-12-10, but the paywall does not advertise a Free plan | Same wording as today |
| "Start 7-day free trial" | `billing.ts` always says trials are not available; `trialPaywall` must stay off | List prices and "Checkout isn't available yet" |
| No analytics choice | The questions carry an opt-in, off by default | Keep it, as a quiet toggle on step 3 |
| 6 challenges, 5 goals, fixed | Options depend on the first answer; up to 7 challenges and 6 goals | Layouts that hold 7 and scroll |
| Its own option wording | `get-started` shows the labels in `web/shared/growth-flow.ts`, with or without the journey | Same ids; journey wording kept in the mobile app, keyed by id. The shared labels stay |
| 4 countries, 4 currencies, 3 time zones | 10, 10 and 24 | Current choice shown, "Change" opens the full list |
| Open sign-up at step 8 | The web holds new sign-ups until launch (live, lifts itself on 2027-01-01). The mobile app signs up with Supabase directly, so the hold does not cover it | See "Before any public build" |
| No automatic recording offer | `setup.tsx` ends by offering it, adding an MTN MoMo account first if needed | See decision 1 |

## How the 15 steps map to the app

| Step | Screen | Built from | New work |
| --- | --- | --- | --- |
| 1 Welcome | `welcome.tsx` | replaces `WelcomePages` | drawing only; "I already have an account" still goes to sign-in |
| 2 Demo | `get-started.tsx` | new | labelled example, saves nothing |
| 3–7 Questions | `get-started.tsx` | `growth/flow.ts`, `draft.ts` | five new answer layouts; a layout and its landmark follow the question, so a remotely changed order still works |
| 8–9 Account, code | `sign-up.tsx`, `verify-email.tsx` | existing logic, unchanged | new frame |
| 10 Name, country, language | `setup.tsx` | `save_onboarding_profile` | new frame |
| 11 Mobile number | `setup.tsx` | nothing exists | database, app, privacy (stage 6) |
| 12 Currency, time zone | `setup.tsx` | `save_onboarding_preferences` | new frame |
| 13 App lock | `setup.tsx` | `LockProvider.setEnabled` | skip the step if the phone has no lock |
| 14 Camp summary | `setup.tsx` | `complete_profile_onboarding` | new summary |
| 15 Plans | inside `setup.tsx`, before completion | plan catalog, `markPaywallSeen` | new screen, same saving rules as `plan-billing` |

The existing "preview" and "summary" steps of `get-started` are replaced by steps 2 and 14. The shared step
list and `FLOW_VERSION` stay as they are: the journey maps its screens onto the existing ids.

### Where one screen hands over to the next

- **1 → 2.** Today Welcome closes, the sign-in screen appears, and it then pushes `/get-started`. The
  journey must not flash sign-in on the way.
- **9 → 10.** The app swaps from the signed-out screens to setup behind a spinner. Use the journey sky
  there instead.
- **14 → 15.** Today completing setup opens Home, which pushes `/plan-billing` 250 ms later. The journey
  shows step 15 first, then marks the paywall seen and completes setup, so Home never appears in
  between. It is shown under the same conditions as today: a saved plan choice and no paid plan.

### People without saved answers

Someone can reach setup with no draft: they signed up before this build, on another device, or the draft
failed to save. Keep a "What brings you here?" screen in setup for anyone without an intent, as
`setup.tsx` does today.

Two behaviours must be carried over or they break silently:

- **Step 15 only appears if a plan choice was saved.** `AfterSetupRoute` checks `profile.selection`,
  which today is set on the summary step being removed. The journey saves the recommended plan
  (`resolveSelection`) after step 7.
- **Closing the app midway resumes.** Draft answers cover steps 3–7; `onboarding_step` covers 10–14.
  Steps 11 and 13 have no saved state of their own, so they are offered again only until the step
  after them is saved, and both can be skipped.

People who already finished setup never see the journey.

## How it is drawn

No new libraries: `react-native-svg`, `react-native-reanimated` and the Geist fonts are installed,
and the five Fold poses are already in `assets/fold`.

- A `JourneyFrame` component: sky, landscape, Fold, progress line, one main button. The button is
  always the light-theme amber with black text. The theme's dark mode uses white on a darker amber,
  which is not the design.
- The preview draws one 15-screen-wide picture. On a phone, draw only the current step and its
  neighbours.
- Steps 8, 9 and 10 are separate routes. Each frame starts from the previous step's position so the
  walk looks continuous. This is the part most likely to need a second attempt.
- The journey keeps its own colours in light and dark mode; only the status bar changes.
- Motion off (the phone's reduce-motion setting): no walking or sliding, a plain cross-fade.
- Large text or short screens: the content scrolls, the landscape shrinks, Fold hides before
  anything is cut off.
- Screen readers: each rock, coin and flag is announced as a radio button or checkbox with its label.
- Progress counts all 15 steps; a step this person does not need is passed over.

## Stages (one pull request each)

Everything sits behind a new build flag, `EXPO_PUBLIC_JOURNEY_ONBOARDING`, off by default. With it
off, the app behaves as it does today.

Sign-in, password reset and error screens keep their current look. The journey replaces the welcome,
create-account and setup boards (F02–F06, F10–F18) of `mobile-first-run-build-plan.md`; its alerts step
is not part of the journey.

1. **The world.** `JourneyFrame`, sky, landscape, Fold, and a development-only screen that pages
   through all 15. Done when it is smooth on a real Android phone and an iPhone. If it is not,
   simplify the drawing here, before any screen depends on it.
2. **Steps 1–7.** Welcome, demo and questions on the existing draft. Done when answers survive a
   restart, are saved after sign-up, and the existing growth tests pass.
3. **Steps 8–9.** Restyle only. Sign-up, code, resend and error handling keep their behaviour,
   including the hold question below.
4. **Steps 10, 12, 13, 14.** Setup in the new frame, resume mapping, app lock, camp summary.
5. **Step 15.** Plans with list prices, "Not now" and no trial wording.
6. **Step 11.** A nullable `profiles.contact_phone` column and a save function; the app field
   (optional, labelled unverified); data export and account deletion checked to cover it; privacy
   policy and both stores' data declarations updated. Apply the migration before a build uses it.
7. **Turn on.** Confirm the personalization migrations are applied in production, ship an internal
   build, walk it with a new account on a real iPhone and a real Android phone, then set the flags for production builds.
   Rollback is a build with the flag off; the new column can stay.

Every stage: tests for the new logic, `typecheck`, `lint`, and a check on a phone at normal and
large text.

The journey needs `EXPO_PUBLIC_GROWTH_ONBOARDING` on, which production builds do not set today.
Turning the journey on therefore also turns on the pre-account questions for the first time.

## Still needed for the mobile number

Do these before a build with the journey on reaches real people.

- **Privacy policy.** Another branch (`claude/oneledger-policy-compliance-207d84`) replaces the policy
  page, so it is not edited here. Wording to add under account data: "Mobile number (optional). If you
  add one while setting up your account, we store it on your profile. We do not verify it by text
  message, and we do not use it to sign in, to make payments or to read your messages. Only you can
  see it in the app; it is included in your data export and removed when your account is erased."
- **App Store privacy answers and Google Play Data safety:** declare *Phone number*, collected, linked
  to the user, optional, used for app functionality and account management, not shared.

## Before any public build

The pre-launch hold (PR #407) covers web sign-ups only. In-app sign-up already exists and bypasses it;
the journey does not create that gap, but it puts sign-up in front of every new person. Internal test
builds are unaffected. A public store release before 2027-01-01 needs either mobile sign-up routed
through the hold, or a decision that app users may get in early.

## Later, not in these stages

- **Trial and checkout.** Needs store subscription products, a billing library and server-side
  verification (`growth-subscription-v2.md`, "Blocked"). Step 15 gains the trial button then.
- **Plan limits.** Step 15 advertises 5 wallets, 5 budgets and 3 goals; the server does not enforce
  them yet. That is an open product risk the current paywall already has.
- **Website onboarding** in the same style.

## Decisions for the owner

1. **Automatic recording.** Recommended: a second button on the camp screen (step 14), "Set up
   automatic recording", on phones that support it, reusing today's account step. The alternative
   is to leave it to the Home screen, which will likely mean fewer people set it up.
2. **Mobile number.** Recommended: keep the step, optional, stored as an unverified contact number.
   Verifying it by SMS would need a paid provider. The WhatsApp support tables hold numbers people
   link for support; that is a different purpose, so they are not reused.
3. **Plans before billing exists.** Recommended: show step 15 with list prices. The alternative is
   to end at camp until checkout works.

Stages 1–3 do not depend on these answers.

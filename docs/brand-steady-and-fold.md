# Steady identity and Fold

OneLedger's identity is **Steady**: a black `#111111` and lime `#BED742` logo
(see the Black + lime note below), with olive `#384717` as a UI accent. The guide
character is **Fold** ("B · Fold" in the design files). This is the usage map,
provenance, rollback and release record.

## Source and provenance

The owner supplies two kits. **This repository is public**, so only files the
apps need are committed. The logo sheet, design board, character views and
full-size originals stay with the owner.

| Archive | SHA-256 |
| --- | --- |
| `OneLedger_Steady_Logo_Kit.zip` | `2d865a47ed0a6189f9bacb07a47513d86272dd5e57060cc7c01efab749888f4f` |
| `OneLedger_Fold_Mascot_Kit.zip` (revised Seated and Thinking) | `ab37a6a9f53a75ddea8d1ded51db4624d77ce4fac7dbe9a470f12de0342ab868` |
| `OneLedger_Steady_Logo_Sheet.pdf` (in the logo folder) | `405407aba28ba78a2507348fc2478fd05d237b687ed1d51f39fb819102b6a6a8` |

On intake, every archive entry matched its extracted copy. Entry paths and sizes
were bounded, PNG, WebP and PDF signatures were valid, and no SVG held script,
event handlers or remote references.

Regenerate every runtime asset (the script prints each source file's SHA-256):

```bash
node scripts/generate-brand-assets.mjs <logo-kit-dir> <mascot-kit-dir>
```

> **The logo is now "Black + lime" (app icons 2026-12-18, every other logo
> 2026-12-19).** Olive and cream in the logo are replaced; lime stays:
>
> - Light surfaces (theme key `olive-lime`): black `#111111` letters and
>   wordmark, lime `#BED742` bar.
> - Dark surfaces (theme key `reverse`): white letters and wordmark, lime bar.
> - App icons and favicons: black tile, white letters, lime bar. The Android
>   adaptive background in `oneledger-mobile/app.json` is `#111111`.
> - Unchanged: the one-colour `black` and `white` themes, the Android
>   monochrome and notification silhouettes, and olive as a UI colour (buttons,
>   accents, the sign-in and error backgrounds, email bullets).
>
> The theme keys keep their old names so no code that picks a logo changes.
> All these files (logo SVGs, logo PNGs, splash and PWA launch images, email
> logos, icons) are produced by
> `python3 brand-source/oneledger/apply-black-lime-brand.py`, from the untouched
> olive masters in `brand-source/oneledger/steady-masters/`. The inline marks
> (`web/components/brand/SteadyMark.tsx`, mobile `SteadyMark` via `brandInk` /
> `brandPaper`) are set in code. The tables below describe the original olive
> files. Running `generate-brand-assets.mjs` again writes those olive files back,
> so run `apply-black-lime-brand.py` straight after it.

| Output | Source | Change made |
| --- | --- | --- |
| `web/public/brand/oneledger/steady/*.svg` | 12 mark, horizontal and wordmark SVGs | none (byte copy) |
| `*/components/brand/steady-mark-paths.ts` | `mark-olive-lime.svg` | **derivative**: paths split at subpath boundaries into cradle, L, seam slivers and insert |
| `web/app/icon.png`, `platform/app/icon.png` | `app-icon-512.png` | none |
| `web/app/apple-icon.png` | `app-icon.svg` | rendered at 180px, opaque |
| `web/app/favicon.ico`, `platform/app/favicon.ico`, `oneledger-mobile/assets/favicon.png` | `app-icon.svg` | **derivative**: less padding so the mark holds at 16px |
| `web/public/brand/oneledger/startup/*.png` | olive-lime mark | centred on white, 34% of width |
| `mobile …/ios-app-icon-1024.png`, `android-legacy-icon-1024.png` | `app-icon-1024.png` | none (opaque, square) |
| `mobile …/android-adaptive-foreground-safe-1024.png` | reverse mark | all cream as on the app tile, inside the safe circle, transparent |
| `mobile …/android-monochrome-safe-432.png`, `android-notification-96.png` | olive-lime mark | all-white silhouette |
| `mobile …/splash-logo{,-dark}-1024.png`, `assets/brand/steady-*.png` | supplied SVGs | rendered to PNG |
| `mobile/store/google-play/icon-512.png` | `app-icon.svg` | 512px RGBA **candidate** |
| `platform/public/brand/steady-tile.svg` | `app-icon.svg` | none |
| `*/fold/{welcome,spending-review,guide}.webp` | `poses/…-transparent.webp` | none |
| `*/fold/{seated,thinking}.webp` | `poses/…-transparent.png` | **derivative**: the supplied WebPs are lossless (about 240KB each), so these are re-encoded at quality 90, same pixel size (44KB and 52KB). Composited on light and dark, mean difference is under 1 of 255; the largest is 14 (Seated, one pixel in 406,400) and 12 (Thinking). |
| `web/public/brand/oneledger/fold/v1/email-spending-review.png` | spending-review PNG | scaled to 146×240 |
| `web/public/brand/oneledger/fold/v1/email-confirm-email.png` | confirm-email PNG (envelope) | scaled to 144×240; the sign-up confirmation email |
| `web/public/brand/oneledger/fold/v1/email-invitation.png` | invitation PNG (waving by a door) | scaled to 247×240; the invitation emails |
| `web/public/brand/oneledger/fold/v1/email-statement-ready.png` | statement-ready PNG (folder) | scaled to 148×240; the scheduled-statement email |

**Split-mark check.** Rendered in the same Chromium at 236, 944 and 1888px wide,
the split mark differs from the master only in anti-aliasing: at most 18 of 255
on any channel. The splash's finished frame is pixel-identical to its still
render, and `e2e/brand-splash.spec.ts` enforces that.

**Sign-in screens (the night and day scene).** The web's signed-out screens (sign-in,
create account, email check, password reset, two-step and the launch countdown) are one
scene, the same as the phone app's sign-in and welcome journey:
`web/components/auth/AuthStage.tsx`. A sky, the OneLedger mark alone in the middle, the
title and form in one centred column, Fold on the hill with the screen's one line beside
him on wide screens, and the company line on the ground. The main button is the journey's
amber with black text. The device's clock picks the look, Day from 06:00 to 17:59 and Night
otherwise (`web/lib/auth-look.ts`; an inline script sets it before the first paint), and
the sun/moon switch flips it until the clock next changes it. Nothing is saved. The
colours are variables on `.auth-scene[data-look]` in `web/app/globals.css`, which
re-point the usual tokens, so the forms inside need no knowledge of the look.

The console keeps the older "split stage" (form beside an olive stage with a Fold still,
`platform/components/auth/AuthStage.tsx`, olive button). Its copies are byte copies, not
produced by the generator script: `platform/public/brand/fold/{seated,thinking}.webp` and
`platform/public/brand/steady-mark-reverse.svg`. Its line pattern is the generated
`stage-strokes.svg` in `platform/public/brand` (the web keeps its copy in
`web/public/brand/oneledger/` but no longer shows it).

## Using the identity

- Web: `OneLedgerLogo` (`variant` mark, horizontal or wordmark; `theme`
  olive-lime, reverse, black or white). File choice lives only in
  `web/components/brand/brand-assets.ts`.
- Mobile: `BrandLogo` (mark or horizontal; follows the app theme).
- Olive-lime goes on light surfaces, reverse on dark.
- Pass `decorative` when a labelled parent or nearby text already says OneLedger.
- The mark is **not square** (236×138). Use the app-icon tile in square slots.
- On the web, the accent is Steady olive and the page ground is cream
  (`web/app/globals.css`). Cards stay white. Success, warning, error and
  category colours are unchanged. Lime is for brand surfaces only: it is too
  light to carry text on cream or white. Statement and report PDFs and emails
  have their own colours and did not change.
- "Your Financial Companion" was not added anywhere: no approved copy placement
  was supplied.

## Motion

| What | Timing | Where |
| --- | --- | --- |
| Steady assembly: cradle, then insert (from 140ms), then L (from 300ms) | 640ms, once | web splash, mobile sign-in |
| Fold entrance: the whole still fades up | 340–360ms, once | placements marked "enter" below |

Nothing waits on motion. No auth, routing, retry or payment step reads it. With
reduced motion the finished art shows. On web a change applies immediately. On
mobile it is picked up through `AccessibilityInfo`, and parts already playing
are swapped for the still. That live change has not been tried on a device.

The app placements use stills and short whole-image entrances. The owner subsequently
requested a landing-page greeting: `marketing/src/components/FoldGreeting.astro`
uses a 2D clipping rig for the supplied Welcome image, with a 2.4-second wrist wave
and body sway. It rests between greetings and supports reduced motion. This is not
a 3D rig or a new source asset. See `docs/mascot-motion-and-sign-in.md`.

Mobile has no custom startup overlay, and the OS splash is static.

## Where Fold appears

| Moment | Web | Mobile | Eligibility |
| --- | --- | --- | --- |
| First-run welcome (Welcome) | `/onboarding/profile` | guide welcome dialog | Web: only while the saved onboarding step is `profile`; entrance once per account per browser. Mobile: the existing per-account `welcomeSeen` offer (new accounts). "Replay the welcome" shows it again on request. |
| Returning sign-in (Welcome) | Home | Home | Once per explicit sign-in, dismissible (below) |
| Setup tip (Guide) | Get started card | guide home card, guide suggestion | Follows the card's existing dismissal |
| Review (Spending Review) | `/insights`, only with activity | Insights, only with a loaded result | Not beside errors or loading |
| Empty state (Seated, still) | Notifications, Goals | Notifications, Goals | Not on error states |
| Looking ahead (Thinking, still) | Forecast, only when no wallet may go negative | Forecast "Not enough to look ahead yet" | Never on loading, failed or warning states |

### Returning-user greeting

- **Web:** only the password sign-in action sets `ol_signin_greeting` (10
  minutes, not an auth cookie), and only when the destination is exactly `/`.
  Home renders it on the server and spends it on mount. Any other first screen
  except `/auth/*` discards it, as does sign-out. It yields to onboarding cards.
  Sign-ins through email-link callbacks (confirmation, reset) do not greet.
- **Mobile:** held in memory and armed only inside `SessionProvider.signIn`.
  Restore, refresh, unlock, resume and restart never arm it. A first screen
  other than Home, leaving Home, sign-out or a session ending drops it. A new
  account gets the introduction instead.

No auth state, database column or migration was added.

## Messages and notifications

The allowlists are in `web/lib/brand/fold.ts` and
`oneledger-mobile/src/components/brand/fold.ts`. Anything not listed is plain.

| Identifier | Fold |
| --- | --- |
| Every `notifications.event_key` today, and anything new | none (the allowlist is empty) |
| Email category `daily_report` with no watch-outs | one hosted PNG header, `alt=""`; the text is complete without it |
| Email category `daily_report` with watch-outs | none |
| Email `invite`, `sign_in`, `lockout`, `scheduled_statement`, `other` | none |
| OS push, SMS, plain-text email, toasts, the insight banner | none (the banner can carry a warning) |

`insight.forecast_update` is the only OneLedger-authored insight event, and its
text can say money may run out or flag an unusual payment. The row stores no
field that separates those (`metadata` is `{}`), and matching on title text
would be fragile, so it stays plain. The avatar slot is wired on both apps for
a future event whose every message suits Fold.

Send functions, recipients, preferences, timing, retries, dedupe, push payloads,
lock-screen text and deep links are unchanged. The one data change: the mobile
notification read now also selects the existing `event_key` column. The email
image URL is fixed, with no query string, and is omitted unless `SITE_URL` is a
bare https origin. Daily-report **delivery was not exercised**; no email or push
was sent.

## Rollback

| Goal | Action |
| --- | --- |
| Static logos and stills | `NEXT_PUBLIC_BRAND_MOTION_ENABLED=false` (web), `EXPO_PUBLIC_BRAND_MOTION_ENABLED=false` (mobile) |
| Hide Fold on web, email image included | `NEXT_PUBLIC_FOLD_ENABLED=false` |
| Hide Fold in the mobile app, with no release | `MOBILE_FOLD_ENABLED=false` on the **web server**, then redeploy. The app reads it from `/api/mobile/config` and remembers it on the phone. |
| Remove the web splash for one browser | cookie `oneledger_splash_off=1` |
| Restore the old identity | revert the commit; native icons and splash then need another build |

All switches default **on**. Web values need a redeploy. The mobile app does not
include `expo-updates`, so there are **no over-the-air updates**:
`EXPO_PUBLIC_BRAND_MOTION_ENABLED` and `EXPO_PUBLIC_FOLD_ENABLED` are inlined
into the app and need a new store or internal build. Mobile motion has no
server switch. No data or migration is involved. Do not delete `fold/v1/email-spending-review.png` once reports have
been sent: delivered emails load it. Replace Fold art under a new `/v2/` path.

## Release notes and order

1. **Before merging:** only the two macOS sign-in baselines were regenerated.
   The **Linux** baselines (both sign-in views, and signed-in `visual.spec.ts`
   views that show the header) still have the old logo. Regenerate them with
   `generate-e2e-baselines.yml` and review the images. Also expect two CI risks:
   any signed-in spec that signs in through the form lands on Home with the
   greeting on top (a search found only `auth.setup.ts` doing so, and it now
   clears the marker from the saved state), and the
   signed-in suite has not run against this change. CI's `expo-doctor` step
   currently fails here because seven Expo packages are behind their latest
   patch; this change touches no dependencies.
2. **Web and console:** deploy each by the usual process. Check that
   `/brand/oneledger/fold/v1/email-spending-review.png` loads signed out. A
   favicon or an installed iOS web-app icon and launch image can stay cached on
   a device until it is re-added.
3. **Sign-up email:** only `supabase/templates/confirmation.html` changed (its
   heading colour). Production's template is edited in the Supabase dashboard.
4. **Mobile:** everything ships in a **new EAS build**. Installed builds keep
   the old identity until updated.
5. **Stores:** the icons are candidates. Confirm current Apple and Google
   requirements, and replace listing screenshots or a feature graphic held
   outside this repository.

## Verified

| Check | Result |
| --- | --- |
| Web typecheck, lint, production build | pass (4 earlier lint warnings) |
| `deno test web/lib` | 1183 pass, including Fold mapping, email image and greeting rules |
| Playwright `unauthenticated` project (macOS) | 29 of 29, after regenerating the two macOS sign-in baselines; includes brand files served signed out |
| `expo-doctor` | one check fails: seven packages behind their latest patch (no dependency changed here) |
| Mobile Fold stills on `#0d0e11` and `#16181d` at 3x display sizes | clean edges, no light fringe, repeated with the revised Seated and Thinking at the shipped sizes; static composite, not a device |
| Web Fold placements, real components on a temporary page (run before the in-app avatar mapping was emptied, with the earlier Seated and Thinking art and Seated at 104px; not repeated) | 375px with no overflow, no serious or critical axe findings, greeting once and not after reload, text kept with images blocked, no animations with reduced motion |
| App header, real `AppShell` with all flags, 320–1280px | no document overflow or overlapping controls (measured with the desktop logo 2px taller than shipped) |
| Mobile typecheck, lint, Jest | pass (11 earlier lint warnings); 169 suites, 1537 tests |
| Mobile bundles | `expo export` for iOS and Android |
| Native asset generation | `expo prebuild` in a throwaway copy; icons, splash and notification icon inspected |
| Mobile sign-in, light and dark | web export in Chromium with a temporary fix for an existing web-only crash (`Appearance.setColorScheme`); the fix is not committed |
| Console typecheck, lint, 15 tests, build | pass; its pages were not viewed |

## Not verified

- **Signed-in end-to-end tests** (shell, onboarding, notifications, visual,
  accessibility, WebKit and Android projects): they need a local Supabase, and
  Docker was unavailable. Home's greeting, the onboarding welcome, the insights
  and forecast placements and the real sign-in cookie flow have not run against
  a real account.
- **iOS and Android devices or simulators:** nothing native has run (no full
  Xcode; no EAS build was started). That covers motion, reduced-motion changes,
  background and resume, screen readers, large text, the guide dialog's height
  with Fold in it, WebP rendering and launcher masks.
- **Safari and Firefox.**
- **Startup timing on real devices or slow networks** was not benchmarked. By
  code: the web splash used to hold at least 900ms after the page was ready
  plus a 320ms fade, and now starts a 180ms fade at once. The inline mark is
  about 17KB uncompressed (5.6KB gzipped) in place of a 21KB data URI, and it
  also ships in the client bundle.
- **Email client rendering.**

## Decisions for the owner

- **The web splash no longer holds.** It leaves as soon as the page is
  interactive, so on a fast connection the assembly is rarely seen in full. That
  follows the brief (no fixed timer on the boot path). Holding it for 640ms is
  possible but would delay the app.
- **The favicon is a re-padded derivative** of the app icon, not the kit's
  `oneledger-favicon.png`, whose mark is faint at 16px. Swap the kit file back
  in if exact artwork matters more.
- **No in-app notification currently gets Fold** (see Messages above).

- **Seated and Thinking were revised** by the owner to match the approved board,
  and the earlier mismatched renders are replaced. Face, proportions, olive curve
  and lime inset now read as the same character. Their bodies are 98–99% opaque
  (alpha 249–255) rather than fully opaque, which is not visible. Seated is shown
  88px tall (was 104) so its head matches the standing poses' scale. They stay at
  `/v1/` because no earlier art was ever deployed.
- **Native resolution limits size.** Welcome is 298×434, so about 145pt tall at
  3x. Larger hero placements need larger renders.
- **Old navy styling remains** where it is document or interface theming rather
  than a logo: statement PDFs (a versioned financial document), the console's
  sidebar palette, and mobile's unused `brandNavy` and `brandBlue` tokens (kept
  so open branches still compile).
- **`android/`** (the earlier companion app) was not touched. The Expo app
  replaces it, and editing it can start its APK distribution job.
- `brand-source/oneledger/` keeps the previous identity's originals as a record.
- Open mobile pull requests that edit Home or the theme may need conflicts
  resolved.

## Marketing and sign-in integration

The separate Astro marketing site uses white/near-black chrome, the approved black
Steady lockup, and selective Fold illustrations. Its first-party signup/login URLs
continue to point to the customer app. Its source lives under `marketing/`; no
private brand boards or original source kits are published with it.

Mobile sign-in now centers its branding, gives Welcome a deliberate circular
backdrop, and uses a neutral primary action. `BrandLogo` accepts black/white as
explicit themes in addition to its existing olive/reverse defaults. Existing Fold
feature switches, revised mascot assets, customer splash and financial workflows
are preserved. The native web preview now guards the unavailable
`Appearance.setColorScheme` override, covered by a regression test.

Marketing Fold motion is now explicitly page-aware: Welcome waves; Guide presents
its card; Spending Review reads; Seated rocks; Thinking leans curiously. The runtime
uses unchanged still artwork as 2D layers, with occasional visible-only repeats,
replay, global pause and reduced-motion support. This is scoped to `marketing/`;
notification, financial-warning, email and native-app pose policies above remain
unchanged. See `marketing/docs/fold-gestures-2026-12-01.md`.

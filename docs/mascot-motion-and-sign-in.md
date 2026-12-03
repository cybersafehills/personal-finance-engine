# Mascot motion and sign-in refinement

## Landing mascot

`marketing/src/components/FoldGreeting.astro` preserves the approved Welcome pose
and landing-page position. An SVG clipping rig separates the raised hand from the
body. A 2.4-second animation waves the wrist and gently shifts the body, then rests.
It plays once on entry and can replay on hover, tap or keyboard activation. Hidden
or offscreen motion stops; reduced-motion preference disables animation and shows
the original still. No external generation service, audio, new image derivative,
continuous animation loop or paid generation is involved.

Verified in the browser before review became unavailable: the Say hello control
starts `fold-welcome-wave`, its duration is 2.4 seconds, and its computed hand
transform changes from the resting identity transform. Final visual seam review
and live reduced-motion emulation have not been completed.

## Sign-in layout

`oneledger-mobile/src/app/sign-in.tsx` now centers the logo, mascot and introductory
copy as one column. The mascot sits within a deliberate circular white stage in
either theme, replacing the isolated rectangular sticker. The form has consistent
24px padding and 20px gaps, a 52px neutral primary action with loading/disabled
states, and a centered secondary account link. Financial app-wide button colors
are unchanged. Centered Screen layouts use a smaller bottom clearance; tab-screen
dock clearance is preserved. The existing MFA screen shares this centered layout.

Validation completed: marketing typecheck and production build; mobile typecheck,
changed-file ESLint and production web export; sign-in and MFA tests (14 passed).
Final visual inspection of the new sign-in layout is pending: automatic browser
approval review rejected access to the local preview after an earlier usage-limit
block. No alternative browser surface or screenshot mechanism was used to bypass
that rejection. No accounts were accessed or deployed versions changed.

## Customer web account entry — 2026-11-30

The customer website's `/login` and `/signup` now share
`web/components/auth/AuthForm.module.css`: a near-black page, white Steady
lockup, outlined dark form, neutral primary action and visible keyboard focus.
Login uses the welcome still; signup uses the guide still in a smaller white
portrait stage. Both respect the existing Fold disable flag. Other routes retain
their existing theme.

Signup keeps its existing server action, password requirements, confirmation
routing and safe return destination. Its password guidance and visibility
control remain available; strength feedback uses neutral tones with the existing
lime only at the strongest level. The former promotional benefit list is replaced
by a short introduction and privacy note.

Scoped lint, TypeScript and the local production build passed. Forty signed-out
UI checks passed across the initial run and a targeted corrected-assertion rerun,
covering signup validation before any provider request, password visibility,
accessibility, nine viewport sizes, splash behavior and unchanged login visual
baselines. The auth callback test requires the disposable auth service and is
covered in CI; no production account was created in these checks.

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

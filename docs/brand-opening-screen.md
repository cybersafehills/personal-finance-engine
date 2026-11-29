# OneLedger branded app-opening screen

A full-viewport white screen with the Steady mark, painted with the first HTML
while the app boots behind it, and faded out as soon as the page is
interactive. Identity, provenance and rollback:
[brand-steady-and-fold.md](brand-steady-and-fold.md).

## Where it lives

| File | Role |
| --- | --- |
| `web/components/brand/BrandSplashScreen.tsx` | The overlay, its `opening → exiting → complete` states, and `SPLASH_CRITICAL_CSS`. Its header comment is the authoritative spec. |
| `web/components/brand/SteadyMark.tsx` | The inline SVG mark with addressable parts. |
| `web/components/brand/steady-mark-paths.ts` | **Generated** path data. |
| `web/app/layout.tsx` | Puts the CSS in `<head>`, mounts the splash first in `<body>`, declares `appleWebApp.startupImage`, reads the `oneledger_splash_off` cookie. |
| `web/public/brand/oneledger/startup/apple-splash-*.png` | **Generated** iPhone launch images. |
| `scripts/generate-brand-assets.mjs` | Regenerates the generated files from the brand kits. |
| `web/proxy.ts` | Excludes `/brand/**` so launch images load signed out. |

The CSS and mark are inline because `globals.css` is a separate render-blocking
file: on slow connections the splash used to paint blank or unsized before it
arrived.

## Timing

There is **no minimum showing time**. The effect that runs at hydration starts a
180ms fade on the next task (instant with reduced motion). Pointer events pass
through during the fade. It never waits for data, and it makes no auth or
routing decision. If JavaScript never loads, the overlay stays (unchanged from
before).

The mark assembles once in 640ms: cradle, insert, then L. If the page is ready
first, the mark snaps to its finished frame while fading. The resting SVG is the
finished mark; start states exist only inside keyframes, so disabled or failed
animation shows the whole logo.

## No replay on navigation

The root layout persists across client navigation, and a module-level
`finished` flag guards remounts. A new document (fresh tab, hard refresh, PWA
launch) plays it again.

## Reduced motion and switches

`prefers-reduced-motion: reduce` removes the animation, including when changed
while it plays. `NEXT_PUBLIC_BRAND_MOTION_ENABLED=false` shows the static mark.
The cookie `oneledger_splash_off=1` removes the overlay; `e2e/fixtures.ts` sets
it for every spec except `e2e/brand-splash.spec.ts`, which blocks the app's
scripts to hold the splash still while inspecting it.

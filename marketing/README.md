# OneLedger marketing site

Recovered from `claude/redesign-implementation-20372a` on 2026-11-29.
An independent Astro site with the existing OneLedger branding, homepage,
features, pricing, sample insights and responsive navigation.

## Local development and checks

Run `npm ci`, then `npm run dev`. Before publishing, run `npm run typecheck`,
`npm test`, `npm run build` and `npm run check`.

## Domains

- `oneledger.me` redirects to `www.oneledger.me`.
- `www.oneledger.me` serves this marketing project (`oneledger-marketing`).
- `app.oneledger.me` serves the existing customer app (`web`), including login.
- `api.oneledger.me` retains its existing app / Edge Function routing.

`PUBLIC_SITE_URL` defaults to `https://www.oneledger.me`.
`PUBLIC_APP_URL` defaults to `https://app.oneledger.me`; all account CTAs use it.

`vercel.json` preserves legacy app links with temporary redirects to `app.`,
including authentication, invitations, pairing, payment requests and statement
verification. `/api/*` proxies to the app so installed mobile builds and cron
jobs using the old website address continue working. Keep these rules until
those clients and scheduled jobs have migrated.

The historical audit in `docs/domain-architecture-and-cutover.md` describes
the November 19 state. See `docs/restoration-2026-11-29.md` for this restoration.

## Deployment and rollback

Deploy from this directory, linked explicitly to `dolyindesigns-projects` /
`oneledger-marketing` (`prj_Iv2Hcif8pMsa4LwEKSKdbJ21lu7c`). Build and verify
before moving `www.oneledger.me` from `web` to this project. The app deployment
and database do not need replacement for this cutover.

Rollback by moving `www.oneledger.me` back to project `web`
(`prj_Bu4VkEft2EJvgxxnYfnkkp6AMCsw`). Leave `app.` and `api.` attached to `web`.

Pricing and feature availability were recovered from the previous approved
marketing work. Checkout is labelled as not launched. Illustrations use sample
data; the privacy link points to the app's existing mobile privacy policy.

## Public pages

The marketing site includes Home, Features, Pricing, How it works, a Use cases
hub with Personal / Shared / Business detail pages, About, Help and Your data.
All pages use the shared site shell. Help supports client-side question search;
all answers remain readable without JavaScript. Feature availability and prices
come from the existing plan configuration. Your data is a product overview that
links to the published mobile policy, rather than introducing new legal terms.

`npm run check` also validates built internal links and fragments. The public
sitemap includes the new routes. Account links and the API proxy continue to use
the existing customer app host.

## Mobile store links

`/download` is the app marketing page. Official badge artwork is self-hosted and
shared between the homepage and app page, with a compact pair in the bottom footer
bar on every page.
Product copy describes OneLedger for iOS, Android and web. Until product URLs are
configured, badges stay inactive with a brief launch-availability note.

After publication, configure `PUBLIC_IOS_APP_STORE_URL` (an apps.apple.com product
URL) and `PUBLIC_ANDROID_PLAY_STORE_URL` (a play.google.com product URL) in the
marketing project, then rebuild/deploy. Either store can be enabled independently.
Malformed or generic store URLs fail the build. Blank URLs produce no link.
See `docs/store-artwork.md` for asset sources.

Annual prices continue to use the approved plan configuration. Public copy shows
the billing-period totals without promoting the annual price calculation.

## Motion

The marketing site uses Motion 14's JavaScript mini API for hover/press feedback,
selection feedback, short content entrances and interrupted-safe disclosure/menu
animations. Native cross-document view transitions progressively enhance page
changes without replacing browser navigation or introducing a React runtime.
Reduced-motion preferences skip and cancel animation. All content remains visible
without entry effects, and native FAQ behavior remains available without scripts.
Store badge artwork is excluded from interactive animation.

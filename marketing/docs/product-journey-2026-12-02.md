# Product website and account journey

The marketing homepage leads with the outcome: see where money goes and plan
what comes next. A new `/product-tour` follows one fictional purchase through a
record, spending category and budget. Keyboard buttons select steps and announce
progress; all three sections remain readable without JavaScript. Existing Motion
feedback applies to the new controls and panel changes, with reduced-motion support.

`/compatibility` distinguishes manual records, Android notification capture,
iPhone Shortcuts, account/provider rollout and geographic limitations. It links
to real connection settings rather than implying universal bank coverage.
`/your-data` explains the controls supported by the source: HTTPS, device secure
storage, OS biometrics, exports and conditional deletion with a grace period.
It does not invent certifications, end-to-end encryption or broader legal terms.
Source: `web/components/legal/MobilePrivacyPolicy.tsx`,
`web/app/settings/privacy/data/page.tsx`, and the marketing feature configuration.

Pricing adds plan-fit guidance, existing numeric limits and pre-billing details.
No prices changed. Annual pricing only describes the billing period; missing
cancellation/refund/renewal terms are not invented while checkout is unpublished.

The download page has a real QR code to the stable public app page, with four
quiet modules. Published product URLs enable explicit device-aware links while
retaining both platform choices. Unpublished badges remain inactive. No generic
store or fictional listing links are shipped.

How it works includes actual web account-screen captures from this branch:
408×676 signup and 408×784 verification, compressed WebP (~32 KB combined).
Verification uses fictional `alex@oneledger.test` fixture details, no customer
data. These captures are current web screens, not native-store screenshots.
The financial tour remains explicitly illustrative.

## Account presentation

Integrated the already deployed `codex/web-sign-in-match` entry design. Shared
`AccountJourney` extends its monochrome palette, Steady mark, Guide and help
links to email verification, email confirmation, password recovery and first-run
setup. Scoped variables keep existing form states and auth logic. Setup retains
Back, Skip, step progress and the real profile/preferences forms. Financial app
screens outside setup are unchanged. Native apps, database policies and server
authentication actions are unchanged.

## Conversion measurement

Official `@vercel/analytics` clients are installed. Collection remains off unless
`PUBLIC_CONVERSION_ANALYTICS_ENABLED=true` (marketing) or
`NEXT_PUBLIC_CONVERSION_ANALYTICS_ENABLED=true` (web) at build time. Enable Web
Analytics and custom events for each intended Vercel project before enabling
these release flags. No paid project upgrade was made.

| Event | Trigger | Properties |
| --- | --- | --- |
| signup_started | Marketing signup link | header/content/footer |
| store_download_clicked | A published store link | ios/android, area |
| product_tour_interacted | Tour selection or next | content |
| registration_accepted | Successful signup action response | none |
| onboarding_completed | Server-derived all-set screen | none |

Registration acceptance is not email verification. Onboarding completion is
session-deduplicated, not a unique-user count. No cross-domain attribution or user
identifiers are added. The app disables automatic pageview collection and only
allows public signup/setup routes. Both clients strip query/hash and honor DNT;
marketing also allowlists public paths. No form text, email, amounts, search
queries, confirmation tokens or arbitrary analytics properties are sent.
Failures never block registration/navigation. Compare signup-start and accepted
counts as coarse funnel signals, not an attributed same-person conversion rate.

## Validation

Astro typecheck, pricing/store-link tests, 15-page production build and static
links/domain QA passed. Existing public routes passed four viewport sizes and
phone/desktop accessibility. New pages passed Chrome and Safari-engine checks at
375/768/1280px, tour keyboard/no-JS behavior, real QR decoding, accessibility and
clean runtime. Public account entry/recovery/verification pages passed both
engines at 375/1280px, including native signup invalid-input focus. Setup form
presentation was checked using actual components with a temporary local fixture;
no account was created, auth email sent or provider/database flow exercised.
Analytics was checked with an isolated enabled client: coarse payloads, query
stripping, disabled-store exclusion and DNT. Web TypeScript and targeted ESLint
passed. The source flags keep collection off in deployment until activated.

Run `npm run check:browser` in marketing after installing the sibling web dev
dependencies and starting the preview at 4327. Set `BROWSER=webkit` for Safari,
`MARKETING_TEST_URL` for another origin and optional `ACCOUNT_TEST_URL` for public
account checks. `PROOF_DIR` saves visual evidence. The test never submits a valid
registration or password-reset request.

Native navigation uses Motion page/heading entrances rather than browser
cross-document view transitions: the latter intermittently raised skipped
transition errors during interruption checks. Reduced motion still skips effects.
Local web production builds could not complete: Turbopack's CSS worker hit a host
port permission error, and the fallback webpack build exhausted workstation disk.
The task's generated cache was removed; Vercel's production build is the release
validation for that bundle. TypeScript, lint and browser checks passed locally.
Analytics integration reference: https://vercel.com/docs/analytics/package and
https://vercel.com/docs/analytics/custom-events.

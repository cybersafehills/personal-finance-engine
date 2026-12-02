# OneLedger marketing design

## Reference and evidence

Primary reference: https://www.boski.com/ (live inspection, 2026-11-29).
Also inspected `/use-cases`, a task detail, `/welcome` and `/login`.
Audit: `../docs/boski-marketing-audit.md`. Live branding output and screenshots:
the owner’s local research capture (not distributed in the public repository).
This supersedes the previous Claude cream/serif direction for the marketing site.

## Visual system

Observed: white canvas, nearly black ink, gray secondary headings, very large
sans headings, centered hero, black pill CTAs, generously rounded media stages,
long white gaps between sections, and category pills for discovery.
Live computed styles confirmed the desktop hero at 80px and section top spacing
at 160px. Browser pixels and computed pill radii override Firecrawl’s incorrect
square-button estimate. The extracted blue media colors are #dfedff and #cfe4fe.

OneLedger implementation choices:

| Role | Token |
| --- | --- |
| Canvas | #ffffff |
| Ink / primary action | #121212 |
| Secondary text | #636363 |
| Hairline | #e3e3e3 |
| Neutral card | #f5f5f5 |
| Media stage | #f3f4f0 |
| Positive money | #067a4d |
| Focus indicator | #384717 |

Use the confirmed Steady logo and Fold mascot per `../docs/brand-steady-and-fold.md`. Use the existing self-hosted Geist
as a legal, available approximation of the reference’s Apfel/Boski Sans fonts.
Do not copy its brandmark, proprietary media, source code or wordmark. No exact
font match is claimed. Native HTML/CSS finance examples replace reference videos.
The demo is explicitly fictional and never requests financial credentials.

## Composition

1280px maximum content width; 24px desktop and 16px mobile minimum gutters.
Hero: brand mark, two-line outcome headline, gray second line, short supporting
copy, one large black CTA and a secondary demo anchor. Follow with a wide neutral
rounded demonstration, three outcome cards, a discovery callout, setup steps,
pricing, FAQ and final CTA. Section gaps scale from 80px to 160px.
Media uses 28–32px radii, app-window panels 14–20px, actions and filters full pills.
No cream/serif surfaces or terracotta buttons remain in the active design system.

## Interaction

Demo: native buttons expose `aria-pressed` and controlled panels; a Next button
walks through wallets, spending and budgets. Monthly/week sample data uses live
announcements. Feature discovery combines availability pills with labeled search,
result counts and resettable empty state. All configured features remain in static
HTML without JavaScript. Existing billing choices preserve signup query parameters.
FAQs use native disclosures; mobile navigation announces its open state and Escape
returns focus. Respect reduced motion and do not hide content behind entry effects.

## Boundaries and checks

Pricing and availability source: `src/data/plans.ts`. Keep signup/login/privacy URLs
and all domain redirects/API proxies. No database, auth or customer-app changes.
Run typecheck, pricing tests, build and static QA. Inspect desktop and 375px layouts,
feature filter/search/reset, demo steps/periods, monthly/yearly billing, FAQ and menu.

## Confirmed brand refresh (2026-11-29)

Steady replaces the former “1” artwork in every marketing logo/icon path. Use black
lockups for minimal chrome; reserve olive #384717 and lime #bed742 for brand art
and small accents. Fold Welcome accompanies the homepage introduction, Guide
appears in closing/guidance sections, and Thinking appears on the 404 page.
Do not recolor the character, replace informative text with imagery, imply a full 3D rig, or add mascots to every card. Hero/media surfaces remain white/neutral.

## Welcome greeting motion

The landing page uses `FoldGreeting.astro`, a small 2D rig of the approved Welcome
render. It preserves the same position and height, separates the raised hand with
SVG clipping, and plays a 2.4-second wrist wave with a restrained body sway. The
button supports pointer interaction and native keyboard activation. It greets once
on entering view, then rests; replay is explicit. Reduced-motion users see the
original still render. Motion stops offscreen or when the document becomes hidden.
The original mascot source files remain unchanged.

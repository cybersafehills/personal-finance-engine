# Boski reference audit and OneLedger implementation

Captured 2026-11-29. Scope: OneLedger marketing website. Implementation explicitly
requested in the accompanying user message. This document records the investigation
before source changes. Evidence labels: **observed**, **repository**, **proposal**.

## A. Executive assessment

Boski is a personal-agent product, not an observed product-design studio. Its
marketing principles translate well: large outcome-led headings, a short navigation,
black pill actions, spacious white pages, rounded media, and task-based discovery.
OneLedger should adopt that composition while explaining its own financial tools.
It should not promise bill negotiation, refunds, agent execution or Boski pricing.

## B. Reference findings

**Observed** through browser navigation:

| Source | Observation | Benefit |
| --- | --- | --- |
| https://www.boski.com/ | Centered two-line hero, second line gray; single large CTA; wide media | Immediate hierarchy and product explanation |
| Homepage live computed styles | H1 80px, section introductions 160px top spacing, pill CTA; extracted branding incorrectly reports square buttons | Use rendered browser evidence over automated branding heuristics |
| https://www.boski.com/use-cases | All and five category filters; selecting Save money narrows cards | Reduce discovery effort |
| https://www.boski.com/use-cases/lower-internet-bill | Concrete task, explanatory stages, example conversation and contextual CTA | Explain expected input and output before signup |
| https://www.boski.com/welcome | Five-screen public tour, directly selectable progress controls | Explain one benefit at a time |
| https://www.boski.com/login | Apple and Google sign-in, terms and privacy links | Clear authentication entry |

Homepage videos were observed as media with playback/sound controls; full video
contents were not audited. No account was created, provider authorization granted,
payment submitted or private dashboard accessed. No public Studio Console, canvas,
layers, exports, asset editor, variant editor or project-publishing workflow was
observed on these pages. Their private existence cannot be established.

## C. Current platform assessment

**Repository:** `marketing/` is an Astro static site with four pages, shared layout,
local Geist fonts, original OneLedger assets, sample insights, and monthly/yearly
pricing. `src/data/plans.ts` defines prices and availability. Account CTAs point
to the separate customer app. Its existing signup has labeled email/password fields,
password feedback and asynchronous errors (`web/app/signup/SignUpForm.tsx`). Its
onboarding already has persisted intent/connect/activity/insight steps
(`web/app/onboarding/page.tsx`), with profile/preferences pages. These are not
missing capabilities and are outside this marketing redesign.

The marketing UI currently follows a cream/serif Claude theme with dense bordered
finance cards. No Studio Console or design workspace was found in the inspected
marketing routes, docs searches or relevant customer onboarding components.
No database/schema modification is needed for this visual scope.

## D–F. Comparative gaps and proposed UX

| Priority | Reference principle | Current gap | Implementation | Expected impact / boundary |
| --- | --- | --- | --- | --- |
| P1 | Large centered outcome hero | Split hero and cream serif styling differ substantially | White canvas, large sans heading, muted second line, black pill actions | Clearer first impression; retain OneLedger identity |
| P1 | Large demonstration media | Small dense overview | Original blue finance stage with selectable wallet/spending/budget demonstrations | Explain real product concepts without collecting data |
| P1 | Filtered catalogue | Long unfiltered feature list | Search plus availability filters, result count and empty state | Faster feature evaluation; preserve all configured availability |
| P1 | Product-wide consistency | Old visual patterns span all pages | Shared navigation, footer, pricing cards, FAQ and responsive tokens | Consistent discovery-to-signup journey |
| P2 | Public onboarding tour | Existing authenticated onboarding only | A public three-step walkthrough in the homepage demonstration | Progressive education without adding signup friction |
| P2 | Simple FAQ and footer | Dense repeated navigation | Short navigation, grouped footer, native FAQ disclosures | Easier navigation and keyboard access |
| P2 | Media controls | Video-dependent explanations | Deterministic HTML examples, no autoplay, reduced motion | Lower transfer size and accessible readable data |
| P3 | Private-account/Studio benchmarking | Reference inaccessible; product mismatch | Defer authenticated comparisons until legitimate access and real requirements exist | Avoid speculative editor infrastructure |

No P0 defect was verified in this investigation. Proposed visual improvements are
design judgments; increased conversion is a hypothesis requiring measurement.

## G. Technical considerations

Keep Astro and existing local fonts. Use original HTML/CSS illustrations rather than
Boski artwork, videos, logos, fonts or source. Reuse authoritative pricing and feature
data. Use static content plus small browser scripts; no new dependencies, backend,
credentials, asset storage, database tables or authentication changes. Preserve
domain redirects and API proxy. Do not infer the reference backend from its UI.

Keyboard-operable controls, live result announcements, visible focus, 44px touch
targets, readable contrast and server-rendered fallback content are acceptance
criteria. No animation should hide content while waiting for hydration.

## H. Implementation roadmap

1. Replace the theme and shared shell; preserve original brand artwork and URLs.
2. Recompose homepage around centered outcomes and an original interactive demo.
3. Add feature discovery and match pricing/features/error pages to the system.
4. Verify typecheck, pricing tests, production build and static/domain QA.
5. Inspect desktop and phone layouts; exercise demo, filters, FAQ, billing and nav.

## I. Verification gaps and unresolved questions

- Private Boski account, authorisation, payments and editor workflows remain untested.
- SEO traffic, conversion and customer-review metrics were not requested or collected.
- The source comment pointing to `docs/marketing-pricing-audit.md` resolves to a
  missing document; retain existing approved configuration rather than inventing prices.
- OneLedger signup includes security/free-start claims requiring a separate policy
  review; this marketing change does not repeat unverified security claims.
- Reference-specific fonts and media are deliberately not redistributed. Local
  Geist is an approximation of the reference's sans typography, not an exact match.
- This work modifies local source. Publishing is outside the requested scope.

## Source evidence

Reference URLs are listed above. Raw response bodies and screenshots remain in the
owner's local workspace and are not distributed in this public repository.

## Implemented result and verification

Completed locally: new white/sans/black-pill visual system, shared shell and grouped
footer, centered hero, blue interactive demonstration, three-step public walkthrough,
original finance use-case illustrations, pricing styling, feature availability filters
and search, result counts, resettable empty state, and mobile navigation.
No dependency, database, auth or deployment changes were made.

Validation passed: Astro typecheck (12 files, no diagnostics), existing pricing tests,
production build (4 pages), static metadata/content QA and domain routing checks.
Browser checks: spending totals (month RWF 218,400; week RWF 56,500), walkthrough
panel changes, annual prices (RWF 30,000/60,000/120,000), VIP annual signup query,
17 available features, wallet search (2 available results), no-results reset (29 total),
FAQ disclosure, phone menu open/close/Escape, and phone homepage/features/pricing
layout bounds (content width did not exceed viewport). Browser error log was empty
for the final preview. Private reference functionality remains unverified.

Screenshots from the local implementation: `/private/tmp/oneledger-boski-desktop.jpg`
and `/private/tmp/oneledger-boski-mobile.jpg`.

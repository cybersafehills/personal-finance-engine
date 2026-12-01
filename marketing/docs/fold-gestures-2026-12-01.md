# Visible, page-aware Fold gestures

The old marketing welcome played once, and other placements were static. A shared
component now supplies context-aware, replayable gestures across the existing poses.

| Placement | Behavior |
| --- | --- |
| Home / app page | Larger Welcome, articulated hand wave and small lift |
| Help intro | Guide presents its floating card; searches and disclosures prompt a reaction; no matches prompt a curious lean |
| Feature / setup / closing guidance | Guide presents the card and responds to nearby links |
| Spending demo | Spending Review leans over its paper and responds to period selection |
| About | Seated rocks gently, with an encouraging response near the help link |
| 404 | Thinking gives a curious lean, then an encouraging response to the recovery link |

These are 2D transformations of unchanged approved renders, not a new 3D character
or generated expression set. SVG clipping separates Welcome's hand, Guide's card
and the review paper; each instance has unique clip IDs. Other gestures move the
whole figure. Still images remain the no-script/reduced-motion fallback.

Motion's existing mini API supplies finite 2–3.2s sequences, with easing between
key poses to keep the gestures readable. Rest intervals are
8.5–14s, and repeats run only while visible. Hover, tap or native button activation
replays. A nearby pause/resume control has a 44px hit target and stores the user's
preference in localStorage, shared by all marketing placements. System reduced
motion overrides autoplay and replay. Offscreen figures, hidden demo panels and
background documents cancel motion. Context reactions can queue behind an active
gesture; hidden/paused figures discard pending reactions.

Validation: Astro typecheck, pricing/store URL tests, production build and static
link/domain QA passed. Chrome and Safari-engine checks verified visible hand
rotation (>10 degrees), repeat cadence, pause/resume persistence, guide/card,
Help no-match reaction, 404 recovery, review/demo reactions, offscreen cancellation,
reduced-motion switching and accessibility. Phone/desktop layouts, all public
routes and touch replay/pause/resume passed, including rapid demo switching with
no browser runtime errors. Cached-page restoration rereads the shared pause
preference so changes on another page are respected when navigating Back. Mid-gesture frames were visually reviewed for all five
poses. Store badge placement and the existing UI motion system are preserved.

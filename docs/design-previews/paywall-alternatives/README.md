# Alternative paywall studies

Three interactive HTML concepts for review, separate from the implemented native `/plan` route. No mobile application files or existing artwork are changed.

- **A — Scene first:** Large swappable Fold scene, concise benefit tiles, named plan selectors and monthly/yearly cards beside the fixed CTA. Most closely follows the playful reference. Benefits scroll on shorter phones.
- **B — Plans first:** All three plan prices visible together, billing period above them and a smaller Fold scene. Selected-plan benefits appear below the cards. Best for direct price comparison.
- **C — Focused cards:** Deep green canvas, swipeable self-contained plan cards, period toggle and fixed selected-plan summary/CTA. Arrow buttons provide a swipe alternative. Best for a distinct OneLedger feel.

Open `index.html` for the interactive comparison, or `?design=a`, `?design=b`, `?design=c` for a full-size standalone preview. `?static` renders the comparison from the checked standalone screenshots for reliable image export. The static board does not respond to plan controls; the normal board does.

All concepts use the existing three Fold scenes and published catalog: Personal RWF 2,500 monthly / 30,000 yearly; VIP 5,000 / 60,000; Business 10,000 / 120,000. `catalog.js` was generated from the app's commercial catalog (`oneledger-mobile/src/features/plan/catalog.ts`, which reexports marketing data). It is a preview snapshot, not a new pricing source. Annual totals are exactly 12 months; there is no discount claim. Limited-rollout status remains visible where included. No purchase or entitlement mutation is available.

Guidance: used UI/UX Pro Max general mobile defaults for touch targets, selection states, reduced motion, fixed-footer clearance and responsive layout. The targeted pricing-pattern database search returned no verified match; layout choices are design judgments, not database-derived findings.

Verification: browser checked each design at 375×667, 390×844, 430×932 and landscape 844×390 with reduced motion. All 12 scenarios passed page-width overflow and fixed CTA visibility checks. Each checked yearly Business total (RWF 120,000), disabled payments, returning from the selection dialog, and changing plans again. Screenshots are HTML concept renders, not native app/device captures. Native Dynamic Type, safe-area and screen-reader behavior will need verification if a concept is chosen for implementation.

Serve from the repository root to preserve relative artwork links, for example `python3 -m http.server 8083` and open `/docs/design-previews/paywall-alternatives/`.

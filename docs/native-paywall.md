# Native focused-card paywall

Implemented on `/plan` in the unified mobile preview. Open More → Settings → Explore plans (or Settings → Plan & billing). Close returns to the preceding screen. The existing current-plan read remains available under Your plan.

## Published catalog

Verified 5 December 2026 against https://www.oneledger.me/pricing, including the live HTML yearly amounts:

| Plan | Monthly RWF | Yearly RWF |
| --- | ---: | ---: |
| Personal | 2,500 | 30,000 |
| VIP | 5,000 | 60,000 |
| Business | 10,000 | 120,000 |

Mobile reuses `marketing/src/data/plans.ts`; yearly is exactly twelve monthly payments, without a discount. Metro watches only that framework-free data directory alongside the existing web/shared financial contracts. No sibling dependency trees are exposed.

Available, limited-rollout and planned features retain the published status. The main view presents four concise benefits; the complete comparison is expandable. Empty feature categories are omitted for the selected plan. No invented reviews, trial, restore action, discount, automatic renewal or cancellation promise was added. Billing details and privacy open the actual published destinations.

## Interaction and artwork

Three original Fold illustrations were generated from the existing guide reference: writing a ledger, watering plants, and organizing folders. The original brand assets are untouched. Static local PNGs are bundled under `oneledger-mobile/assets/paywall`. These are activity scenes, not rigged character animations.

The approved focused-card design uses a deep green canvas, a monthly/yearly toggle above self-contained plan cards, and a fixed selected-plan summary with the amber action. Swipe the snapping carousel, use Previous/Next, or tap a named pagination control. The scene, benefits, prices and selection summary follow the same selected plan. Programmatic carousel movement does not feed back as a user selection. OS Reduce Motion and the existing brand motion/Fold rollback switches are respected. Failed or disabled artwork has a decorative fallback; the named selectors still work.

The selected price and amber action stay in a fixed footer; benefits and comparison scroll on short screens. Touch targets are at least 44 points. Monthly/yearly cards announce the full price and billing period.

## Gateway boundary

Continue opens a native selection summary; Payments coming soon is disabled. No charge, API mutation, purchase restoration, subscription creation or entitlement grant occurs. Existing workspace entitlements (`free`, `personal_plus`, `household`, `business`) are displayed independently; the commercial catalog is not silently mapped to these older tiers. Records, export and security are unaffected.

Once the gateway contract arrives, replace the local selection summary with a server-authoritative quote and checkout using the selected commercial plan and interval. Confirm taxes/fees, actual renewal/cancellation/refund terms, verified payment callbacks and entitlement mapping before enabling purchase. Do not infer success from opening checkout.

## Verification

- Full mobile suite: 214 suites / 1,974 tests passed, including 10 focused paywall/carousel tests. Explicit artwork dimensions, responsive sizing, failed-image retry, card navigation, yearly totals and disabled checkout are covered.
- TypeScript and Expo lint passed.
- iOS, Android and web JavaScript exports passed; no native binary was built.
- Browser rendering of the actual RN components with fictional Space/current-plan data: 24 plan/theme/viewport combinations at 375×667, 390×844, 430×932 and 768×1024. No page-width overflow; CTA remains visible. Selection summary and current-plan interactions passed.
- Screenshots in `docs/design-previews/paywall` are React Native Web component fixtures, not native device captures. The fixture adapts safe areas and motion, and mocks account data. Expo Go on-device safe areas, screen-reader output and swipe feel still need a phone check.

## Native image fix

The previous artwork used `StyleSheet.absoluteFill` without explicit width/height. React Native 0.88's `Image.ios.js` prepends the bundled asset width and height (1448×1086), then applies the supplied style. Absolute positioning did not override those dimensions, so native images could be enlarged and clipped inside their card even when the browser fixture looked right.

`PlanCardCarousel` now gives the Image explicit numeric display width and height at the source's 4:3 ratio with `resizeMode="contain"`. The complete scene fits, including after a width/orientation change. Images still use static bundled `require` sources; no hardcoded development URI is shipped. A failed load reserves the same frame and offers Reload image; plan selection and benefits remain usable. Brand rollback switches still apply.

Live checks fetched all three PNGs using the Expo Go hostname and React Native asset URL format. Every response was HTTP 200, image/png, and byte-identical to its bundled source. The iOS bundle contains the new component and explicit dimensions. Results are in `docs/design-previews/paywall/focused-live-assets.json`; focused component screenshots/results have a `focused-` prefix. The standard React Native image resolution/size behavior was checked against the installed SDK and [React Native Image documentation](https://reactnative.dev/docs/image). This verifies serving and layout logic; a physical phone screenshot has not been captured.

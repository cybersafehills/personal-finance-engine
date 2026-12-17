# Native focused-card paywall

Implemented on `/plan-billing` in the unified mobile preview. Open More → Settings → Explore plans (or Settings → Plan & billing). Close returns to the preceding screen. The existing current-plan read remains available under Your plan.

## Published catalog

Prices revised 8 December 2026. `marketing/src/data/plans.ts` is the one source; the website and the app read it. Metro watches only that framework-free data directory alongside the existing web/shared financial contracts. No sibling dependency trees are exposed.

| Plan | Weekly RWF | Monthly RWF | Yearly RWF |
| --- | ---: | ---: | ---: |
| Personal | 1,000 | 4,000 | 40,000 |
| VIP | 1,500 | 6,000 | 60,000 |
| Business | not offered | 15,000 | 150,000 |

Yearly is ten monthly payments (two months saved). Monthly is selected first. The choice is kept between Personal and VIP; moving to Business while Weekly is selected switches it to Monthly, and Business shows no weekly card. With large text the choices stack one per row.

No invented reviews, trial, restore action, discount, automatic renewal or cancellation promise was added. Billing details and privacy open the actual published destinations.

## Interaction and artwork

Three original Fold illustrations were generated from the existing guide reference: writing a ledger, watering plants, and organizing folders. The original brand assets are untouched. Static local PNGs are bundled under `oneledger-mobile/assets/paywall`. These are activity scenes, not rigged character animations.

The approved focused-card design uses a deep green canvas, a monthly/yearly toggle above self-contained plan cards, and a selected-plan summary with the amber action at the bottom of the scroll content. Swipe the snapping carousel, use Previous/Next, or tap a named pagination control. The scene, benefits, prices and selection summary follow the same selected plan. Programmatic carousel movement does not feed back as a user selection. OS Reduce Motion and the existing brand motion/Fold rollback switches are respected. Failed or disabled artwork has a decorative fallback; the named selectors still work.

One bounded vertical scroller contains the cards, comparison, selected price, action and legal links. The header remains at the top; the horizontal deck has an explicit measured height and does not consume the parent scroll area. Touch targets are at least 44 points. Monthly/yearly cards announce the full price and billing period.

## Gateway boundary

Continue opens a native selection summary; Payments coming soon is disabled. No charge, API mutation, purchase restoration, subscription creation or entitlement grant occurs. Existing workspace entitlements (`free`, `personal_plus`, `household`, `business`) are displayed independently; the commercial catalog is not silently mapped to these older tiers. The reading used for limits (Personal Plus = Personal, Household = VIP) lives in `features/plan/policy.ts`; allowances and the typed refusal are in `docs/plan-limits.md` and stay off until the owner switches them on. A refusal in the app shows its Plan & billing pointer only while `plansVisible()` is true. Records, export and security are unaffected.

Once the gateway contract arrives, replace the local selection summary with a server-authoritative quote and checkout using the selected commercial plan and interval. Confirm taxes/fees, actual renewal/cancellation/refund terms, verified payment callbacks and entitlement mapping before enabling purchase. Do not infer success from opening checkout.

## Verification

- Full mobile suite: 214 suites / 1,978 tests passed, including 13 focused paywall/carousel tests. Explicit artwork dimensions, responsive sizing, failed-image retry, card navigation, yearly totals and disabled checkout are covered.
- TypeScript and Expo lint passed.
- iOS, Android and web JavaScript exports passed; no native binary was built.
- Browser rendering of the actual RN components with fictional Space/current-plan data: 24 plan/theme/viewport combinations at 375×667, 390×844, 430×932 and 768×1024. No page-width overflow; CTA remains visible. Selection summary and current-plan interactions passed.
- Screenshots in `docs/design-previews/paywall` are React Native Web component fixtures, not native device captures. The fixture adapts safe areas and motion, and mocks account data. Expo Go on-device safe areas, screen-reader output and swipe feel still need a phone check.

## Native image fix

The previous artwork used `StyleSheet.absoluteFill` without explicit width/height. React Native 0.88's `Image.ios.js` prepends the bundled asset width and height (1448×1086), then applies the supplied style. Absolute positioning did not override those dimensions, so native images could be enlarged and clipped inside their card even when the browser fixture looked right.

`PlanCardCarousel` now gives the Image explicit numeric display width and height at the source's 4:3 ratio with `resizeMode="contain"`. The complete scene fits, including after a width/orientation change. Images still use static bundled `require` sources; no hardcoded development URI is shipped. A failed load reserves the same frame and offers Reload image; plan selection and benefits remain usable. Brand rollback switches still apply.

Live checks fetched all three PNGs using the Expo Go hostname and React Native asset URL format. Every response was HTTP 200, image/png, and byte-identical to its bundled source. The iOS bundle contains the new component and explicit dimensions. Results are in `docs/design-previews/paywall/focused-live-assets.json`; focused component screenshots/results have a `focused-` prefix. The standard React Native image resolution/size behavior was checked against the installed SDK and [React Native Image documentation](https://reactnative.dev/docs/image). This verifies serving and layout logic; a physical phone screenshot has not been captured.

The three scenes have since been re-encoded from 1448×1086 PNG (about 2 MB each) to 960×720 JPEG (under 150 KB each) to load faster in Expo Go and shrink the app. The live-check results above describe the earlier PNG files.

## Expo Go status-bar, route and scroll repair

Removed `Stack.Screen`'s native `statusBarStyle` option after it triggered RNScreenWindowTraits' UIViewControllerBasedStatusBarAppearance assertion in Expo Go. The page now uses the SDK 58 `expo-status-bar` component, which is included in Expo Go, without changing Info.plist or requiring a native rebuild.

The previous paywall route `/(app)/plan` collided with `/(app)/(tabs)/plan` (the budgeting tab). The paywall now has the unique `/plan-billing` route; both Settings entry points and the registered stack screen were updated. Budget navigation and guides retain `/plan`. Both global navigation overlays return null on `/plan-billing`, including the floating Pay launcher. They restore when returning to More.

The horizontal deck now has a bounded height derived from the tallest measured card, including larger text and changes in width. Its flex growth/shrink are disabled. All main page content, including the footer and comparison, belongs to the single vertical scroller. Nested scrolling is enabled, with directional locking for the horizontal deck.

Verification covers navigation-overlay removal/restoration, Settings destinations, the absence of native-stack status-bar overrides, the complete footer being inside the scroller, and growing card measurements. Browser component checks reached the Privacy link and continuation button, expanded the comparison and returned from its modal across four portrait/landscape dimensions in both themes. Status-bar behavior itself requires a phone check; the browser fixture stubs it. The fresh Expo bundle has the unique route and lacks the crashing override. Reload JS after the Metro cache restart to discard the old native screen options.

## Pinned Continue and complete scene (latest layout)

Continue and the selected total are now in a dedicated nonshrinking action bar outside the vertical scroller. The plan details, comparison and legal links remain scrollable above it. The shorter heading and smaller art frame leave more room on phones. The full PNG scene is fitted with contain inside an explicitly bounded frame (20% of viewport height, bounded by the original ratio and a minimum of 128 points), so the artwork is never stretched or cropped to fill a shorter box. The side margins are intentional to preserve the full illustration.

The latest checks assert that the action lives outside the scroller, that all three PNGs decode, the shortened frame uses contain, and Continue remains on screen across the 24 plan/theme/viewport cases. New screenshots and results have a `pinned-` prefix. All native status-bar and unique-route fixes remain in place.

## Update 15 December 2026: App Store prices

The table above is the RWF reference catalogue (website and console). **On iPhone the paywall shows only the price the App Store returns** (`displayPrice`, in the storefront's currency; Rwanda's is USD). No RWF amount, no link to the web price list and no "checkout coming soon" text remain in the iOS screens. A product the App Store did not return shows "Not available" and its button is disabled. The trial is offered only when StoreKit says this Apple Account is still eligible. See `docs/billing/storekit-client.md`.

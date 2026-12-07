# More and Settings reference refresh

2026-12-04, `codex/unified-mobile-preview`. The first three supplied screenshots show the previous OneLedger menu. The last four show the requested visual reference. The supplied screenshots drive this implementation; the local skill search did not return a suitable native grouped-settings pattern.

## Implemented visual language

- Local cool neutral canvas on More and Settings; the rest of OneLedger retains its green/cream canvas.
- Large 28pt rounded surfaces with quiet shadows and no visible card outline.
- Uppercase section headings inside each grouped surface, inset hairlines beginning at the text column, roomier 66pt-minimum rows, 17pt regular labels, readable secondary descriptions and chevrons.
- Pastel icon tiles with restrained teal, blue, violet, amber, slate and destructive red pairings; the existing Feather family is retained. Other screens keep their existing gradient IconTile.
- Larger photo-preserving profile card; Settings shows the account email beneath the name, More shows the Space.
- Existing automatic-tracking status card gets the matching rounder shape; status derivation, permissions, setup and routing remain unchanged.
- Rounded search surface; search and feature flags remain unchanged.
- Settings plan-discovery hero follows the reference's badge/title/mascot/benefits/action hierarchy, using OneLedger forest, the approved Fold guide and the requested tracking orange. It opens the existing read-only plan comparison, not a purchase flow. No subscription status, price, renewal promise or upgrade availability is invented. Fold's existing display flag and image fallback remain respected.
- Current appearance/App lock values beneath their labels and exposed as accessible values; other descriptions explain the destinations.
- Support entry reuses the existing Guides & help route. Sign out is grouped under Account; account deletion remains isolated and still requires both existing confirmations.
- Actual app-version footer replaces the stale development-preview label. Centered orange Pay and navigation structure remain unchanged.

Secondary text stays darker than the reference's light grey where needed for readability. Generated light/dark tokens and contrast tests cover the new text and icon pairs. Safe-area and bottom-dock clearance remain the existing Screen behavior. Financial data, providers, auth, session startup, saved drafts, onboarding and offline storage were not changed.

## Reference behaviors worth adding separately

1. **Inline switches for simple preferences.** Good candidates are notification categories and a future weekly-review preference. Persist the choice, show save failure, and roll back on failure. Keep permissions, biometric enrollment and tracking setup behind their existing setup screens rather than pretending a switch grants access.
2. **Copyable support account ID.** Show only the signed-in user's support identifier, with a Copy action and confirmation; never include a credential or token.
3. **Support & legal destinations.** Add Feedback, Privacy Notice and Terms once their maintained public destinations and support intake are confirmed. Current Privacy remains the existing control screen, not a mislabeled legal page.
4. **Contextual plan presentation.** The existing plan API can supply current-plan/trial details. Add them only with loading/error handling and server-confirmed entitlements; purchase flows require their own product and store implementation.
5. **Notification review schedule.** The reference's planning-time picker could map to a configurable financial-review/reminder time, with timezone, permissions and explicit opt-in. Do not copy calendar/task controls that the finance app does not support.

Not added: fake calendar connections, planner controls, AI coach features, a replacement mascot, nonfunctional rating links or a purchase/upgrade button.

## Visual evidence and limits

Local React Native Web fixtures render the actual More, Settings, menu groups, row, profile, plan-card and icon components with fictional profile/Space data and mocked session/config/navigation. Safe-area Screen wrapper, native motion, font loading and native asset APIs are adapted for the fixture. These are component-review captures, not phone screenshots or authenticated live-backend tests. No supplied personal screenshot is copied into the repository.

Native review on the existing Expo Go preview is still needed for status/back bars, Dynamic Type, scroll/dock clearance, physical touch targets and sheet presentation. Test the new menu in both appearances, use search, open a few destinations, and cancel the sign-out/delete dialogs without modifying real data.

## Executed validation

- TypeScript and lint passed.
- Full regression suite: **210 suites / 1,947 tests passed**.
- Android, iOS and web production JavaScript exports passed (`dist/menu-refresh`); these are not signed native builds.
- New light/dark menu text and pastel-icon contrast checks passed.
- Sixteen component-fixture scenarios passed at widths 375, 390, 430 and 768, in both themes: no horizontal overflow; search, plan/help routing and cancel-only sign-out/delete dialogs worked.
- Captures and scenario results: `menu-settings-review/`. They use fictional data and the documented fixture adapters, not a live customer session.
- Generated token drift and whitespace checks passed.

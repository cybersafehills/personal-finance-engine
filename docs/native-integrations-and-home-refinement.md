# Native Integrations and Home refinements

2026-12-04, unified mobile preview (`codex/unified-mobile-preview`, port 8081).

## Photo-only Home header and compact account type

Removed the visible name/Space banner from the fixed Home toolbar. Kept the genuine profile photo, profile action, search and notification actions. Profile data still supplies the avatar fallback when no photo is available.

Moved the existing Space picker into the green balance card as a compact Personal/Household/Organization control beside the amount. It derives the type from the current Space kind and retains the existing membership list, selection handler and accessibility label/value. Only the visible wallet registers the Space-switcher guide. Card padding, amount line height, status, Pay/Request actions, balance hiding, currency formatting and wallet selection remain existing behavior.

The picker visually occupies 40pt, matching the existing amount line, with expanded touch area. A horizontal row shares the original amount line instead of adding a new vertical row. Actual component fixtures measured identical before/after card heights at widths 375, 390 and 430 in both themes: **181px before and after**. These fixtures use fictional data and adapted React Native Web wrappers; physical-device Dynamic Type remains a manual check.

## Stronger More / Settings typography

Light-mode primary text is #111111 and secondary text #242424. Primary row labels, group headings and profile names use semibold Geist; descriptions remain regular for hierarchy. Dark mode retains light readable text. Destructive labels and coloured icon semantics remain distinct. The generated theme source remains `design-system/oneledger-brand-accent.json`.

## Native Integrations design and implementation

Settings → Integrations now routes to `/integrations` inside Expo Router instead of opening the website. The existing capability gate remains in place.

The page includes:

1. Current Space and actual active-financial-account count; unavailable reads are labelled, not shown as zero.
2. Existing live Automatic Tracking status and its native setup/status route.
3. Native CSV statement import and financial-account management.
4. A preview of financial accounts with provider/currency and the main-account indicator. These are account records, not invented live-bank connections.
5. Native Statements and Reports routes, respecting statement feature availability.
6. Real device-sync status and the existing native sync details screen.
7. Explicitly confirmed account-data export through the existing authenticated export API and native save/share helper. The confirmation explains that the file includes full personal/financial records across the account, regardless of on-screen masks. Busy guards prevent duplicates; cancellation/failure is reported honestly. A user/Space-keyed component discards pending results when its originating view is left.

Uses the existing feature-config read and `loadAccounts(workspaceId)` with its authenticated, explicitly Space-filtered query. Account reads do not run when integration availability is disabled/unknown. No schema, RLS policy, identity, provider activation, credential or financial calculation changed. References reviewed: [Supabase changelog](https://supabase.com/changelog.md), [RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security).

Loading, disabled, read-error/retry, partial account-read failure, background refresh failure, empty accounts, disabled statements and export error/cancellation states are supported. Old Space results cannot be presented as a new Space because the existing scoped query hook is reused.

Cloud-storage, spreadsheet/workbook synchronization and developer-connector configuration are **not ported** to this native page. Their availability is described honestly; no fake service connections or browser-based substitute are added to this page. The separate existing Developer platform settings item is outside this request and remains web-based.

## Validation and evidence

- TypeScript and lint passed.
- Full Jest suite: **212 suites / 1,958 tests passed**.
- New tests cover capability gating before account reads, explicit Space arguments, archived-account filtering, unknown versus empty account state, native routing, retry, export confirmation/cancellation, server refusal and ignoring pending exports after a Space switch.
- Existing Home tests now verify profile-only toolbar actions and Space switching from inside the wallet card.
- Production Android, iOS and web JavaScript exports passed (`dist/native-integrations`); these are not signed native builds.
- Twelve fixture scenarios passed across three phone widths and both themes, including equal before/after card heights and no Integrations horizontal overflow. Evidence: `native-integrations-review/`.
- Fixtures use fictional data and mocked authentication/config/account/export dependencies; they do not execute live exports or real financial transactions. Full live-backend native-device end-to-end walkthrough remains for a test account.

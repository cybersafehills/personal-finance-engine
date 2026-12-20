# UI fixes, December 2026: USSD logos, row layout, filters

Scope: `oneledger-mobile`. Verified with jest, `tsc` and `expo lint`; nothing here has been seen on a device (see the last section).

## 1. Why no provider logo shows (root cause)

There was never a provider-logo mechanism for USSD. Evidence:

- `git log --all -S"logo_url"`, `-S"logoUrl"` and `--grep=logo` across every branch find only the partner-offers work (`b97a794`, "partner brand look-and-feel"). Nothing touches `features/ussd`, `features/pay` or `web/lib/ussd`.
- `service_providers` (`supabase/migrations/20260906000000_phase_m_ussd_directory.sql`) has no logo, icon or image column. The seed (`...000100_phase_m_ussd_seed.sql`) and later provider migrations add none.
- `getDirectorySnapshot` selects `provider:service_providers!inner(display_name, slug)` only, so the API could not return a logo.
- `web/app/api/mobile/**` has no USSD or directory route that returns an image, and the web directory (`web/app/pay/ussd`) renders text only.
- The only logo system that exists belongs to advertisers: `partner_brand_creatives` (`advertisers.logo_path`, public bucket `partner-creatives`), shown by `features/partners/OfferVisuals.tsx` (`BrandMark`). The "logos next to USSD codes" feature described by the owner was most likely this advertiser work being remembered as the USSD feature, or a branch that was never pushed. No other branch contains it.

The mobile app also has `assets/payees/*` (drawn people and shops) and the people stickers; neither is a provider brand.

> **Superseded, 15 December 2026.** The logo system described in this section was replaced by #448
> (`src/components/brand/ProviderLogo.tsx`, `web/shared/institutions.ts`). Its migration was never
> deployed and has been removed. The row, filter and form changes below still apply.

## 2. What was built

- `src/features/ussd/provider-logos.ts`: three layers, first match wins: `BUNDLED_PROVIDER_LOGOS` (files in the app, keyed by provider slug, currently empty), `service_providers.logo_path` in the public `provider-logos` bucket, then the monogram. A path must match `^[a-z0-9][a-z0-9-]{0,62}\.(png|jpg|webp)$` and is only ever resolved inside this project's own Supabase Storage, so a data row cannot make the app load an arbitrary third-party host (same convention as `partner-creatives`). The read is a separate query that never throws: if the column or migration is not deployed yet, the directory still loads and shows monograms.
- `src/features/ussd/ProviderLogo.tsx`: logo on a white tile, or a deterministic brand-coloured monogram tile (two letters, colour from the slug), shown while the image loads, when there is no logo, and when the image fails. Never blank, never broken.
- `supabase/migrations/20270311000300_service_provider_logos.sql` (new, after 20270308000000): adds `service_providers.logo_path` and a public-read, service-role-write `provider-logos` bucket. This is the only migration and it is needed because no column existed.
- Wired into: every directory row (all sections: favourites, recently used, frequently used, all), the code page header, and the provider picker rows. Pay launcher and the pay forms show service categories and accounts, not providers; no provider or USSD service is displayed there, so there was nothing to wire (`ServiceTiles`, `PayLauncher`, `pay-new` use category icons and account names). Saved codes are the person's own text codes with no provider.

### What the owner must supply or deploy

1. Deploy migration `20270311000300_service_provider_logos.sql`.
2. Logo files, at most 512 KB, png/jpg/webp, lowercase hyphenated names (`mtn-rwanda.png`). Either:
   - upload to the Supabase Storage bucket `provider-logos`, then `update public.service_providers set logo_path = 'mtn-rwanda.png' where slug = 'mtn-rwanda';` (works without an app release), or
   - bundle them: put files in `oneledger-mobile/assets/providers/<slug>.png` and add `"<slug>": require("../../../assets/providers/<slug>.png")` to `BUNDLED_PROVIDER_LOGOS` in `provider-logos.ts` (needs an app build).
3. Make sure you have the right to use each company's mark. No real marks were created, bundled or fetched here.
4. Env: `EXPO_PUBLIC_SUPABASE_URL` must be set in the build (already required by the app).

## 3. Screens: before and after

| Screen | Before | After |
| --- | --- | --- |
| USSD directory rows (`features/ussd/UssdRow.tsx`) | Text only, one grey line `*182*1*2*{receiver}*{amount}# · MTN Rwanda · Mobile Money`, raw `{placeholders}`, 36pt star | Logo tile, name (2 lines max), provider line, monospace code chip with `‹receiver›` / `‹amount›` tokens, category badge, 44x52 star, 80pt minimum height |
| USSD directory filters (`ussd/index.tsx`) | Clipped category row, 20-pill wrapping Provider cloud, loose "Request a missing service" link between filters and results | One card: search, a Category selector and a Provider selector (searchable sheet with logos, active badge, Reset), result count, "Clear filters" empty state; "Arrange favourites" stays above results, "Request a missing service" moved under the list; skeleton while loading |
| USSD code page (`ussd/[slug].tsx`) | No logo; template shown with `{placeholders}`; heading and star cramped | 56pt logo, name, provider, category badge, 44pt star; friendly template tokens; a line stating that the phone's dialer opens and the person approves there; spoken label reads "receiver" and "amount" |
| Add a transaction | 11 pills in a ragged cloud, two unrelated highlights, Direction orphan pill, floating Pay button over the "Who or what" field | "What happened" is one selector, Direction a segmented control, "When" a segmented control, account a segmented control (up to 3) or selector; the floating Pay button is hidden on this form |
| Insights, Forecast, People, Bills, Request new, Recipients | Wrapping chip clouds | `FilterBar` (one non-wrapping scrolling row, required or with All) and `SegmentedControl` for 2-3 exclusive choices |
| Native header on pushed screens | White header over a cream page (visible band) | Header uses the page background (several screens already did this individually) |
| 11 list screens | Plain "Loading…" text | `SkeletonRows` (same accessible label) |

Shared components in `src/components/ds`: `FilterBar` (<= 6 options inline, otherwise a `SelectField`), `SelectField` (button with active badge, searchable bottom sheet, Reset), `SegmentedControl`. Tests: `components/ds/__tests__/filters.test.tsx`.

## 4. Tapping a code (C)

`UssdRow` is the single opener (`openUssdCode`) used by search results, favourites, recents and frequent; a jest test presses the same code from the favourites and the all-services sections and asserts the same `{ pathname: "/ussd/[slug]", params: { slug } }`. The Pay launcher opens `/ussd` with `category` and `title` params; a test asserts the directory opens already filtered and the filter shows as active. The code page already built the pay form from the template's parameters (templated code: fields, then "Dial this code"; plain menu code: ready to dial) and keeps the ADR 0001 behaviour: only the person's tap opens the dialer, nothing is verified or settled by OneLedger. `features/pay/launcher.ts` was not touched.

## 5. Tests changed because the UI legitimately changed

- `ussd-directory.test.tsx`: category and provider filters now go through the selector sheet; the template accessibility label reads "receiver" / "amount" instead of braces.
- `add-transaction.test.tsx`: the type is chosen in the selector sheet.
- `request-new.test.tsx`, `recipients.test.tsx`: segmented choices are `radio`, not `button`. In `request-new` the destination options are now "Phone number" / "Merchant" so they do not duplicate the field label.

## 6. Prioritised findings

Fixed: provider logos (P0 for the owner), USSD row layout and raw placeholders, filter clouds (USSD, add-transaction, insights, forecast, people, bills, request-new, recipients), floating Pay button over form fields (`FORM_PATHS` in `NavigationChrome.tsx`), header band, loading placeholders, 36pt star and chip hit targets.

Reviewed, no change needed: secondary text contrast (`textMuted` #484850 on #faf7ef is above 8:1, dark mode also high); the shared `Chip` is already 44pt through hit slop.

Follow-up done (2026-12-15): Transactions period is one switch inside the Filters panel (active filters show as one short line when it is closed); import-statement account and column pickers are selectors, short choices are switches; accounts Type is a selector and Currency a switch; account-sharing Household is a selector and access mode a switch; budget Currency is a switch and Income frequency a selector. Rule everywhere: two or three short choices = SegmentedControl, anything longer = SelectField, never a wrapping chip cloud. Pay new now shows provider tiles on the paying account, in the account list and beside the detected network (MTN or Airtel number, merchant code = MTN); the phone-or-bank question is two buttons. Still open: RTL audit, font-scale tests with real text measurement.

## 7. Not verifiable without a device

Visual layout at 130-200% font scale, the bottom-sheet motion and keyboard behaviour in `SelectField`, remote logo loading from Storage, header colour on iOS large-title screens, and the dark-mode look of the monogram tiles.

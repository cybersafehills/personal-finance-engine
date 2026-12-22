# Languages in the mobile app

English (`en`) and French (`fr`) are live; Kinyarwanda (`rw`) is prepared but not offered.

- **Words** live in `messages/en.ts` (the source), `messages/fr.ts` and `messages/rw.ts`, plus one
  file per app area in `areas/` (activity, insights, pay, planning, connect, account, spaces,
  growth, recurring), each holding its English and French side by side. French must have every English
  key, or `tsc` fails. Kinyarwanda may leave keys out; they show in English.
- **Numbers and dates** go through `lib/money.ts` and `lib/kigali-time.ts`, which follow the
  language ("12 500 RWF", "20 août"). Typed amounts go through
  `lib/amount-input.ts`, which reads "12,50" and "12.50" the same way in every language.
- **Screens** call `useMessages()` and redraw when the language changes. Plain functions
  (services, validation) call `getMessages()` when they build a message.
- **Which language**: the phone's language at first (as `Intl` reports it; on iOS this may
  stay English until the app declares French among its iOS localizations, for example with
  Expo's `locales` config; app.json must not set `ios.infoPlist` by hand — unverified), then the one chosen on this phone
  (stored as `ol.locale.v1`), then the account's saved language once setup has saved it.
  Choosing a language on the first welcome screen or in setup applies it at once. After
  that it is changed in Settings → Language (which opens Regional preferences) and saved to
  the account.

## Covered today

The whole app, including the onboarding journey, settings and the account emails (the six
Supabase Auth templates pick French from `user_metadata.locale`). Guide anchors and other ids
stay English. Server sentences are translated by code or by their exact known English text;
anything unrecognised is shown as sent.

The plan and credits words (plans screen and sheets, trial screens and Home trial card, plan
preview card, App Store purchase messages, Credits, Buy credits, Lender summary, AI assessment,
statement price line) are in the `paid` block of `messages/`. Codes from the server (credit
origins, ledger entry types, services, quote funding, purchase refusals) are named there. Still
English: refusal sentences the
server writes (credit and plan-intent refusals), ledger notes and the AI assessment's own text.

Still English, on purpose or because the server writes it:
- Legal document bodies (privacy policy, terms); their screen chrome is French.
- Plan and product names (Personal, Personal Plus, Business, Save On, Express, eKash, MoMo).
- Server-written text: notification titles and bodies, insight and intelligence summaries,
  report date labels and alerts, bill findings, statement coverage and warnings, Save On fee
  source and validation sentences, USSD directory services (from `_en` columns), offer
  headlines, support replies, sharing safety sentences.
- Labels iOS writes itself (the back button, busy and switch states) follow the phone's language
  for the languages in `ios.infoPlist.CFBundleLocalizations` (en, fr), from the next native build.
- Native permission prompts: `locales/fr.json` (Expo `locales`), from the next native build.
- Shortcuts: need a native build. The French
  names of Apple Shortcuts and Android settings controls in the connect guides are best guesses.
- Development-only screens (motion lab).

All French needs a native speaker's review before release.

## Turning on Kinyarwanda

1. Fill `messages/rw.ts` with reviewed translations.
2. Add `"rw"` to `PICKER_LOCALES` in `locales.ts`.
3. Add a migration so `save_onboarding_profile` and `save_onboarding_preferences` accept
   `'rw'` (today they accept only `'en'` and `'fr'`).
4. Do the same for the web app's language list.

French needs a native speaker's review before it goes to users.

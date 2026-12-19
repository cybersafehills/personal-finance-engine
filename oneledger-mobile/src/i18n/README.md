# Languages in the mobile app

English (`en`) and French (`fr`) are live; Kinyarwanda (`rw`) is prepared but not offered.

- **Words** live in `messages/en.ts` (the source), `messages/fr.ts` and `messages/rw.ts`.
  French must have every English key, or `tsc` fails. Kinyarwanda may leave keys out; they
  show in English.
- **Screens** call `useMessages()` and redraw when the language changes. Plain functions
  (services, validation) call `getMessages()` when they build a message.
- **Which language**: the phone's language at first (as `Intl` reports it; on iOS this may
  stay English until the app declares French among its iOS localizations, for example with
  Expo's `locales` config; app.json must not set `ios.infoPlist` by hand — unverified), then the one chosen on this phone
  (stored as `ol.locale.v1`), then the account's saved language once setup has saved it.
  Choosing a language on the first welcome screen, in setup or in Regional preferences
  applies it at once.

## Covered today

The onboarding journey (welcome, questions, sign-up, email code, setup, camp, plans),
sign-in and its two-step code screen, and the messages they show.

Also covered (block `paid` in the catalogs, kept apart for merges): the plans screen and its
sheets, the trial screens and Home trial card, the plan preview card, App Store purchase
messages, Credits, Buy credits, the Lender summary, the AI assessment, the statement price
line and their More entries. Codes from the server (credit origins, ledger entry types,
services, quote funding, purchase refusals) are named from the catalog. Still English there:
the shared `failureForStatus` / `failureForOutcome` sentences, refusal sentences the server
writes (credit and plan-intent refusals), ledger notes, and the AI assessment's own text. The rest of the app is still English and moves over
section by section: add a section to `en.ts`, translate it in `fr.ts`, switch the screens.

Not yet translated: text that comes from the server (for example the plan recommendation
reason and server error sentences we don't recognise), plan names, the company line, the
sign-up email, and the plain fallback screens used only when the journey flags are off
(`get-started.tsx`, the plain `sign-up.tsx` and `verify-email.tsx`, `WelcomePages`).

## Turning on Kinyarwanda

1. Fill `messages/rw.ts` with reviewed translations.
2. Add `"rw"` to `PICKER_LOCALES` in `locales.ts`.
3. Add a migration so `save_onboarding_profile` and `save_onboarding_preferences` accept
   `'rw'` (today they accept only `'en'` and `'fr'`).
4. Do the same for the web app's language list.

French needs a native speaker's review before it goes to users.

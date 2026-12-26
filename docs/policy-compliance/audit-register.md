# OneLedger policy and product compliance: audit and register

Audit date: **14 December 2026**. Commit examined: `99d18c22` (main).
Status labels: **LIVE** (verified in the deployed product), **RC** (verified in
source at this commit; no iOS build artifact was examined), **DISABLED**,
**PLANNED**, **UNVERIFIED**.

## 1. Releases and evidence

| Surface | What was examined | Status |
|---|---|---|
| Web app (`app.oneledger.me`, `api.oneledger.me`) | Vercel project `web`, production deployment `dpl_9UeHRZeiK78kpNgLQxSoyy3FWhq8`, commit `99d18c22` | LIVE |
| Marketing (`www.oneledger.me`) | Vercel `oneledger-marketing`, `dpl_Hv5VyaEoJfm7moqoWZzcyGVVnEfW`, commit `24315ad37` (older than main) | LIVE (older source) |
| Owner console (`platform.oneledger.me`) | Vercel `oneledger-platform`, `dpl_7drXRxRoxJXcs4qWPUWsvYmvSLTL` | **Not audited** |
| iOS `me.oneledger.app` | `oneledger-mobile` v2.0.0, build 1. No EAS build list, archive or privacy manifest was examined | RC only |
| Android `me.oneledger.companion` | Same source, versionCode 10, `modules/oneledger-capture` | RC only |
| Database | Supabase, region `eu-west-2` (London). Scheduled job names and the partner delivery switch read from production; no customer records read | LIVE (configuration) |
| Web hosting | Vercel region `lhr1` (London), `web/vercel.json` | LIVE |

Public URLs, checked signed out on 14 December 2026:

| URL | Result |
|---|---|
| `https://app.oneledger.me/legal/privacy` | 200, "Last updated: 15 November 2026" |
| `https://app.oneledger.me/legal/android-privacy` | 200 |
| `https://app.oneledger.me/legal/terms` | **404** |
| `https://app.oneledger.me/settings/privacy/data` | 307 to sign-in |

## 2. Discrepancy register

Priority: **P0** blocks release or breaks a public promise, **P1** must be
resolved before submission, **P2** follow up.

| # | P | Observed | Expected | Evidence | Action | Acceptance test |
|---|---|---|---|---|---|---|
| D1 | P0 | Production has **no scheduled job** that erases accounts. A deletion request is recorded and never carried out | Erasure runs after the 30-day window | `cron.job` in production lists 12 jobs, none calls `process-account-deletions`. `ACCOUNT_DELETION_ENABLED` and `..._EXECUTE_ENABLED` exist; values not read (**UNVERIFIED**) | **Approval needed**: run `supabase/scheduling/activate_account_deletions.sql` and confirm both flags | `cron.job` shows `account-deletion-tick`; a disposable account is erased after its window |
| D2 | P0 | Erasure deletes database rows only. Uploaded files (avatar, bill documents, statements, reports, imports, exports, workbooks) stay in storage | Files are removed with the account | `execute_account_deletion` (latest body in `20270131000000`) has no storage handling | **Fixed in branch** (`20270304000000_account_erasure_files.sql`, cron route) | Harness "Erasure files" checks; `storage_purge_test.ts` |
| D3 | P0 | Published policy covers only the mobile app, and says the app requests no contacts or photos | Policy matches behaviour and covers web | `expo-contacts` requests `READ_CONTACTS` on Android; `expo-image-picker` uploads a profile photo | **Fixed in branch** (rewritten policy) | Legal review, then publish |
| D4 | P0 | Policy says no analytics and no advertising, without qualification. Sponsored partner offers are **switched on** in production; first-party usage events exist | Both disclosed | `partner_delivery.enabled = true`, 1 approved offer; `growth_events`, `service_recent_usage` | **Fixed in branch** (policy) | Legal review |
| D5 | P1 | No privacy policy link on mobile sign-up, mobile settings, web sign-up or web sign-in. Only the paywall linked it | Link inside the app (Apple 5.1.1(i), Play User Data) | Source search | **Fixed in branch** | Open each screen and follow the link |
| D6 | P1 | No Terms of Service anywhere | Terms link in app and metadata once subscriptions are sold (Apple subscriptions page) | `/legal/terms` 404 | **Update 16 December: page built in #455, live only after the web deploy; open legal points in `docs/billing/owner-decisions.md`.** Draft in `drafts/terms-of-service.md`. **Legal approval needed** before it gets a route | n/a until approved |
| D7 | P1 | No public page explaining account deletion for people without the app | Public web resource (Google Play account deletion) | Only the signed-in page exists | **Fixed in branch**: `/legal/privacy-choices` | Opens signed out |
| D8 | P1 | Web says the export holds "everything OneLedger holds for you". It omits bills, statements, support records, usage events and files, and caps transactions at 10,000 | Accurate wording | `web/lib/account-data.ts` | **Wording fixed**. Widening the export is P2 | Read the page |
| D9 | P1 | "AI commentary" opt-in does not say figures go to an outside AI provider | Disclose third-party AI and get permission (Apple 5.1.2(i)) | `web/lib/ai/report-commentary.ts`; `ANTHROPIC_API_KEY`, `AI_PROVIDER` set in production | **Web wording fixed.** The mobile app has no AI commentary toggle (it only displays commentary turned on from the web). Bill extraction sends the whole document: `BILLS_ENABLED` value **UNVERIFIED** | Read the web toggle; confirm the provider |
| D10 | P1 | `privacy@oneledger.me` may not reach a person: the domain's mail goes to the Amazon SES inbound host used for statement import | A monitored privacy mailbox | `dig MX oneledger.me` = `inbound-smtp.eu-west-1.amazonaws.com` | **Fixed in branch**: the published address is now `privacy@cybersafehills.com` (domain mail is on Zoho). The owner confirms the company already uses this mailbox | Owner confirmation |
| D11 | P1 | Paywall shows RWF prices and "Payments coming soon" with no purchase possible. Apple rejects placeholder or incomplete purchase flows (2.1) | Either working in-app purchase or no paywall | `features/plan/billing.ts` was a stub; since #455 it sells through StoreKit when the server allows it | **Fixed in working tree** (`features/plan/visibility.ts`): plans and prices are hidden until `billingAvailable()` is true | `plans-hidden.test.tsx`; check on a device |
| D12 | P1 | Full mobile-money message text is stored with no retention limit | A stated, enforced retention period | `momo_messages.raw_message`, `raw_financial_events.raw_payload`; no purge job | Policy states "until account deletion". **Owner decision** on a shorter period | n/a |
| D13 | P1 | Rwanda Law 058/2021: registration (Art. 29) and authorisation to store personal data outside Rwanda (Art. 50) | Certificates held, or data kept in Rwanda | Data is in London | **Legal review**. No certificate evidence in the repository | Certificate numbers on file |
| D14 | P2 | Developer API log purge job is not scheduled | Logs purged if the API is on | `web/app/api/cron/purge-api-logs`; not in `cron.job` | Schedule before enabling the developer API | Job present |
| D15 | P2 | Statements a person created in a shared Space keep existing, unattributed, after their account is erased | Decide keep or delete | `created_by ... on delete set null` | **Owner decision** | n/a |
| D16 | P2 | Support records (`console_support_tickets`, `support_*`) survive erasure with the link to the user removed. `account_deletion_log` keeps the free-text reason | Stated retention, or delete | Migrations | Stated in policy. WhatsApp support is **DISABLED** (built dark) | Owner sets a period |
| D17 | P2 | iOS `app.json` declares no app-level privacy manifest | Archive's aggregated manifest covers required-reason APIs | `app.json` | Check on the first archive | Xcode privacy report |
| D18 | P2 | Android notification capture: Play requires an in-app prominent disclosure and consent before access | Disclosure with "I agree, continue" and "Not now" is shown before access is enabled and states what is read, sent and kept | `src/app/(app)/connect.tsx` (`Disclosure`) | **RC, in source.** Add a Privacy Policy link there if Play review asks; device screenshot not taken | Screenshot of the disclosure |
| D19 | P2 | Marketing footer and `/your-data` describe the policy as mobile-only | Matches new policy | `marketing/src` | **Fixed in branch** (marketing deploys separately) | Read the live page |

Not found, and checked: third-party analytics, crash or advertising SDKs in the
mobile dependencies (**update 26 December 2026:** Sentry was added for error reports and is OFF until a
build sets its address, see `docs/error-reports.md`; PostHog is **PLANNED** only); impression or
click logging for partner offers in the mobile code or schema (**update 20 December 2026:** anonymous
daily totals per offer were added behind an owner switch that is OFF; no user, device or session is
stored. See `docs/partner-offer-counts.md` before turning it on); partner images
loaded from any host other than OneLedger's own storage.

### Verification run (14 December 2026, this branch)

| Check | Result |
|---|---|
| Migration harness (local PostgreSQL 17) | 1771 passed, 0 failed, including the new erasure-file cases (one erases a member of a shared Space and checks none of the Space's files are queued) |
| `deno test web/lib/` | 1321 passed |
| Web type check, lint of changed files, `next build` | Passed |
| Local production server, signed out | `/legal/privacy`, `/legal/android-privacy`, `/legal/privacy-choices`, `/signup`, `/login` 200; `/settings/privacy/data` redirects to sign-in; erasure cron 401 without its secret. Phone-width screenshot of the choices page |
| Marketing build | Passed |
| Mobile type check, lint, Jest | Passed (2155 tests; one failure from a new row icon fixed and that suite rerun) |
| Not run | Playwright, any iOS or Android build or device, sandbox purchases, push, email, Shortcuts, a live erasure run |

In CI, the desktop login screenshot changed because of the new Privacy Policy
link; its reference image was updated from the CI rendering.

## 3. Data flows

| Data | Source and trigger | Stored / recipients | Control | Retention |
|---|---|---|---|---|
| Email, password | Sign-up | Supabase Auth; email sent by Supabase/Resend | Required | Until erasure |
| Display name, avatar photo | Profile | `profiles`, `profile-avatars` bucket; optionally shown to a payment recipient | Optional | Until erasure (D1, D2) |
| Wallets, balances, transactions, budgets, goals | Manual entry, CSV import, capture | Supabase; Space members for shared Spaces | User | Until erasure |
| Mobile-money message text | Android listener (matching messages only), iOS Shortcut | `momo_messages`, `raw_financial_events` | Android notification access; user-built Shortcut | Until erasure (D12) |
| Who a message came from (name or number) | iOS Shortcut 3.3.0 and later (not published yet) | Not stored. Only the matched provider key, `empty` or `not_known`, as `sender_provider` in `raw_financial_events` | user-built Shortcut | Key: until erasure (D12) |
| Recipients: name, phone, bank account number, merchant code | Typed, or one picked contact | `trusted_recipients`, `payment_intents`, `payment_requests` | User | Until erasure |
| Camera frames, poster photos | Scan | On device; decoded code text is sent | Camera permission | Photo deleted after reading |
| Biometrics | App lock | Never leave the operating system | Optional | n/a |
| Push token, device credential | Alerts on, pairing | Supabase; Expo, Apple, Google deliver alerts | Off by default | Removed on sign-out or unpair |
| Usage events | Consent in guided first run (**DISABLED** in the iOS production profile, unless EAS environment variables override: **UNVERIFIED**); recently used services | `growth_events`, `service_recent_usage` | Consent for growth events | No limit set |
| Report figures | AI commentary opt-in | External AI provider | Off by default | Provider terms: **UNVERIFIED** |
| Waitlist email and answers | `www` waitlist | `waitlist_signups`; hashed IP for rate limiting | Optional | No limit set |
| Advertising enquiries and submitted ads | `www` and cybersafehills.com forms; private advertiser pages | `partner_enquiries`, `partner_offers`, `partner_advertisers`; images in the public `partner-creatives` bucket; company and contact name in the notice email; hashed IP for rate limiting | Optional | No limit set; staff delete enquiries in the console |

## 4. Requirements consulted (14 December 2026)

- [Apple App Privacy details](https://developer.apple.com/app-store/app-privacy-details/) (read in full)
- [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/): 3.x read verbatim; **5.1.x only as a machine summary**, re-read before relying on wording
- [Account deletion in apps](https://developer.apple.com/support/offering-account-deletion-in-your-app/), [Subscriptions](https://developer.apple.com/app-store/subscriptions/)
- [Play Data safety](https://support.google.com/googleplay/android-developer/answer/10787469), [User Data](https://support.google.com/googleplay/android-developer/answer/10144311), [Account deletion](https://support.google.com/googleplay/android-developer/answer/13327111), [Financial features](https://support.google.com/googleplay/android-developer/answer/9876821)
- Rwanda Law 058/2021 as published at [dpo.gov.rw](https://dpo.gov.rw/): Arts 4-17, 18-26, 29-36, 37-47, 48-52

Legal interpretation is not settled by this audit: Rwanda registration,
storage and transfer; whether Apple 3.2.1(viii) (financial institution and
licensing) applies to a record-keeping app; whether the preparation of USSD
payments brings any payment-service obligation.

## 5. What the product does with money (RC)

OneLedger **records** transactions and **prepares** payments: it builds a USSD
code and hands it to the phone's dialer, and records what the user or a matching
message later confirms. No code path was found that holds funds, or authorises
or executes a payment. Store copy and terms must say "prepare", not "pay".

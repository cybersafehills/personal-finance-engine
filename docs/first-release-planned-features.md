# What to build and strengthen before the App Store release

Date: 2026-12-08. The website and the app's plan screen now list every feature with
no availability label. Everything below is therefore presented to people as included,
so each item should be true by the day the app is listed.

**How this was checked.** I read the code on `main` and the *names* of the app's
production switches. I did not run the features, read the switch values, or look at
production data. "Switch set" means the name exists in production, not that it is on.
"I found no ..." means a search found nothing, so confirm before building from zero.

## A. Build (these were labelled "Planned")

| # | Feature as listed | Plans | What exists | What to build | Done when |
|---|---|---|---|---|---|
| 1 | Daily financial summaries | All | Report generation and email delivery (`web/lib/report-generation.ts`, `report-delivery.ts`, `web/app/api/cron/`). Both run unless switched off | Confirm the scheduled job exists in production. Decide whether a summary also arrives as a phone notification (push is off unless its switch is set) | A real account receives a correct summary two days running |
| 2 | Multi-wallet intelligence | VIP, Business | **Built 2026-12-16** (`/insights/wallets`, app "All wallets together"). Wallet list, combined home balance, per-wallet forecast (`web/lib/intelligence/wallet-forecast.ts`) | A view that compares and explains activity across wallets | Someone with two wallets sees one combined analysis, with transfers between own wallets not counted twice |
| 3 | Trend analysis and unusual-transaction insights | VIP, Business | Trends chart on the app's Home, Insights page, unusual-amount detection (`web/lib/intelligence/anomaly.ts`). Switches set: `INSIGHTS_CENTER_ENABLED`, `INTELLIGENCE_ENABLED` | Check both switches are on, show unusual transactions on the phone as well as the web, tune against real histories | An out-of-pattern payment is flagged and a normal month raises no false alarm |
| 4 | Custom analysis periods | VIP, Business | **Built 2026-12-16** in the app too. "Custom dates" on the web Insights page; custom range on the app's Home trends chart | I found none on the app's Insights screens. Add it there | The same dates give the same totals on web and phone |
| 5 | Advanced financial automation | VIP, Business | **Later, no longer listed** (`docs/future-work/plan-features-later.md`). Categorisation rules, scheduled statements and exports | **Your decision first:** say what "advanced" means, in two or three concrete automations | Each named automation runs unattended and can be undone |
| 6 | Business cash-flow analysis and summaries | Business | **Built 2026-12-16** (`/insights/business`, app "Business cash flow"). Business spaces. I found no business-specific analysis | Money in and out for the business Space, by period and category, with a summary to export | A business Space shows its own cash flow, separate from personal money |
| 7 | Customer and merchant intelligence | Business | **Later, no longer listed** (`docs/future-work/plan-features-later.md`). People and merchant directory (web `/people`, app People screen) | Business views: who pays you, who you pay, how often, how much | A business can name its top customers and suppliers for a period |
| 8 | Authorised users (up to 3) | Business | Invites, roles (owner, admin, member, viewer), member removal, app Members screen | Built and switched off: 3 including the owner, pending invites count (`docs/plan-limits.md`). Turn on before listing | A fourth invite is refused; each role can only do what it should |

## B. Strengthen (these were labelled "Limited rollout")

| # | Feature | What exists | What to reinforce | Done when |
|---|---|---|---|---|
| 9 | Supported SMS transaction capture | Android capture module in the app, iPhone Shortcut setup, ingestion functions. `DEVICE_PAIRING_V2` set. Message matching covers MTN MoMo and electricity-vendor receipts | I found no Airtel Money matching (it needs real sample messages). Test setup end to end on a real Android phone and a real iPhone. Confirm Apple and Google rules allow your capture method | A new user pairs a phone unaided and payments appear without duplicates |
| 10 | Cash-flow forecasting | `web/lib/intelligence/`, forecast on web and app. `INTELLIGENCE_ENABLED` set; no allowlist name in production | Check it is on for everyone; compare forecasts with what actually happened; handle short histories honestly | A new account gets either a sensible forecast or a clear "not enough history yet" |
| 11 | Core payment utilities | Send, merchant codes, QR, payment requests, Save On. Switches set for requests, splits and QR; general payments are on unless switched off | Bill and electricity payments get no dialling code from the directory. Check airtime, which uses the send-money route. Test each on real phones, including MTN's dialler behaviour | Every payment type shown either completes correctly or is hidden |
| 12 | Role-based access | Roles enforced in the database, `SPACES_ENABLED` set | Test with several real accounts, especially what a viewer and a removed member can still see | A written role table passes on web and app |

## C. Also needed, or the listing will not hold up

1. **Plan limits are built but switched off** (see `docs/plan-limits.md`: wallets, budgets, goals, Business people, and the forecasting, trend and custom-period rows; each behind its own off switch). Original finding: **not enforced.** I found the workspace's plan read only to display
   it (web billing page, app plan screen). I found nothing that applies "up to 5 wallets", 5 budgets, 3 goals, VIP-only
   features or the 3-user limit.
2. **Plan names disagree.** The website sells Personal, VIP and Business
   (`marketing/src/data/plans.ts`). The product's own billing code has Free, Personal
   Plus, Household and Business (`web/shared/plans.ts`). Pick one set before checkout.
3. **No checkout.** I found no in-app purchase library in the app. From general knowledge
   (confirm against Apple's current guidelines), digital subscriptions usually need
   Apple in-app purchase.
4. **"Coming soon" inside the apps** was left as it is, because removing the words would
   leave options that do nothing. Build or hide each:
   web connect wizard (Google Sheets, API, Webhook, invoice import); integrations
   marketplace (cloud storage, connected workbooks, QuickBooks, Xero, Zoho Books,
   Odoo); other integration and payment pages when switched off; app plan screen
   ("Checkout coming soon").
5. **Home page claims** to make true in the release: balances and spending charts, the QR
   button, Save On, payment links. Reading merchant posters needs a new native app build.
   "Payer chooses the amount" is web-only until the open phone-side pull request
   ([#347](https://github.com/cybersafehills/personal-finance-engine/pull/347)) merges.

## Suggested order

1. Decide: plan names (C2) and what "advanced automation" means (5).
2. Checkout and plan limits (C3, C1, 8).
3. Verify what mostly exists: 1, 3, 4, 10, 12.
4. Reinforce capture and payments: 9, 11.
5. Build the new views: 2, 6, 7.
6. Clear the "Coming soon" options (C4).

## Plan table (as enforced once switched on)

See `docs/plan-limits.md` for the limits table, the claims that become true, and the claims still not enforced (the role-based access split).

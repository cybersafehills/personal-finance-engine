# Features to build for the first App Store release

Date: 2026-12-08. These eight items were listed as "Planned" on the marketing site
(`marketing/src/data/plans.ts`). The owner decided to remove them from the site and
include them in the first App Store release.

"Found in code" comes from a file-level search. None of it was run or verified for
this report, and finding code does not mean the feature is complete or switched on.

## The eight removed items

| # | Feature (as it was listed) | Plans | Found in code | Likely work left |
|---|---|---|---|---|
| 1 | Daily financial summaries | Personal, VIP, Business | Report generation and delivery jobs (`web/app/api/cron/generate-reports`, `deliver-reports`), web Reports page, mobile "Daily report schedule" screen | Mostly built. Confirm the jobs run in production and a summary arrives on a phone |
| 2 | Multi-wallet intelligence (activity across all wallets together) | VIP, Business | Wallet list, combined home balance, per-wallet forecast (`web/lib/intelligence/wallet-forecast.ts`) | Define and build the cross-wallet view. The forecast is deliberately per wallet |
| 3 | Trend analysis and unusual-transaction insights | VIP, Business | Cash-flow trends chart on mobile Home, unusual-amount detection (`web/lib/intelligence/anomaly.ts`), insights endpoints behind `INSIGHTS_CENTER` | Mostly started. Switch on, then check the detection is useful with real histories |
| 4 | Custom analysis periods | VIP, Business | Custom date range on the mobile trends chart; custom ranges for statements and exports | Offer the same choice across insights and reports, on web and mobile |
| 5 | Advanced financial automation | VIP, Business | Categorisation rules, scheduled statements, scheduled exports | **Needs a decision:** the listing never said what "advanced" means |
| 6 | Business cash-flow analysis and summaries | Business | Business spaces exist. I found no business-specific analysis | Define and build |
| 7 | Customer and merchant intelligence | Business | People and merchant directory (`web/lib/counterparties/`) | Define what a business sees about its customers, then build |
| 8 | Authorised users (up to 3) | Business | Invites, roles and member removal (`web/lib/spaces/invites.ts`, `web/app/api/mobile/spaces/`) | I found no 3-user limit. Add it and test with several accounts |

Suggested order: 1, 3, 4, 8 (most already exists), then 2, then 6 and 7, with 5 once defined.

The mobile app's plan comparison reads the same list, so the items leave the app too
(from its next build).

## Site wording that changed with the removal

- The "Planned" filter, badge and "planned" mentions are gone (features, pricing, about, help questions).
- The Automation category is gone, because its only row was planned.
- Business pricing card: "Team access and roles" became "Role-based access".
- Business use-case page: now lists "Role-based access" in place of items 6 and 8.

When a feature ships, add its row back to `plans.ts` with its real status.

## Not removed: "Coming soon" labels inside the apps

These are not on the plans list. From general knowledge (confirm against Apple's current
guidelines), App Review may reject placeholder features. Each needs a decision: build or hide.

| Where | What shows as coming soon |
|---|---|
| Web, connect wizard (`web/lib/integrations/connect-wizard.ts`) | Google Sheets, API, Webhook, invoice import |
| Web, integrations marketplace (`web/lib/integrations/marketplace/catalog.ts`) | Cloud storage, Connected workbooks, QuickBooks / Xero / Zoho Books / Odoo |
| Web, integrations pages (`LedgerManager`, `WorkbookManager`, `DestinationManager`, `integrations/page.tsx`, `reconciliation/page.tsx`) | Options not configured or not switched on |
| Web, pay (`PayLauncher.tsx`, `pay/networks/[slug]`) | Payment types and route suggestions when switched off |
| Mobile, `plan-billing.tsx` | "Checkout coming soon" |

## Also needed before release

- **Subscription checkout** has not launched. From general knowledge (confirm against
  Apple's current guidelines), digital subscriptions usually need Apple in-app purchase.
- **Four features are still "Limited rollout"** on the site: SMS transaction capture,
  cash-flow forecasting, core payment utilities, role-based access.
- **Screens now on the website** show balances, spending charts and the QR button.
  These need to be switched on for customers in the release.

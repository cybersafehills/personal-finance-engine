# Plan features put off to a later version

Owner decision, 2026-12-16: these two features are not built, so they are no longer listed.
Start here when the owner decides to build one. Do not list a feature again until it works.

| Feature | Was sold in | Decision |
| --- | --- | --- |
| Customer and merchant intelligence | Business | Later. Scope below is ready to build from. |
| Advanced financial automation | VIP, Business | Recommended for version 2. The owner still has to choose the automations. |

## What was removed, exactly

From `marketing/src/data/plans.ts` (the website and the app's plan screen both read it):

```ts
// Under "Business management", after "Business cash-flow analysis and summaries"
{ name: "Customer and merchant intelligence", personal: false, vip: false, business: true },

// Its own group, between "Payments and utilities" and "Business management"
{ title: "Automation", rows: [
  { name: "Advanced financial automation", personal: false, vip: true, business: true },
]},
```

`web/lib/billing/entitlement_catalogue_test.ts` has a test that fails if either name comes back.
No working code was removed: neither feature had any. The people and merchants directory,
categorisation rules and scheduled statements all stay as they were.

Left in place on purpose:

- `advanced_automation` in `web/shared/plans.ts`. It is reserved and nothing uses it.
- The row "Merchant and contact intelligence", now included on every plan. It covers the directory
  everyone has. No "Advanced" version exists in code.

## Claims corrected on 2026-12-16

These rows promised a difference between plans that the product does not have. The old wording, if a
real difference is built later (Personal / VIP / Business):

| Row | Old wording | Now |
| --- | --- | --- |
| Recurring transaction tracking | Basic / Advanced / Advanced | Every plan |
| Spending analysis | Basic / Advanced patterns / Advanced patterns | Every plan |
| Merchant and contact intelligence | Basic / Advanced / Advanced | Every plan |
| Financial reports | Basic / More detailed / Business reports | Every plan |
| PDF and CSV exports | Supported formats / Enhanced / Business exports | Every plan |
| Core payment utilities | Where available / Advanced, where supported (both) | Where available, every plan |
| Role-based access | Business only | VIP and Business |
| Dedicated business workspace | Business only | Removed: anyone can create an organization Space |
| Business wallets and categorisation | Business only | Removed, same reason |

## To list a feature again

1. Build it, with a server-side check using `workspaceHasFeature` (`web/lib/entitlements/gate.ts`).
2. Add its entitlement to `web/shared/plans.ts` for the plans that include it.
3. Put the row back in `marketing/src/data/plans.ts`.
4. In `entitlement_catalogue_test.ts`, add it to `MAPPED` and remove it from the "later" test.
5. Update `docs/plan-limits.md`.

---

## 1. Customer and merchant intelligence (Business)

**Question it answers:** who pays us, who do we pay, how often, and is that changing?

**Already there to build on**

- The directory: web `/people`, app `people.tsx` and `person/[id].tsx`. Merged contacts already count once
  (`web/lib/counterparties/effective.ts`).
- Totals per person for a period: `computeOverview(...).counterparties` in `web/lib/insights/insights-math.ts`.
- A Business-only page, API route and app screen to copy: `web/app/insights/business/`,
  `web/app/api/mobile/insights/business/`, `oneledger-mobile/src/app/(app)/business-cash-flow.tsx`.

**First version**

1. Top customers: money received, number of payments, share of all money in, change from the previous period.
2. Top suppliers: the same for money out.
3. Attention list: regular customers who have gone quiet (no payment in twice their usual gap).
4. Concentration: "Your largest customer is 46% of money in."
5. Download as CSV.

**Rules**

- Organisation Spaces only. New entitlement `business_counterparty_insights`, Business plan only.
- Reuse `computeOverview`. Do not write a second calculation in SQL.
- Own transfers never count. Currencies are never added together.
- The directory stays available on every plan.

**Done when:** totals match the ledger to the franc, a merged contact counts once, other plans are
refused by the server, and a new Space says "not enough history yet".

More detail: `docs/billing/launch-feature-classification.md`, section D.

---

## 2. Advanced financial automation (VIP, Business)

**The problem with the old listing:** it never said what the feature does.

**What OneLedger already automates, on existing plans:** capturing transactions, categorising with rules
(including day, month, type, fee and round-amount conditions), finding repeating payments,
scheduled statements, budget alerts, and one-tap "Pay again". None of these may move behind a higher plan.

**What "advanced" could mean**

| # | Automation | Example | Builds on | Size | Risk |
| --- | --- | --- | --- | --- | --- |
| A | Bill reminders that know your balance | "Rent is due in 3 days. You are about RWF 20,000 short." | `recurring-payments.ts`, wallet forecast, notifications | Small | Low |
| B | Missed-payment check | "You usually pay the school by the 5th. Nothing yet." | `findMissingRecurringPayments` (exists) | Small | Low |
| C | When this happens, do that | When a salary arrives, tag it and remind me to save 10% | Categorisation rules, goals, notifications | Large | Medium |
| D | Suggested savings | "You have RWF 15,000 spare this week. Add it to School fees?" | Goals, forecast | Medium | Medium: a wrong forecast gives bad advice |
| E | Month-end pack for a business | Statement, cash flow and uncategorised items sent on the 1st | Statement schedules, business cash flow | Medium | Low |

**Never in scope:** moving money without the person approving it. OneLedger records payments and prepares
them; the person confirms with their own PIN. An automation may remind, suggest or prepare a payment.

**Recommendation: version 2, starting with A and B.** They are small, useful and low risk, and both need
a daily job on the server, which does not exist for these checks today. A wrong reminder costs trust, so first
let forecasts and repeating payments run on real accounts for a month or two. C should wait for evidence
that people want it: it is the largest, and the hardest to explain.

**Suggested name when it returns:** "Smart bill reminders" (for A and B). It says what it does.

**Rules for any automation**

- Off until the person turns it on, with one switch to turn it off.
- Every automatic change is listed and can be undone.
- Running twice never acts twice.
- It works only on the Space it was created in, with that person's access.

**Owner decisions needed before building:** which of A to E, which plans, and whether alerts go to the phone,
email or both.

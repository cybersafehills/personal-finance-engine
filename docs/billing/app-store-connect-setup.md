# App Store Connect setup: the eight subscriptions

Prepared 15 December 2026. **All eight products were set up on 16 December 2026** in group `22711285`. Each page was reloaded afterwards and checked: 145 countries, the approved USD price in both the United States and Rwanda, name, description and review notes. The free week is on the six Personal and VIP products and not on Business. Family Sharing is off on all eight.

Still missing on every product: the **review screenshot** (it needs a TestFlight build), which Apple requires before submission. All eight show "Prepare for Submission". Nothing has been submitted for review.

| Product | App Store Connect ID |
| --- | --- |
| Personal Weekly | 6847859995 |
| Personal Monthly | 6847860806 |
| Personal Yearly | 6847860951 |
| VIP Weekly | 6847856589 |
| VIP Monthly | 6847858619 |
| VIP Yearly | 6847859850 |
| Business Monthly | 6847850771 |
| Business Yearly | 6847853768 |

- Yearly products are set up as "1 Year Upfront" only. Apple's "Monthly with a 12-Month Commitment" option is not set up.
- Apple allows purchases through Apple Business and Apple School Manager, with multiple seats, by default. This was left as it is; it is an owner decision.
- The free week and the price are saved for all 175 countries, but the products are sold only in the 145.
- App Store Connect can show "An error has occurred" although the setting was saved. Reload the page to check.

Steps marked **STOP** are irreversible or commercial and need the owner's decision first.

App: OneLedger, bundle `me.oneledger.app`, Apple ID 6846672560.

## Before creating anything

- [x] No group or product existed beforehand (checked 16 December 2026). **Do not create a duplicate.**
- [ ] **STOP: product IDs are permanent.** A deleted product's ID can never be used again. Copy them from the table, do not retype.
- [x] USD price points approved by the owner on 16 December 2026 (below).
- [x] Paid Apps Agreement, banking and tax show Active (checked 16 December 2026).

## Group

| Field | Value |
| --- | --- |
| Reference name | OneLedger Membership |
| Localized group name (English) | OneLedger Membership |
| App name in the group localization | OneLedger |
| Levels | 1 Business, 2 VIP, 3 Personal. Put all durations of one plan on the same level |

## Products

Apple sells in USD on the Rwanda storefront, so there is no RWF price to set. The owner approved all eight points on 16 December 2026 (conversions at 1,481.71 RWF per USD). If Apple's price list does not offer one of them exactly, ask the owner before choosing another. All eight were approved; 2.69 and 26.99 are under "See Additional Prices".

**Prices abroad (owner decision, 16 December 2026):** the United States and Rwanda both charge the approved USD price. Use the United States as the base country, then set Rwanda to the same price by hand in "Price by Country or Region". With Rwanda as the base, Apple proposed 1.99 in the US for the 2.69 plan.

| Level | Reference name | Product ID | Duration | Approved RWF | RWF in USD | Approved USD point | Display name (en) | Description (en, 45 max) | Intro offer |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | --- | --- |
| 3 | Personal Weekly | `me.oneledger.personal.weekly` | 1 week | 1,500 | 1.01 | 0.99 | Personal Weekly | Track your money, wallets and budgets. | Free, 1 week |
| 3 | Personal Monthly | `me.oneledger.personal.monthly` | 1 month | 4,000 | 2.70 | 2.69 | Personal Monthly | Track your money, wallets and budgets. | Free, 1 week |
| 3 | Personal Yearly | `me.oneledger.personal.yearly` | 1 year | 40,000 | 27.00 | 26.99 | Personal Yearly | Track your money, wallets and budgets. | Free, 1 week |
| 2 | VIP Weekly | `me.oneledger.vip.weekly` | 1 week | 3,000 | 2.02 | 1.99 | VIP Weekly | Personal, plus more for your household. | Free, 1 week |
| 2 | VIP Monthly | `me.oneledger.vip.monthly` | 1 month | 6,000 | 4.05 | 3.99 | VIP Monthly | Personal, plus more for your household. | Free, 1 week |
| 2 | VIP Yearly | `me.oneledger.vip.yearly` | 1 year | 60,000 | 40.49 | 39.99 | VIP Yearly | Personal, plus more for your household. | Free, 1 week |
| 1 | Business Monthly | `me.oneledger.business.monthly` | 1 month | 15,000 | 10.12 | 9.99 | Business Monthly | Keep your business finances organised. | None |
| 1 | Business Yearly | `me.oneledger.business.yearly` | 1 year | 150,000 | 101.23 | 99.99 | Business Yearly | Keep your business finances organised. | None |

Family Sharing: **off** for all eight (turning it on cannot be undone, and a plan belongs to one Space).

## Introductory offer (the trial)

On each of the six Personal and VIP products: Introductory offer, **Free**, duration **1 week**, all territories where the product is sold, start today, no end date. None on Business.

Eligibility is Apple's: one introductory offer per Apple Account **per group**. Someone who used the Personal trial gets no VIP trial, and no second one by changing duration. An offer cannot be edited, only deleted and created again.

## Availability and other settings

| Setting | Value |
| --- | --- |
| Availability | Same 145 countries as the app (owner decision, 16 December 2026). Off: the EU, Norway, Iceland and mainland China |
| Billing grace period | Recommended: on, 16 days, "All renewals". Apple caps weekly products at 6 days. The server already treats grace as active |
| App Store Server Notifications (Production and Sandbox) | Version 2, `https://app.oneledger.me/api/billing/apple/notifications`. Use the `app.` host: `www` redirects. Set only after the branch is deployed |
| Terms of Use (app description or EULA field) | `https://app.oneledger.me/legal/terms`, after the branch is deployed |
| Privacy Policy | `https://app.oneledger.me/legal/privacy` |

## Review information (paste into each product)

> OneLedger subscriptions unlock a paid plan for one Space (a personal, household or business ledger). To find the purchase screen: sign in with the review account, open More, Settings, then "Explore plans". Choose a plan and a period, then Continue. The screen shows the price, period, automatic renewal, Restore Purchases, Terms and Privacy. A free 7-day trial appears on Personal and VIP for Apple Accounts that are eligible; Business has no trial. The plan is applied by our server after it verifies the App Store transaction.

Review account: see `app-review-test-account.md`. During review its Space must be on the sandbox allowlist and the sandbox switches on, or the reviewer's purchase is recorded but gives no access.

## Review screenshot (one per product)

Required before a product can be submitted. Take them from the TestFlight build on an iPhone, at the paywall with that plan and period selected, so the price shown is Apple's: eight screenshots, `personal-weekly.png` through `business-yearly.png`. They need a TestFlight build that loads the products.

## Submitting

The first subscriptions must be submitted **together with a new app version**. Create all eight, attach them to the 1.0 version, and only then press Submit (**STOP: owner action**).

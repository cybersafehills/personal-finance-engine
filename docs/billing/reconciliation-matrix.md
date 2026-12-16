# Reconciliation matrix: iOS 1.0 subscriptions

State on 16 December 2026, on branch `claude/oneledger-ios-subscriptions-80aab1` (not merged, not deployed).

| Product | Apple ID | Internal ID | Duration | Owner-approved price (RWF) | Apple storefront price (USD) | Trial | Entitlement (Space tier) | Status |
| --- | --- | --- | --- | ---: | --- | --- | --- | --- |
| Personal weekly | `me.oneledger.personal.weekly` | `personal_weekly` | 1 week | 1,500 | 0.99 set | 7 days, if eligible | `personal_plus` | Code ready; product set up except review screenshot |
| Personal monthly | `me.oneledger.personal.monthly` | `personal_monthly` | 1 month | 4,000 | not set; approved 2.69 | 7 days, if eligible | `personal_plus` | Code ready; product created, setup unfinished |
| Personal yearly | `me.oneledger.personal.yearly` | `personal_yearly` | 1 year | 40,000 | not set; approved 26.99 | 7 days, if eligible | `personal_plus` | Code ready; product created, setup unfinished |
| VIP weekly | `me.oneledger.vip.weekly` | `vip_weekly` | 1 week | 3,000 | not set; approved 1.99 | 7 days, if eligible | `household` | Code ready; product created, setup unfinished |
| VIP monthly | `me.oneledger.vip.monthly` | `vip_monthly` | 1 month | 6,000 | not set; approved 3.99 | 7 days, if eligible | `household` | Code ready; product created, setup unfinished |
| VIP yearly | `me.oneledger.vip.yearly` | `vip_yearly` | 1 year | 60,000 | not set; approved 39.99 | 7 days, if eligible | `household` | Code ready; product created, setup unfinished |
| Business monthly | `me.oneledger.business.monthly` | `business_monthly` | 1 month | 15,000 | not set; approved 9.99 | none | `business` | Code ready; product created, setup unfinished |
| Business yearly | `me.oneledger.business.yearly` | `business_yearly` | 1 year | 150,000 | not set; approved 99.99 | none | `business` | Code ready; product created, setup unfinished |

## Every remaining difference, explained

1. **Apple's price is in USD, the list price is in RWF.** Apple's Rwanda storefront sells in USD. The app shows whatever StoreKit returns. The owner approved all eight USD points on 16 December 2026; the RWF weekly prices follow the weekly points, rounded to the nearest 500.
2. **Production and the live website still show yearly 48,000 / 72,000 / 180,000.** The branch carries weekly 1,500 / 3,000 and yearly 40,000 / 60,000 / 150,000 (migrations `20270315000600` and `20270315000700`); they change when it is merged.
3. **All eight are `unregistered` in `web/shared/billing/products.ts`.** Deliberate: the app sells nothing until the owner has created them and flips the value, before the release build is made.
4. **Business member count** is unresolved (3 including the owner, or owner plus 3). It does not affect the products or prices; see `commercial-policy-matrix.md`.

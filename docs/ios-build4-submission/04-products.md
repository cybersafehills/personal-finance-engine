# Subscriptions

App Store Connect > Subscriptions > OneLedger Membership (group `22711285`).

## The six to submit

| Product | Product ID | App Store Connect ID | Level | Review note | Picture file |
|---|---|---|---|---|---|
| Personal monthly | `me.oneledger.personal.monthly` | 6847860806 | 3 | [Personal](paste/product-note-personal.txt) | `personal-monthly.png` |
| Personal yearly | `me.oneledger.personal.yearly` | 6847860951 | 3 | [Personal](paste/product-note-personal.txt) | `personal-yearly.png` |
| Personal Plus monthly | `me.oneledger.vip.monthly` | 6847858619 | 2 | [Personal Plus](paste/product-note-personal-plus.txt) | `personal-plus-monthly.png` |
| Personal Plus yearly | `me.oneledger.vip.yearly` | 6847859850 | 2 | [Personal Plus](paste/product-note-personal-plus.txt) | `personal-plus-yearly.png` |
| Business monthly | `me.oneledger.business.monthly` | 6847850771 | 1 | [Business](paste/product-note-business.txt) | `business-monthly.png` |
| Business yearly | `me.oneledger.business.yearly` | 6847853768 | 1 | [Business](paste/product-note-business.txt) | `business-yearly.png` |

**Leave out:** Personal weekly (6847859995) and VIP weekly (6847856589). The app does not
sell them. Do not delete them: a deleted product ID can never be used again.

## For each of the six

- [ ] **Review note:** replace the old text, which says "VIP", with the file above.
- [ ] **Display name:** says Personal Plus, never VIP (2 to 30 characters).
- [ ] **Description:** 45 characters at most. It must not promise something Free already has.
- [ ] **Availability:** clear the 145 countries, then choose Rwanda, Kenya, Uganda, Tanzania
      and Congo (Democratic Republic).
- [ ] **Price:** read it back. The approved list is Personal $0.99 and $9.99, Personal Plus
      $2.49 and $24.99, Business $5.99 and $59.99 (`web/shared/pricing-policy.ts`).
- [ ] **Free trial:** 1 week, in the same five countries.
- [ ] **Multiple seats, Apple Business and School Manager:** turn off. The server cannot apply
      such a purchase.
- [ ] **Family Sharing:** leave off. It cannot be undone.
- [ ] **Review picture:** upload it. It can be replaced later, not removed.
- [ ] Status reads **Ready to Submit**.

## What each picture must show

Take it on Build 4, on an iPhone, in More > Settings > Plan & billing, with that plan and that
period chosen. It must show all of this:

1. The plan name and Monthly or Yearly.
2. Apple's price and the period.
3. What the plan includes.
4. The text about automatic renewal.
5. The Subscribe button, Restore purchases, Terms and Privacy.

Business pictures are taken in the **Demo Business** Space, the other four in **Demo Personal**.
Use one of the sizes in [06](06-screenshots.md). If all five points do not fit on one screen,
keep 1, 2, 4 and the button.

## Settings for the whole app

| Setting | Today | Change to | Why |
|---|---|---|---|
| Streamlined Purchasing (buying outside the app) | On | **Off** | The server cannot match such a purchase to an account |
| Billing Grace Period | Not set | **16 days, all renewals** | The person keeps the plan while Apple retries the payment |
| Server notifications, live and sandbox | Set | Keep | Version 2 |

Apple offers 3, 16 or 28 days. Turn the grace period on after package 07's billing changes
are live.

## Submit

The first subscriptions must go in **with** the app version. On version 1.0.0, open In-App
Purchases and Subscriptions, select the six, save, and count them: six, none weekly.

# What needs the owner before subscriptions can go live

In the order it blocks the next thing.

## Decisions

1. ~~Approve the eight USD price points.~~ **Done 16 December 2026**; they are in `app-store-connect-setup.md`.
2. **Approve merging the new prices.** Merging applies migrations `20270315000600` (yearly) and `20270315000700` (weekly) to production and changes the website's prices.
3. **Business users:** 3 including the owner, or the owner plus 3. The catalogue says "Up to 3".
4. **Features advertised in paid plans that are not built or are switched off**, for example VIP forecasting while intelligence is off (`launch-feature-classification.md`). Build, switch on or stop advertising before selling them (App Review 2.3.1 and 3.1.2).
5. ~~Territories~~ **Decided 16 December 2026**: the same 145 countries as the app. Still open: whether to turn on the 16-day billing grace period, and whether to keep purchases through Apple Business and Apple School Manager (Apple allows them by default).

## Terms of Use: needs you or a lawyer

`/legal/terms` states only what the product does. These are deliberately not in it, and nothing has been invented for them:

- Liability limits and warranty disclaimer
- Governing law, courts and complaint route (Rwanda?)
- When an account may be suspended or closed, and with what notice
- Company registration number and address
- Minimum age (the draft said 18)
- Refund terms for web (IremboPay) purchases
- Confirm the support address (`contact@cybersafehills.com` is used)
- Review the subscription wording on the page as a whole
- Three sentences were written for the page and were not in your draft. Approve or strike them: the "Apple" section (Apple's standard licence terms apply, Apple is not a party), "Some plan limits then apply to new items", and the line that web subscriptions are paid through a payment provider

## Actions only you can take

1. ~~Create the group, products and trial offers in App Store Connect.~~ **Done 16 December 2026.** Each product still needs its review screenshot, from the TestFlight build.
2. Create the In-App Purchase key and put it, the Apple root certificate and `APPLE_APP_APPLE_ID` into Vercel.
3. Merge and deploy (migrations `20270315000000` to `20270315000700`, then the web app).
4. Set the notification URLs.
5. ~~Flip the eight products to `registered`.~~ **Approved and done 16 December 2026** in PR 455. Nothing can be bought until the switches in step 7 are on.
6. Make a signed build and upload it to TestFlight.
7. Turn on the switches, sandbox first: `BILLING_APPLE_ENABLED`, the apple row in `subscription_provider_controls` (`enabled`, `allow_sandbox` and `reconcile_entitlements` **together**: the purchase route refuses while `reconcile_entitlements` is off, because Apple would charge and no plan would be granted), `BILLING_APPLE_ALLOW_SANDBOX`, and put a test Space on `billing_sandbox_spaces`.
8. Run the sandbox pass: purchase, renewal, cancel, refund, restore, interrupted purchase (`handover.md`), and run `web/scripts/verify-apple-payload.mts` on the first real payload.
9. Decide how App Review will buy: there is no staging environment, so it would be production with the review Space allowlisted for the review window (`app-review-test-account.md`).

## Noted, not changed

- Production has `ENTITLEMENTS_ENABLED=true` already (found by PR 419). Check it is intended before paid access is turned on.
- The release candidate branch conflicts with current `main` in four mobile files (PR 448). That is the release candidate's merge to resolve.

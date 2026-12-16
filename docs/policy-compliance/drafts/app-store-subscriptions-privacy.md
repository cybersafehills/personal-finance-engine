# Privacy updates for App Store subscriptions

**Wording approved by the owner, 16 December 2026.** Applied on the branch
`claude/app-store-subscriptions-privacy`. Nothing here is live, and App Store Connect is unchanged. This is not
legal advice, and the decisions near the end are still open.

Based on the subscription code in PR 455 at `f907ec28`. The wording must be live before anyone can subscribe.

## What the code really does

| Data | Linked to | When the account is erased |
|---|---|---|
| The plan chosen when starting a purchase | Account and Space | Deleted |
| Current subscription: plan, status, end date, Apple's subscription number | Account and Space | Deleted |
| That the free trial was used, and when | Account | Deleted |
| Payment ledger: Apple's transaction numbers, plan, period, purchase or refund | Apple's numbers only. No name, email or account | **Kept. The database refuses deletion** |
| Event log: what happened, Apple's subscription number | Apple's numbers only | **Kept. The database refuses deletion** |
| Payments we could not match: the full signed record from Apple, with price, App Store country and the purchase reference we gave Apple | Apple's numbers and that reference | **Kept.** The full record can be cleared once the case is resolved, but that job is not scheduled |

- The app sends us Apple's signed record. Apple also notifies our server about renewals, cancellations and refunds.
- The app never receives a card number or the person's Apple Account details.
- Members of a shared Space can read its plan, status and end date.
- Deleting a OneLedger account does not cancel the subscription. Until it is cancelled with Apple, notifications
  keep arriving and are kept as unmatched payments.

## 1. Privacy policy

**Information we collect**, new item after "Payment details":

> **App Store subscriptions:** if you subscribe in the iPhone app, Apple takes the payment and we do not receive
> your card details. Apple and the app send us a record of the purchase: the plan, price, dates, App Store
> country, Apple's transaction numbers, whether you used a free trial, and any renewal, cancellation or refund.

**Why we use it**, new item:

> To confirm a subscription with Apple, give the right Space its plan, and handle renewals, refunds and
> payment problems.

**Who can see your information**, added to "People you share with":

> They can also see the Space's plan, its status and when it ends.

New item after "Service providers":

> **Apple**, if you subscribe in the iPhone app. Apple handles the payment under its own privacy policy. We
> give Apple a random reference so that we can match the purchase to your Space.

**How long we keep it**, added after the sentence about records in a shared Space:

> If you subscribed through the App Store, we keep the payment records after your account is erased, for our
> accounts and to deal with refunds and payment problems. They hold Apple's transaction numbers, the plan
> and dates, but not your name or email address. If we could not match a payment, we also keep the record Apple
> sent us. Deleting your account does not cancel the subscription: cancel it with Apple, or Apple will keep
> charging you and sending us records of it.

## 2. Privacy choices page

Under "Delete your OneLedger account", new item:

> **If you subscribed in the iPhone app:** cancel first in your iPhone's Settings, under your name, then
> Subscriptions. Deleting your OneLedger account does not cancel it. We keep the payment records described in the
> Privacy Policy.

Under "Get a copy of your data", the list of things to ask for becomes:

> such as uploaded documents, subscription records or support messages

## 3. App Privacy in App Store Connect

No change proposed. Purchase History is already declared: App Functionality, linked, no tracking. The app's
privacy manifest lists it too.

## For the owner to decide

1. **How long to keep payment records.** The code keeps them with no end date. The draft gives no period, because
   none has been set. Ask counsel what Rwandan law requires, then add the period and a clean-up job to match.
2. **Unmatched payments.** Schedule the clean-up (`billing_scrub_parked_payloads`, off today), which clears the
   full record 30 days after a case is resolved. Unresolved cases have no limit. Once it is scheduled, the policy
   can say so.
3. **Subscriptions that outlive the account.** Decide whether records arriving after erasure should still be kept
   in full. This would need a code change.
4. **Legal review** of this wording and the Terms of Use together.

## Order

1. Done: wording approved, and applied to both web pages and the in-app copies.
2. Merge it with the subscription work (PR 455).
3. Put the web pages live, dated that day, together with the usage sharing updates.
4. Only then switch subscriptions on.

Web subscriptions through a Rwandan payment provider are not covered. They need their own wording before launch.

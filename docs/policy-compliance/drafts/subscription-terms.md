# Subscription, billing, cancellation and refunds (DRAFT, release-gated)

**Do not publish until billing is connected and tested.** Today
`features/plan/billing.ts` is a stub: no product can be bought, no trial starts.

Intended, to be confirmed against the configured store products:

- Plans: Personal, VIP, Business. Weekly, monthly or yearly (Business: monthly
  or yearly). Prices in RWF as shown at purchase.
- A 7-day free trial for Personal and VIP, once per customer. After it, the
  shown price is charged and renews until cancelled.
- Cancel in Apple or Google subscription settings at least 24 hours before
  renewal. Deleting the app or your OneLedger account does **not** cancel a
  store subscription.
- Refunds for store purchases are handled by Apple or Google under their rules.
  Web purchases: **[DECIDE]**.
- Restore purchases from the Plans screen.
- After a plan ends, your records and export stay available.

Apple requires on the purchase screen: subscription name, length, what is
included, the full renewal price as the most prominent price, trial length and
the price after it, restore, and links to the Terms of Use and Privacy Policy.

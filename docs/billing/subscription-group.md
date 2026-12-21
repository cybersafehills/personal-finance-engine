# Apple subscription group: OneLedger Membership (decided: Option A)

**Decision (owner, 13 Dec 2026):** one Apple subscription group, **OneLedger Membership**, containing all eight products, for the initial iOS release. Service levels, highest first: Business (1), VIP (2), Personal (3). The registry encodes this (`APPLE_GROUP_LEVEL`).

## Limitation to disclose

Within one subscription group, **one Apple Account can hold only one active subscription at a time.** Buying another product in the group changes the existing subscription (upgrade immediately, downgrade at the next renewal); it does not add a second one. Consequences:

- A person cannot pay Apple for Personal on their own Space and Business on a company Space from the same Apple Account at the same time. They would need a second Apple Account, or to pay the second through a non-Apple provider (web, once IremboPay exists).
- The subscription attaches to the Space named when the purchase intent was created (`appAccountToken`). A plan change applies to that same Space.
- Trials: Apple gives one introductory offer per Apple Account per group, so switching plan or interval cannot start a second trial. All three paid plans have the trial. The app shows the trial only when StoreKit reports this Apple Account as eligible (`isEligibleForIntroOffer`); the server's trial history never decides it, and a trial is never shown on Business.
- Moving the subscription to another Space: allowed only after the first one has ended, with a new purchase intent. While it is active the intent is refused (`apple_account_in_use` / `subscribed_elsewhere`).
- Upgrades (Personal to VIP, VIP to Business) take effect at once and Apple refunds the unused time; downgrades apply at the next renewal. A same-length change (monthly to monthly) is immediate; a change of length is applied at renewal.

## What the backend already supports (so a later expansion needs no redesign)

The database allows **one current subscription per Space**, not per user, and a user may own several Spaces, so multiple Spaces each holding a subscription is valid on the backend. Adding a second Apple group later (for example a separate Business group) needs only new products and a registry field for the group; no table changes.

## Guards in place

- `create_subscription_intent` refuses, before any purchase, when the Space already has that plan (`already_subscribed`) or is subscribed through another provider (`space_already_subscribed_elsewhere`). A plan change inside the same provider is allowed.
- The app should also say this in its own words before the purchase sheet opens (copy owner-approved; not written here).

## Mapping

Free to `free`; Personal to `personal_plus`; VIP to `household`; Business to `business` (migration `20270211000100`, mirrored in `web/shared/billing/tiers.ts` and tested). See `docs/billing/entitlement-audit.md` for whether each tier's permissions match the commercial catalogue.

# Apple subscription group: OneLedger Membership

Decision requested: one group, levels Business (1), VIP (2), Personal (3). The registry encodes this (`APPLE_GROUP_LEVEL`).

## Verified from the code

- A paid plan attaches to a **workspace**, not a user (ADR 0015, `workspace_plans.workspace_id`). The workspace owner is the billing contact.
- A user can own several workspaces: a Personal Space plus any number of organization and household Spaces (`workspaces.kind`: personal, organization, household).
- The database mapping (migration `20270211000100`): Personal to `personal_plus`, VIP to `household`, Business to `business`. It allows **one current subscription per Space**, and a user may own several Spaces, so a Personal subscription on one Space and a Business subscription on another is valid in the database.
- Trials: Personal and VIP only. The database refuses a Business trial and a second trial per customer.

## Incompatibility to escalate

An Apple subscription belongs to an **Apple ID**, and within one subscription group an Apple ID can hold **one** active subscription. So with a single group:

1. A person who wants Personal for their own Space and Business for their company's Space **cannot hold both** on one Apple ID. Buying the second replaces the first (upgrade/downgrade semantics).
2. A person who owns two organization Spaces cannot pay separately for each through Apple.
3. Whatever they buy covers one workspace, chosen at purchase through the server-minted intent. The engine will not silently apply it to a second one.

This matches "mutually exclusive plans" only if one customer is meant to have exactly one paid Space. If customers may hold a personal and a business subscription at once, Apple needs **two groups** (for example `OneLedger Personal` with Personal and VIP, and `OneLedger Business`). That also changes trial behavior: Apple gives one introductory offer per Apple ID **per group**, so a Business trial would be available separately from a Personal trial. Server-side trial history (`billing_trial_records`) would then flag, not block, the second one.

**Owner decision needed before the products are created in App Store Connect**, because a product's group cannot be changed freely afterwards:

- A. One group, one paid Space per Apple ID (current registry). Simplest; strongest trial protection.
- B. Two groups (Personal+VIP / Business). Allows both, weakens cross-plan trial protection.

Until decided, `appleRegistration` stays `unregistered` and the intent route refuses every product.

## Also unresolved

- Whether a household Space can be bought for with Personal or VIP.
- Behaviour when an owner transfers a paid workspace (the subscription stays with the Apple ID and the original workspace link; the engine never moves it).

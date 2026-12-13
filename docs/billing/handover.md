# StoreKit 2 handover for the native build (Codex)

Server side is ready behind `BILLING_APPLE_ENABLED` and `subscription_provider_controls`. The native client does not exist yet. Nothing here touches signing, EAS or infrastructure.

## Contract

1. **Product ids**: read `PRODUCTS` from `web/shared/billing/products.ts`. Query StoreKit with `appleProductId`. **Display `product.displayPrice` from StoreKit**, never a stored RWF figure. Do not show a product whose `appleRegistration` is `unregistered`.
2. **Before purchase**: `POST /api/mobile/billing/intents { workspaceId, productKey }` returns `{ appAccountToken, appleProductId }`. Only a workspace owner is allowed (403 otherwise). Pass the token as `appAccountToken` in `Product.purchase(options: [.appAccountToken(uuid)])`.
3. **After purchase or on restore**: for each verified `Transaction` (current entitlements via `Transaction.currentEntitlements`, plus new updates via `Transaction.updates`), send `jwsRepresentation` to `POST /api/mobile/billing/apple/transaction { signedTransaction }`, then `await transaction.finish()` only after a 200. The call is idempotent, so retrying is safe.
4. **Restore purchases**: call `AppStore.sync()`, then step 3 for every current entitlement. Show the result from the server, not the local StoreKit state.
5. **Intro offer**: show the seven-day trial only if `Product.SubscriptionInfo.isEligibleForIntroOffer` is true for the group. Never infer eligibility from OneLedger data. Unknown means hide it.
6. **Manage / cancel**: link to `AppStore.showManageSubscriptions(in:)`.
7. **Entitlement display**: do not unlock features from StoreKit alone. Read the Space's subscription from `get_space_subscription` (existing RPC) and the plan from `workspace_plans`. Until the owner enables a provider, `billingAvailable()` stays false.
8. **Intent**: the intents route calls `create_subscription_intent`, which refuses with 404 while the provider is off in `subscription_provider_controls`.

## App Store Connect checklist (owner)

- Create the eight products with the exact ids; one group per the decision in `subscription-group.md`; set levels.
- Configure the seven-day free introductory offer on each product that should have it. Confirm RWF price points exist.
- Set the App Store Server Notifications V2 URL for production and sandbox to `/api/billing/apple/notifications`.
- Download Apple Root CA - G3 and set `APPLE_ROOT_CA_PEM` (never commit it with a key; the certificate itself is public).
- Then flip each product's `appleRegistration` to `registered` in the registry (one reviewed PR).

## Known gaps in verification

- The leaf certificate's Apple-specific OIDs and OCSP are not checked; the chain to the pinned root and the signature are.
- Tested with a synthetic openssl chain and synthetic payloads. **No real Apple sandbox payload has been exercised.** The first sandbox purchase should be replayed through `process-apple.ts` tests as a fixture before launch.
- Apple field names were taken from Apple's documented JWS payloads; verify against a real sandbox transaction.

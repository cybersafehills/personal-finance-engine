# StoreKit 2 handover for the native build (Codex)

Server side is complete and **dark**. The native client does not exist yet. Codex owns StoreKit integration, EAS, signing, physical-device testing and staging; nothing in this repository touches them. If you need a server change, say so in the PR rather than editing `web/lib/billing` or the migrations.

## Registry (one source)

`web/shared/billing/products.ts` (Metro already watches `web/shared`):

| Key | Apple product id | Registered in App Store Connect |
| --- | --- | --- |
| personal_weekly / monthly / yearly | `me.oneledger.personal.weekly` / `.monthly` / `.yearly` | **No (unverified)** |
| vip_weekly / monthly / yearly | `me.oneledger.vip.weekly` / `.monthly` / `.yearly` | **No (unverified)** |
| business_monthly / yearly | `me.oneledger.business.monthly` / `.yearly` | **No (unverified)** |

Subscription group: **OneLedger Membership**, levels Business 1, VIP 2, Personal 3. Do not display or purchase a product whose `appleRegistration` is `unregistered`. The owner flips a product to `registered` only after checking App Store Connect, in a reviewed PR.

## Purchase flow

1. **Quote**: load StoreKit products by id and show `product.displayPrice` (localized). Never show a stored RWF figure as the price.
2. **Intro offer**: show the seven-day trial only if `Product.SubscriptionInfo.isEligibleForIntroOffer(for: groupID)` is true. Unknown or false hides it. OneLedger data never decides this. Business has no trial.
3. **Intent**: `POST /api/mobile/billing/intents` with `{ workspaceId, productKey }` and the user's bearer token. 200 returns `{ ok, appAccountToken, appleProductId }`. Errors: `403 forbidden` (not the Space owner), `404 not_found` (billing off), `409 already_subscribed`, `409 subscribed_elsewhere`, `409 product_unavailable`, `422 invalid_request`. Show the message; do not open the purchase sheet on any error.
4. **Purchase**: `product.purchase(options: [.appAccountToken(UUID(uuidString: appAccountToken)!)])`.
   - `.success(.verified(tx))`: go to step 5.
   - `.pending` (Ask to Buy / SCA): show "waiting for approval"; do nothing else. The transaction arrives later through `Transaction.updates`.
   - `.userCancelled`: nothing.
   - Unverified result: do not grant anything; do not finish the transaction.
5. **Submit**: `POST /api/mobile/billing/apple/transaction` with `{ signedTransaction: tx.jsonRepresentation-as-JWS (the JWS string) }`. 200 returns `{ ok, status }` where status is `applied`, `duplicate`, `stale` or `skipped`. `await tx.finish()` only after a 200. A non-200 means retry later; nothing is lost because Apple also notifies the server.
6. **Interrupted purchase** (app killed after payment): on every launch, iterate `Transaction.unfinished` and `Transaction.updates` and run step 5 for each. Also listen for `Transaction.updates` for renewals, upgrades and approvals while running.
7. **Restore**: `try await AppStore.sync()`, then step 5 for each of `Transaction.currentEntitlements`. A restore never needs a new intent; the original transaction already carries its token. If the server answers `skipped`, tell the user to contact support (their payment is held for review, not lost).
8. **Show state from the server, never from StoreKit alone**: use the existing `get_space_subscription(workspace)` RPC and the Space's plan. Do not unlock features locally.
9. **Manage / cancel**: `AppStore.showManageSubscriptions(in:)`. Cancelling auto-renewal keeps access until the period end (server status `cancelled`); only expiry, refund or revocation removes it.

## Server contracts

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /api/mobile/billing/intents` | user bearer token | Mint `appAccountToken` (Space owner only; duplicate guard) |
| `POST /api/mobile/billing/apple/transaction` | user bearer token + Apple signature | Submit purchase/restore |
| `POST /api/billing/apple/notifications` | Apple signature only | App Store Server Notifications V2 (set this URL in App Store Connect for production and sandbox) |
| `POST /api/cron/billing-reprocess` | `x-report-cron-secret` | Re-apply parked payloads |
| `POST /api/cron/billing-reconcile` | `x-report-cron-secret` | Compare with Apple's statuses; report only |

All return 404 or a skipped result while their switches are off.

## Environment routing and error states (Phase 3)

- The server reads the environment from the **signed** payload (verified by Apple's library); the client never sends it and cannot influence it.
- A sandbox purchase (Xcode, TestFlight, App Review) is applied **only** if the purchasing Space is on `billing_sandbox_spaces`. For any other Space the server answers `200 { status: "skipped" }` and nothing changes. For App Review, ask the owner to add the demo Space before submission (service-role insert); QA does the same on staging.
- Environments never mix: a sandbox transaction cannot modify, refund or revoke a production subscription, and a sandbox trial does not use up the production trial.
- `skipped` after submit has these causes. Treat all as "payment recorded, access pending support", never as a failure to retry: `no_account_token`, `unknown_purchase_intent`, `subscription_ownership_conflict`, `duplicate_subscription_for_space`, `environment_mismatch`, `sandbox_space_not_allowed`.
- After a 200, refresh entitlement with `get_space_subscription`; do not unlock from StoreKit state. Poll at most a few times; the notification may arrive after the client call.
- Sandbox verification required before enabling: one sandbox purchase, one renewal (accelerated), one cancel, one refund test, one restore, one interrupted purchase, each confirmed in `console_billing_activity` with `environment = sandbox` and **no** change to any non-allowlisted Space.
- Console contract: `docs/billing/console-contract.md`. Isolation rules: `docs/billing/sandbox-isolation.md`.

## Configuration (all unset = off)

| Name | Where | Purpose |
| --- | --- | --- |
| `BILLING_APPLE_ENABLED=true` | Vercel | Route gate |
| `subscription_provider_controls.enabled` (apple) | Database | Master switch; `create_subscription_intent` and the apply function refuse while false |
| `subscription_provider_controls.reconcile_entitlements` | Database | Lets verified subscriptions change `workspace_plans`. Leave false until the owner authorises paid entitlements |
| `APPLE_ROOT_CA_PEM` | Vercel (public cert) | Apple Root CA - G3 (add G2 if Apple's chain requires it) |
| `APPLE_BUNDLE_ID` | Vercel | default `me.oneledger.app` |
| `APPLE_APP_APPLE_ID` | Vercel | Numeric App Store app id; **required for production verification** |
| `BILLING_APPLE_ALLOW_SANDBOX=true` | Vercel | Accept sandbox payloads at all (needed for App Review and TestFlight). **Not sufficient on its own:** the database applies a sandbox event only to a Space on `billing_sandbox_spaces` (see below). Staging: true. Production: false except during App Review |
| `BILLING_APPLE_ONLINE_CHECKS` | Vercel | default on (OCSP revocation); set `false` only for debugging |
| `BILLING_REPROCESS_ENABLED`, `BILLING_RECONCILE_ENABLED` | Vercel | Cron route switches |
| `APPLE_IAP_KEY_P8`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID` | Vercel secret | App Store Server API key for reconciliation |

## Before enabling anything

1. Create the eight products and the group in App Store Connect; configure the seven-day free trial on the Personal and VIP products; confirm RWF price points; complete the Paid Apps Agreement.
2. Run `web/scripts/verify-apple-payload.mts` on a real sandbox notification and transaction. **No genuine Apple payload has been exercised by this repository's tests**; they use fakes. Compare the decoded field names with `web/shared/billing/apple.ts`.
3. Apply migrations `20270216000000`, `20270217000000`, `20270218000000` and `20270219000000` in order (owner authorisation).
4. Only then set the switches, one provider, sandbox first.

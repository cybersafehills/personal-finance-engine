# StoreKit 2 handover

Server and native client are both built and **dark**. The client is `oneledger-mobile/modules/oneledger-store` (Swift) plus `src/features/plan/apple-store.ts`; how it works, and what is and is not proven, is in `storekit-client.md`. What still needs the owner (App Store Connect, signing, switches) is in `owner-decisions.md` and `app-store-connect-setup.md`.

## Registry (one source)

`web/shared/billing/products.ts` (Metro already watches `web/shared`):

| Key | Apple product id | In App Store Connect |
| --- | --- | --- |
| personal_weekly / monthly / yearly | `me.oneledger.personal.weekly` / `.monthly` / `.yearly` | Created and checked 16 December 2026; still `unregistered` in code |
| vip_weekly / monthly / yearly | `me.oneledger.vip.weekly` / `.monthly` / `.yearly` | Created and checked 16 December 2026; still `unregistered` in code |
| business_monthly / yearly | `me.oneledger.business.monthly` / `.yearly` | Created and checked 16 December 2026; still `unregistered` in code |

Subscription group: **OneLedger Membership**, levels Business 1, VIP 2, Personal 3. Do not display or purchase a product whose `appleRegistration` is `unregistered`. The owner flips a product to `registered` only after checking App Store Connect, in a reviewed PR.

## Purchase flow

1. **Quote**: load StoreKit products by id and show `product.displayPrice` (localized). Never show a stored RWF figure as the price.
2. **Intro offer**: show the seven-day trial only if `Product.SubscriptionInfo.isEligibleForIntroOffer(for: groupID)` is true. Unknown or false hides it. OneLedger data never decides this. Business has no trial.
3. **Intent**: `POST /api/mobile/billing/intents` with `{ workspaceId, productKey, currentTransaction? }` (`currentTransaction` is the newest StoreKit transaction JWS for the group, so the server can tell whether this Apple Account already pays for another Space; the body limit is 20 KB) and the user's bearer token. 200 returns `{ ok, appAccountToken, appleProductId }`. Errors: `403 forbidden` (not the Space owner), `404 not_found` (billing off), `409 already_subscribed`, `409 subscribed_elsewhere`, `409 product_unavailable`, `409 apple_account_in_use` (this Apple Account already pays for another Space), `422 invalid_request`. An intent is valid for 3 days (it was 30 minutes), judged against the transaction's own purchase time, so a purchase left waiting for approval or interrupted still counts. Show the message; do not open the purchase sheet on any error.
4. **Purchase**: `product.purchase(options: [.appAccountToken(UUID(uuidString: appAccountToken)!)])`.
   - `.success(.verified(tx))`: go to step 5.
   - `.pending` (Ask to Buy / SCA): show "waiting for approval"; do nothing else. The transaction arrives later through `Transaction.updates`.
   - `.userCancelled`: nothing.
   - Unverified result: do not grant anything; do not finish the transaction.
5. **Submit**: `POST /api/mobile/billing/apple/transaction` with `{ signedTransaction: tx.jsonRepresentation-as-JWS (the JWS string) }`. 200 returns `{ ok, status, detail }` where status is `applied`, `duplicate`, `stale` or `skipped`; `409 belongs_to_another_account` means a different OneLedger account owns that Apple subscription (do not finish it). `await tx.finish()` only after a 200. A non-200 means retry later; nothing is lost because Apple also notifies the server.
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
- `skipped` after submit has these causes. Treat all as "payment recorded, access pending support", never as a failure to retry: `no_account_token`, `unknown_purchase_intent`, `subscription_ownership_conflict`, `duplicate_subscription_for_space`, `environment_mismatch`, `sandbox_space_not_allowed`, `sandbox_disabled` (Phase 4: the database sandbox switch is off).
- After a 200, refresh entitlement with `get_space_subscription`; do not unlock from StoreKit state. Poll at most a few times; the notification may arrive after the client call.
- Sandbox verification required before enabling: one sandbox purchase, one renewal (accelerated), one cancel, one refund test, one restore, one interrupted purchase, each confirmed in `console_billing_activity` with `environment = sandbox` and **no** change to any non-allowlisted Space.
- Console contract: `docs/billing/console-contract.md`. Isolation rules: `docs/billing/sandbox-isolation.md`.

`GET /api/mobile/config` reports `subscriptions: true` only when `BILLING_APPLE_ENABLED` is on **and** `APPLE_ROOT_CA_PEM` is set; the app sells nothing otherwise.

## Configuration (all unset = off)

| Name | Where | Purpose |
| --- | --- | --- |
| `BILLING_APPLE_ENABLED=true` | Vercel | Route gate |
| `subscription_provider_controls.enabled` (apple) | Database | Master switch; `create_subscription_intent` and the apply function refuse while false |
| `subscription_provider_controls.reconcile_entitlements` | Database | Lets verified subscriptions change `workspace_plans`. Leave false until the owner authorises paid entitlements |
| `APPLE_ROOT_CA_PEM` | Vercel (public cert) | Apple Root CA - G3 (add G2 if Apple's chain requires it) |
| `APPLE_BUNDLE_ID` | Vercel | default `me.oneledger.app` |
| `APPLE_APP_APPLE_ID` | Vercel | Numeric App Store app id; **required for production verification** |
| `subscription_provider_controls.allow_sandbox` (apple) | Database (Phase 4) | Second, independent sandbox switch. **Off by default.** Sandbox events are refused (`sandbox_disabled`) unless this is on, in addition to the flag below and the allowlist. Staging: on. Production: off except during an App Review window |
| `BILLING_APPLE_ALLOW_SANDBOX=true` | Vercel | Accept sandbox payloads at all (needed for App Review and TestFlight). **Not sufficient on its own:** the database applies a sandbox event only to a Space on `billing_sandbox_spaces` (see below). Staging: true. Production: false except during App Review |
| `BILLING_APPLE_ONLINE_CHECKS` | Vercel | default on (OCSP revocation); set `false` only for debugging |
| `BILLING_REPROCESS_ENABLED`, `BILLING_RECONCILE_ENABLED` | Vercel | Cron route switches |
| `APPLE_IAP_KEY_P8`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID` | Vercel secret | App Store Server API key for reconciliation |

## Before enabling anything

1. Create the eight products and the group in App Store Connect; configure the seven-day free trial on the Personal and VIP products; confirm RWF price points; complete the Paid Apps Agreement.
2. Run `web/scripts/verify-apple-payload.mts` on a real sandbox notification and transaction. **No genuine Apple payload has been exercised by this repository's tests**; they use fakes. Compare the decoded field names with `web/shared/billing/apple.ts`.
3. Apply migrations `20270315000000`, `20270315000100`, `20270315000200`, `20270315000300` and `20270315000400` in order (owner authorisation). **Merging the PR applies them automatically** through the Supabase deploy workflow; see `phase4-handover.md`.
4. Only then set the switches, one provider, sandbox first.

## Phase 4 additions for the native client

- **Sign-in assurance (security PRs #428 / #433).** When #428 is live, a signed-in user who has enrolled two-step verification but is on a password-only session gets `401 mfa_required` from any call that reaches the database as that user. `POST /api/mobile/billing/intents` does (it calls `create_subscription_intent` with the user's session). Treat that 401 as "ask the user to complete the code, then retry", **not** as a billing failure, and never open the purchase sheet on it. A user without two-step is unaffected.
- **Restore and notifications are not blocked by that gate.** `POST /api/mobile/billing/apple/transaction` verifies the user, then writes with the service role after checking Apple's signature, so it is not covered by #428. This is intentional for restore (a payment must never be lost) and low risk: the payload is Apple-signed and tied to an intent the Space owner minted. The security workstream decides whether to add an assurance check there; billing does not depend on it.
- **App Review.** Prefer a review build that points at staging. If it must point at production, the owner enables the dedicated review Space with `supabase/ops/app_review_sandbox_space.sql` for the review window only; see `app-review-test-account.md`. A purchase made outside that window is answered `200 { status: "skipped" }` and changes nothing; the app must show "payment recorded, access pending", not an error.
- **Do not show Business as buyable until it is.** The Business "Authorised users" count (3 including the owner, or owner plus 3) is an open owner decision (`commercial-policy-matrix.md`). Do not hard-code either number in the paywall; read it from the plan policy.

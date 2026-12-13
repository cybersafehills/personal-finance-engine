# Billing engine (dark)

Status: built, tested, **off**. No payment is processed, no price is live, no entitlement is enforced from this work. Migration `20270216000000` is not applied to production.

## What was already on main, and what this adds

Main already had the **state boundary** from Growth V2 (PR #405, migration `20270211000100`): provider master switches (`subscription_provider_controls`, all off), owner-only purchase intents, `verified_subscriptions` (one current subscription per Space), idempotent `subscription_provider_events`, one-trial-per-customer history, the plan to tier mapping (personal to `personal_plus`, vip to `household`, business to `business`), a tier writer gated by `reconcile_entitlements`, an expiry sweep and a console read. An earlier version of this work duplicated that with parallel tables; it was rebuilt on top of it. **Nothing here owns subscription state.**

This work adds the provider side the boundary was waiting for:

| Piece | File | Notes |
| --- | --- | --- |
| Product registry (authoritative) | `web/shared/billing/products.ts` | Eight products, Apple ids `me.oneledger.<plan>.<interval>`, all `unregistered` until the owner confirms them in App Store Connect. Same keys as `subscription_products.id`. Read by web, mobile (Metro watches `web/shared`) and tests. |
| Prepared price version | `web/shared/billing/pricing.ts` | Annual = ten months. `approval: null`, so not publishable. Live prices unchanged. |
| Event translation | `web/shared/billing/lifecycle.ts` | Provider fact to `apply_verified_subscription_event` arguments (grace, retry, cancel, refund, revoke). Pure. |
| Apple mapping | `web/shared/billing/apple.ts` | ASSN V2 notification type and subtype to events. |
| JWS verification | `web/lib/billing/apple-jws.ts` | ES256, x5c chain to a **pinned** Apple root, validity, signature. Fails closed. |
| Pipeline | `web/lib/billing/process-apple.ts` | Verify, bundle check, translate, apply through the RPC, ledger, audit, trial conflict handling. I/O injected. |
| Trial rules | `web/shared/billing/trials.ts` | Apple's offer eligibility is never overridden; conflicts are flagged. User and workspace history; Business has no trial. |
| Reconciliation | `web/shared/billing/reconcile.ts` | Compares `verified_subscriptions` with provider statuses. Report only. |
| Ledger and audit | `supabase/migrations/20270216000000_billing_ledger_and_audit.sql` | `billing_transactions`, `billing_audit_log`: append-only, service role only. |
| Routes | `web/app/api/billing/apple/notifications`, `web/app/api/mobile/billing/{intents,apple/transaction}` | 404 unless `BILLING_APPLE_ENABLED=true`; the database switch must also be on. |

## Status translation

| Provider fact | Stored status | Why |
| --- | --- | --- |
| Purchase / renewal | `active` (`trialing` for a free intro offer) | |
| Auto-renew off | `cancelled` | The boundary treats it as paid until `period_end`. |
| Payment failed, grace period | `active`, `period_end` = grace end | Access until grace ends, with no new status. A later renewal replaces the period. |
| Payment failed, no grace / grace over | `past_due` | Keeps the Space's single slot; grants no paid tier. |
| Expired | `expired` | |
| Refund / revoke | `refunded` / `revoked` | |
| Downgrade at next renewal | no change | The new product arrives with the renewal. |

## Flags and configuration (all unset = off)

`BILLING_APPLE_ENABLED` (route gate), `subscription_provider_controls.enabled` (database master switch) and `.reconcile_entitlements` (writes `workspace_plans`), `BILLING_ENTITLEMENTS_ENABLED` and `BILLING_IREMBO_ENABLED` (reserved), `APPLE_ROOT_CA_PEM` (Apple Root CA - G3), `APPLE_BUNDLE_ID` (default `me.oneledger.app`). Plan limits stay governed by `plan_enforcement_controls.enforce`.

## Behaviour to know about

- **Apple trial vs. the database's one-trial rule.** The database refuses a second trial per customer (`trial_already_used`). Apple is authoritative, so if Apple granted a trial the pipeline applies it as `active` for that period and writes an audit row with `needs_review`. The customer is never left paying Apple with no access.
- **Duplicate payment.** A second current subscription for the same Space hits `one_current_subscription_per_space`. The event is skipped, audited with `needs_review`, and not retried. Refunding or cancelling the extra one is an operator action.
- **Unattributable events.** A notification with no `appAccountToken` cannot be tied to a Space and is audited, not applied.
- **Idempotency** is the database's: replayed event ids return `duplicate`; older events return `stale`.

## Not built (needs an external decision or fact)

| Item | Why |
| --- | --- |
| IremboPay checkout and webhook | Recurring-billing support and webhook signature scheme are unconfirmed. `irembo` is already a valid provider in the schema; implement an adapter that produces `BillingEvent`s. |
| Google Play Billing | Future. `google` is a valid provider and `googleProductId` is reserved. |
| Apple Get All Subscription Statuses job | Needs App Store Server API credentials. `reconcile()` is ready for its output. |
| Console views of the ledger and audit log | `console_subscription_operations` exists for states and events; adding ledger/audit needs a console change. |
| Apple leaf-certificate OID and OCSP checks | Chain to the pinned root and signature are verified; see `handover.md`. |
| Prices on ledger rows | Add `price`/`currency` once a real sandbox transaction confirms the fields. |
| Scheduling `expire_verified_subscriptions` | A release action the boundary deliberately leaves out. |

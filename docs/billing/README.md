# Billing engine (dark)

> **2027 catalogue:** Free / Personal $0.99 / Business $5.99, monthly only, VIP retired from sale, unlimited transactions on every plan, and OneLedger Credits. See [three-plan-credits.md](three-plan-credits.md). Only `personal_monthly` and `business_monthly` are for sale (`saleStatus`, `subscription_product_sale`).

Status: built, tested, **off**. No payment is processed, no price is live, no entitlement is enforced from this work. Migration `20270315000000` is not applied to production.

## What was already on main, and what this adds

Main already had the **state boundary** from Growth V2 (PR #405, migration `20270211000100`): provider master switches (`subscription_provider_controls`, all off), owner-only purchase intents, `verified_subscriptions` (one current subscription per Space), idempotent `subscription_provider_events`, one-trial-per-customer history, the plan to tier mapping (personal to `personal_plus`, vip to `household`, business to `business`), a tier writer gated by `reconcile_entitlements`, an expiry sweep and a console read. An earlier version of this work duplicated that with parallel tables; it was rebuilt on top of it. **Nothing here owns subscription state.**

This work adds the provider side the boundary was waiting for:

| Piece | File | Notes |
| --- | --- | --- |
| Product registry (authoritative) | `web/shared/billing/products.ts` | Eight products, Apple ids `me.oneledger.<plan>.<interval>`, all `registered` since 16 December 2026 (owner approved). Same keys as `subscription_products.id`. Read by web, mobile (Metro watches `web/shared`) and tests. |
| Prepared price version | `web/shared/billing/pricing.ts` | Annual = ten months. `approval: null`, so not publishable. Live prices unchanged. |
| Event translation | `web/shared/billing/lifecycle.ts` | Provider fact to `apply_verified_subscription_event` arguments (grace, retry, cancel, refund, revoke). Pure. |
| Apple mapping | `web/shared/billing/apple.ts` | ASSN V2 notification type and subtype to events. |
| Apple verification | `web/lib/billing/apple-verifier.ts` | Wraps **Apple's official App Store Server Library** (chain to a pinned root, Apple extension OIDs, validity, OCSP revocation, bundle id, app id, environment). We add environment routing and gating (`apple-env.ts`). The earlier custom verifier was removed. |
| Pipeline | `web/lib/billing/process-apple.ts` | Verify, bundle check, translate, apply through the RPC, ledger, audit, trial conflict handling. I/O injected. |
| Trial rules | `web/shared/billing/trials.ts` | Apple's offer eligibility is never overridden; conflicts are flagged. User and workspace history; Business has no trial. |
| Reconciliation | `web/shared/billing/reconcile.ts`, `web/lib/billing/apple-status.ts`, `app/api/cron/billing-reconcile` | Compares `verified_subscriptions` with Apple's Get All Subscription Statuses (official API client, injected). Report only; a discrepancy becomes an audit row flagged for review. |
| Recovery | `billing_parked_events` (migration `20270315000100`), `reprocessParked`, `app/api/cron/billing-reprocess` | A verified payload that cannot be applied is parked, never discarded, and re-applied through the same verification once the cause is fixed. No manual entitlement edit exists. |
| Duplicate-purchase guard | `create_subscription_intent` (replaced in `20270315000100`) | Refuses before purchase: same plan already held, or subscribed through another provider. |
| Expiry | `expire_verified_subscriptions` (replaced in `20270315000100`) | Same selection and locking, now with per-Space failure isolation and an audit row. Schedule template: `supabase/scheduling/activate_billing_workers.sql` (not installed). |
| Console reads | `console_billing_overview/_review_queue/_activity`, `view_billing` permission, `platform/lib/console/billing.ts` | Aggregate and masked; MFA; no payloads; no write path. UI page not built (console v4 is another agent's area). |
| Providers | `web/shared/billing/providers.ts` | Adapter contract, Google Play mapping (synthetic fixtures, unwired), IremboPay refuses until its contract is confirmed. |
| Ledger and audit | `supabase/migrations/20270315000000_billing_ledger_and_audit.sql` | `billing_transactions`, `billing_audit_log`: append-only, service role only. |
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
| Console views of the ledger and audit log | `console_subscription_operations` exists for states and events; adding ledger/audit needs a console change. |
| Proof against genuine Apple payloads | All tests use fakes. `web/scripts/verify-apple-payload.mts` must be run on a real sandbox payload. |
| Prices on ledger rows | Add `price`/`currency` once a real sandbox transaction confirms the fields. |
| Installing the schedules | `supabase/scheduling/activate_billing_workers.sql` is a template; a release action. |
| Console UI page | Read RPCs and typed module exist; page left to the console v4 owner. |
| Gating of catalogue features with no entitlement | See `entitlement-audit.md`. |

## Phase 4 documents
- `commercial-policy-matrix.md`: the proposed policy, verified, with conflicts.
- `entitlement-audit.md`: the eight features classified; `business-cash-flow-spec.md`: the missing Business feature.
- `app-review-test-account.md` and `supabase/ops/app_review_sandbox_space.sql`: the review account runbook.
- `staging-isolation.md`: requirements for the staging workstream.
- `unresolved-events.md`: 30/90-day escalation.
- `phase4-handover.md`: validation evidence, migration compatibility, configuration inventory, activation and rollback, recommendations.

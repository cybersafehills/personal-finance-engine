# Platform Console billing contract (for the Console V4 agent)

All read-only Postgres RPCs, `security definer`, granted to `authenticated`, which then call `console_assert('view_billing')`.
Permission `view_billing`: `platform_owner`, `platform_admin`, `finance_admin`. **MFA (aal2) is required.** A signed-in
non-staff user gets `not_authorized`; staff without the permission get `not_authorized`; aal1 gets `mfa_required`.
There is **no write path** and no entitlement edit: recovery is by re-verifying the stored provider payload.

Typed client: `platform/lib/console/billing.ts`. No page exists yet; this is the contract for building it.

| RPC | Purpose | Response (all ids masked `...last4`, no payloads, no user ids) |
| --- | --- | --- |
| `console_billing_overview()` | Subscription overview, trials, expiring, revenue estimate | `by_status[{provider,status,subscriptions}]`, `trials_active`, `expiring_7d`, `by_product[{product_id,subscriptions}]`, `sandbox_subscriptions`, `estimated_monthly_recurring_rwf`, `revenue_basis`. **Production only** except `sandbox_subscriptions`. |
| `console_billing_review_queue(p_limit)` | Recovery incidents and duplicate/conflict flags | `parked[{id,provider,kind,reason,attempts,last_reason,created_at,age_days,subscription_ref}]`, `flagged[{at,provider,action,trial_conflict,subscription_ref}]` |
| `console_billing_activity(p_limit)` | Lifecycle events, refunds/revocations, failures | `transactions[{recorded_at,provider,kind,product_key,environment,period_end,subscription_ref}]`, `refunds_and_revocations[...production only]`, `payment_failures`, `event_outcomes[{provider,environment,outcome,events}]`, `audit_actions[{action,occurrences}]` |

Reasons you will see in `parked.reason` / audit actions: `unknown_purchase_intent`, `subscription_ownership_conflict`,
`owner_required`, `duplicate_subscription_for_space`, `no_account_token`, `environment_mismatch`,
`purchase_intent_expired_or_mismatched`. `reconcile:*` audit actions are provider discrepancies (`reconcile:status_mismatch`,
`reconcile:missing_local`, ...).

Not yet provided (needs an owner decision on scope before building): a per-discrepancy reconciliation list RPC (today
discrepancies are visible as flagged audit rows), and a console action to trigger reprocessing (the reprocess worker is the only path).
Any such action must go through the existing console approval and audit pattern, never edit `workspace_plans` directly.

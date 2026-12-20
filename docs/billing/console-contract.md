# Platform Console billing contract (for the Console V4 agent)

All read-only Postgres RPCs, `security definer`, granted to `authenticated`, which then call `console_assert('view_billing')`.
Permission `view_billing`: `platform_owner`, `platform_admin`, `finance_admin`. **MFA (aal2) is required.** A signed-in
non-staff user gets `not_authorized`; staff without the permission get `not_authorized`; aal1 gets `mfa_required`.
There is **no write path** and no entitlement edit: recovery is by re-verifying the stored provider payload.

Typed client: `platform/lib/console/billing.ts`. No page exists yet; this is the contract for building it.

| RPC | Purpose | Response (all ids masked `...last4`, no payloads, no user ids) |
| --- | --- | --- |
| `console_billing_overview()` | Subscription overview, trials, expiring, revenue estimate | `by_status[{provider,status,subscriptions}]`, `trials_active`, `expiring_7d`, `by_product[{product_id,subscriptions}]`, `sandbox_subscriptions`, `estimated_monthly_recurring_rwf`, `revenue_basis`. **Production only** except `sandbox_subscriptions`. |
| `console_billing_review_queue(p_limit)` | Recovery incidents and duplicate/conflict flags, with 30/90-day escalation | `parked[{id,provider,kind,reason,attempts,last_reason,created_at,age_days,escalation,review_decision,reviewed_at,subscription_ref}]` where `escalation` is `null`, `flagged` (30 days) or `review_required` (90 days, no review since); `escalation_counts{flagged,review_required}`; `flagged[{at,provider,action,trial_conflict,subscription_ref}]` |
| `console_billing_sandbox_spaces()` (**new, Phase 4**) | Restricted read-only view of the sandbox boundary | `sandbox_enabled` (the database switch), `spaces[{space_ref,note,added_at,holds_production_subscription,sandbox_subscriptions}]`, `recent_changes[{at,action,space_ref}]`, `access`. `space_ref` is `...last4`; the note is operator text and must never contain an identifier. **Each call writes a `console_audit_events` row** (`billing.sandbox_spaces_read`). |
| `console_billing_activity(p_limit)` | Lifecycle events, refunds/revocations, failures | `transactions[{recorded_at,provider,kind,product_key,environment,period_end,subscription_ref}]`, `refunds_and_revocations[...production only]`, `payment_failures`, `event_outcomes[{provider,environment,outcome,events}]`, `audit_actions[{action,occurrences}]` |

Reasons you will see in `parked.reason` / audit actions: `unknown_purchase_intent`, `subscription_ownership_conflict`,
`owner_required`, `duplicate_subscription_for_space`, `no_account_token`, `environment_mismatch`,
`purchase_intent_expired_or_mismatched`. `reconcile:*` audit actions are provider discrepancies (`reconcile:status_mismatch`,
`reconcile:missing_local`, ...).

## Remaining interface contract: reconciliation discrepancies (not built; for the Console V4 agent)

Today the reconcile worker (`POST /api/cron/billing-reconcile`) only **reports**: each discrepancy is an audit row with
`action = 'reconcile:<kind>'`, `original_transaction_id = <subscription ref>`, `detail = { local, remote, needs_review }`, and one
`reconcile:api_error` row per failed lookup. Kinds (`web/shared/billing/reconcile.ts`): `missing_local`, `missing_remote`,
`status_mismatch`, `product_mismatch`, `period_mismatch`.

Proposed read-only RPC, same rules as the others (`console_assert('view_billing')`, aal2, masked, no payloads, no write path):

```
console_billing_reconciliation(p_limit integer default 50) returns jsonb
{
  "summary": { "open_by_kind": [{ "kind": "status_mismatch", "count": 3 }], "oldest_age_days": 12, "api_errors_7d": 0 },
  "discrepancies": [{
    "at": "...", "provider": "apple", "kind": "status_mismatch",
    "subscription_ref": "...ab12", "environment": "production",
    "local": "active", "remote": "expired", "age_days": 2
  }]
}
```
Source: `billing_audit_log` rows where `action like 'reconcile:%'`, newest first, limit clamped to 1..200; `environment` joined from
`verified_subscriptions`. **No acknowledgement or fix action is part of this contract.** A correction must go through the
provider path (`toVerifiedEvent` to `apply_verified_subscription_event`), never edit `workspace_plans`. Build it only
after the reconcile worker has produced real rows (it is dark, so today there would be none); the console page should say
"No data" until then.

Console V4 owns the pages. This repository provides the RPCs and `platform/lib/console/billing.ts` types. Page work for
`console_billing_sandbox_spaces` and the escalation fields is for that agent; nothing here duplicates its interface work.

## Not provided on purpose
A console action to record the 90-day review (today `billing_record_review` is service-role only, run by the owner), and a
console action to trigger reprocessing. Either would need a new permission, the existing approval pattern and audit rows.

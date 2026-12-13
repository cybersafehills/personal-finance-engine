# shellcheck shell=bash
# Sourced by run_migration_tests.sh before growth_v2.sh: uses pass/fail, as_user,
# USER_A (a workspace owner) and USER_B (not a member). Disposable databases only.
# Covers the ledger and audit log (20270216000000) and the contract web/shared/billing
# relies on when it drives apply_verified_subscription_event (20270211000100).
echo "=== Billing ledger, audit and adapter contract (dark) ==="

bill_sql() { psql -d pfe_rls -t -A -c "set role $1; $2" 2>&1 | tr '\n' ' '; }
bill_psql() { psql -d pfe_rls -t -A -c "$1" 2>&1 | tr '\n' ' '; }
bill_expect() { if printf '%s' "$2" | grep -q "$3"; then pass "Billing: $1"; else fail "Billing: $1 (got: $2)"; fi; }

for t in billing_transactions billing_audit_log; do
  bill_expect "signed-in users cannot read $t" "$(bill_sql authenticated "select count(*) from public.$t;")" "permission denied"
  bill_expect "anon cannot read $t" "$(bill_sql anon "select count(*) from public.$t;")" "permission denied"
done
bill_expect "signed-in users cannot write the ledger" "$(bill_sql authenticated "select public.billing_record_transaction('apple','x','x','vip_yearly','purchase','sandbox',null,null);")" "permission denied"
bill_expect "signed-in users cannot write the audit log" "$(bill_sql authenticated "select public.billing_record_audit('apple','x','x','{}');")" "permission denied"

bill_psql "set role service_role; select public.billing_record_transaction('apple','tx-1','orig-1','vip_yearly','purchase','sandbox',now(),now()+interval '1 year'); select public.billing_record_transaction('apple','tx-1','orig-1','vip_yearly','purchase','sandbox',now(),now());" >/dev/null
BILL_ROWS="$(psql -d pfe_rls -t -A -c "select count(*) from public.billing_transactions where transaction_id = 'tx-1';")"
if [ "$BILL_ROWS" = "1" ]; then pass "Billing: recording the same transaction twice leaves one ledger row"; else fail "Billing: ledger rows for tx-1: $BILL_ROWS"; fi
bill_expect "the ledger refuses an unknown product" "$(bill_sql service_role "select public.billing_record_transaction('apple','tx-2','orig-1','business_weekly','purchase','sandbox',null,null);")" "foreign key"
bill_expect "the ledger is append-only" "$(bill_psql "update public.billing_transactions set kind = 'x';")" "append-only"
bill_expect "the ledger cannot be truncated" "$(bill_psql "truncate public.billing_transactions;")" "append-only"
bill_expect "service_role cannot rewrite the ledger" "$(bill_sql service_role "update public.billing_transactions set kind = 'x';")" "permission denied"
bill_psql "set role service_role; select public.billing_record_audit('apple','orig-1','event:purchase','{\"needs_review\":true}');" >/dev/null
bill_expect "the audit log is append-only" "$(bill_psql "delete from public.billing_audit_log;")" "append-only"
BILL_REVIEW="$(psql -d pfe_rls -t -A -c "select count(*) from public.billing_audit_log where detail ->> 'needs_review' = 'true';")"
if [ "$BILL_REVIEW" = "1" ]; then pass "Billing: an audit entry can be flagged for review"; else fail "Billing: review rows: $BILL_REVIEW"; fi

# Parked events: service role only, idempotent, never deleted.
bill_expect "signed-in users cannot read parked events" "$(bill_sql authenticated "select count(*) from public.billing_parked_events;")" "permission denied"
bill_expect "signed-in users cannot park an event" "$(bill_sql authenticated "select public.billing_park_event('apple','e','o','r','notification','x');")" "permission denied"
bill_psql "set role service_role; select public.billing_park_event('apple','park-1','orig-p','unknown_purchase_intent','notification','payload'); select public.billing_park_event('apple','park-1','orig-p','again','notification','payload2');" >/dev/null
BILL_PARKED="$(psql -d pfe_rls -t -A -c "select count(*) || ':' || min(reason) from public.billing_parked_events where event_id = 'park-1';")"
if [ "$BILL_PARKED" = "1:unknown_purchase_intent" ]; then pass "Billing: parking the same event twice keeps the first payload"; else fail "Billing: parked rows were $BILL_PARKED"; fi
bill_expect "a parked event cannot be deleted" "$(bill_psql "delete from public.billing_parked_events;")" "append-only"
bill_psql "set role service_role; select public.billing_note_parked_attempt((select id from public.billing_parked_events where event_id='park-1'), 'still no intent'); select public.billing_resolve_parked_event((select id from public.billing_parked_events where event_id='park-1'), 'applied');" >/dev/null
BILL_PARKED2="$(psql -d pfe_rls -t -A -c "select status || ':' || attempts || ':' || resolution from public.billing_parked_events where event_id = 'park-1';")"
if [ "$BILL_PARKED2" = "resolved:1:applied" ]; then pass "Billing: a parked event records attempts and its resolution"; else fail "Billing: parked state $BILL_PARKED2"; fi

# The adapter contract, driven through the real boundary. Local test controls only.
BILL_WS="$(psql -d pfe_rls -t -A -c "select workspace_id from public.workspace_memberships where user_id = '$USER_A' and role = 'owner' and status = 'active' limit 1;" | head -1)"
BILL_WS_B="$(psql -d pfe_rls -t -A -c "select workspace_id from public.workspace_memberships where user_id = '$USER_B' and role = 'owner' and status = 'active' limit 1;" | head -1)"
psql -d pfe_rls -c "update public.subscription_provider_controls set enabled = true, reconcile_entitlements = true where provider in ('apple','irembo');" >/dev/null
BILL_INTENT="$(as_user "$USER_A" "select public.create_subscription_intent('$BILL_WS','vip_yearly','apple');" | tail -1)"
bill_apply() { # <intent> <ref> <product> <status> <period_end offset> <event id> <occurred offset>
  psql -d pfe_rls -t -A -c "set role service_role; select public.apply_verified_subscription_event('$1','apple','$6','$2','$3','$4',now() + interval '$5',now() + interval '$7');" 2>&1 | tail -1
}
bill_err() { # <intent> <ref> <product> <status> <period_end offset> <event id> <occurred offset>: the refusal message, or "no error"
  psql -d pfe_rls -t -A -c "set role service_role; do \$\$ begin perform public.apply_verified_subscription_event('$1','apple','$6','$2','$3','$4',now() + interval '$5',now() + interval '$7'); raise notice 'RESULT=no error'; exception when others then raise notice 'RESULT=%', sqlerrm; end \$\$;" 2>&1 | grep -o 'RESULT=.*' | head -1
}
bill_plan() { psql -d pfe_rls -t -A -c "select plan from public.workspace_plans where workspace_id = '$1';"; }

# Trial abuse: a second trial for the same customer is refused even on another plan or interval.
bill_expect "a first trial applies" "$(bill_apply "$BILL_INTENT" orig-bill vip_yearly trialing '7 days' b-0 '-300 minutes')" "applied"
bill_expect "a purchase after the trial applies" "$(bill_apply "$BILL_INTENT" orig-bill vip_yearly active '1 year' b-1 '-290 minutes')" "applied"
bill_expect "the commercial VIP plan becomes the Household tier" "$(bill_plan "$BILL_WS")" "household"
bill_expect "a plan change keeps one subscription and maps Personal to personal_plus" "$(bill_apply "$BILL_INTENT" orig-bill personal_monthly active '1 month' b-1b '-280 minutes')" "applied"
bill_expect "Personal maps to personal_plus" "$(bill_plan "$BILL_WS")" "personal_plus"
bill_expect "Business maps to business" "$(bill_apply "$BILL_INTENT" orig-bill business_yearly active '1 year' b-1c '-270 minutes') $(bill_plan "$BILL_WS")" "business"

# Grace is active with the grace end as the period end.
bill_expect "grace is applied as active until the grace end" "$(bill_apply "$BILL_INTENT" orig-bill business_yearly active '16 days' b-2 '-260 minutes')" "applied"
BILL_STATE="$(psql -d pfe_rls -t -A -c "select status || ':' || case when period_end < now() + interval '17 days' then 'short' else 'long' end from public.verified_subscriptions where provider_subscription_id = 'orig-bill';")"
if [ "$BILL_STATE" = "active:short" ]; then pass "Billing: a grace period shortens access to the grace end"; else fail "Billing: state after grace was '$BILL_STATE'"; fi
bill_expect "billing retry is past_due" "$(bill_apply "$BILL_INTENT" orig-bill business_yearly past_due '16 days' b-3 '-250 minutes')" "applied"
bill_expect "past_due grants no paid tier" "$(bill_plan "$BILL_WS")" "free"
bill_expect "a replayed event is a duplicate" "$(bill_apply "$BILL_INTENT" orig-bill business_yearly past_due '16 days' b-3 '-250 minutes')" "duplicate"
bill_expect "an older event is stale" "$(bill_apply "$BILL_INTENT" orig-bill business_yearly expired '1 day' b-4 '-400 minutes')" "stale"
bill_expect "recovery after billing retry restores access" "$(bill_apply "$BILL_INTENT" orig-bill business_yearly active '1 year' b-3b '-240 minutes') $(bill_plan "$BILL_WS")" "business"

# Duplicate-purchase guard before purchase initiation.
bill_expect "buying the plan already held is refused before purchase" "$(as_user "$USER_A" "select public.create_subscription_intent('$BILL_WS','business_yearly','apple');" 2>&1)" "already_subscribed"
bill_expect "a second provider for a subscribed Space is refused before purchase" "$(as_user "$USER_A" "select public.create_subscription_intent('$BILL_WS','business_monthly','irembo');" 2>&1)" "space_already_subscribed_elsewhere"
BILL_CHANGE="$(as_user "$USER_A" "select public.create_subscription_intent('$BILL_WS','vip_yearly','apple');" 2>&1 | tail -1)"
if printf '%s' "$BILL_CHANGE" | grep -Eq '^[0-9a-f-]{36}$'; then pass "Billing: a plan change within the same provider is still allowed"; else fail "Billing: plan-change intent was '$BILL_CHANGE'"; fi

# Ownership and cross-Space isolation.
bill_expect "a non-owner cannot start a subscription for a Space" "$(as_user "$USER_B" "select public.create_subscription_intent('$BILL_WS','vip_yearly','apple');" 2>&1)" "owner_required"
BILL_INTENT_B="$(as_user "$USER_B" "select public.create_subscription_intent('$BILL_WS_B','personal_monthly','apple');" | tail -1)"
bill_expect "an attacker's intent cannot take over another Space's subscription" "$(bill_err "$BILL_INTENT_B" orig-bill personal_monthly active '1 month' x-1 '-230 minutes')" "subscription_ownership_conflict"
bill_expect "the victim Space keeps its plan" "$(bill_plan "$BILL_WS")" "business"
bill_expect "the attacker Space gained nothing" "$(bill_plan "$BILL_WS_B")" "free"

# Refund and expiry through the hardened sweep.
bill_expect "a refund applies" "$(bill_apply "$BILL_INTENT" orig-bill business_yearly refunded '1 year' b-5 '-220 minutes')" "applied"
bill_expect "a refund removes paid access" "$(bill_plan "$BILL_WS")" "free"
BILL_TRIAL2="$(as_user "$USER_A" "select public.create_subscription_intent('$BILL_WS','personal_weekly','apple');" | tail -1)"
bill_expect "a second trial is refused after plan and interval switching" "$(bill_err "$BILL_TRIAL2" orig-bill-2 personal_weekly trialing '7 days' t-1 '-210 minutes')" "trial_already_used"
bill_expect "a new paid subscription applies" "$(bill_apply "$BILL_TRIAL2" orig-bill-2 personal_weekly active '7 days' t-2 '-200 minutes')" "applied"
psql -d pfe_rls -c "update public.verified_subscriptions set period_end = now() - interval '1 hour' where provider_subscription_id = 'orig-bill-2';" >/dev/null
BILL_EXPIRED="$(psql -d pfe_rls -t -A -c "set role service_role; select public.expire_verified_subscriptions();" | tail -1)"
if [ "$BILL_EXPIRED" -ge 1 ] 2>/dev/null; then pass "Billing: the expiry sweep expires a subscription past its end"; else fail "Billing: sweep returned '$BILL_EXPIRED'"; fi
bill_expect "an expired subscription returns the Space to free" "$(bill_plan "$BILL_WS")" "free"
BILL_EXPIRY_AUDIT="$(psql -d pfe_rls -t -A -c "select count(*) from public.billing_audit_log where action = 'expiry:expired' and original_transaction_id = 'orig-bill-2';")"
if [ "$BILL_EXPIRY_AUDIT" = "1" ]; then pass "Billing: expiry is audited"; else fail "Billing: expiry audit rows $BILL_EXPIRY_AUDIT"; fi
BILL_EXPIRED2="$(psql -d pfe_rls -t -A -c "set role service_role; select public.expire_verified_subscriptions();" | tail -1)"
if [ "$BILL_EXPIRED2" = "0" ]; then pass "Billing: running the sweep again is a no-op"; else fail "Billing: second sweep expired $BILL_EXPIRED2"; fi

psql -d pfe_rls -c "update public.subscription_provider_controls set enabled = false, reconcile_entitlements = false where provider in ('apple','irembo');" >/dev/null

# Console reads: RBAC, MFA and no payloads.
bill_expect "console billing: staff without view_billing are refused" "$(console_call "$CON_SUPPORT" aal2 "select public.console_billing_overview();")" "not_authorized"
bill_expect "console billing: MFA is required" "$(console_call "$CON_OWNER" aal1 "select public.console_billing_overview();")" "mfa_required"
bill_expect "console billing: signed-in non-staff are refused" "$(console_call "$USER_A" aal2 "select public.console_billing_review_queue();")" "not_authorized"
bill_expect "console billing: an authorised role reads the overview" "$(console_call "$CON_OWNER" aal2 "select public.console_billing_overview();")" "estimated_monthly_recurring_rwf"
BILL_QUEUE="$(console_call "$CON_OWNER" aal2 "select public.console_billing_review_queue(10)::text || public.console_billing_activity(10)::text;")"
if printf '%s' "$BILL_QUEUE" | grep -q "signed_payload\|payload2"; then fail "Billing: console output leaked a payload"; else pass "Billing: console review and activity views never include payloads"; fi

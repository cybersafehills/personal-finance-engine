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

# The status translation in web/shared/billing/lifecycle.ts, run through the real boundary.
BILL_WS="$(psql -d pfe_rls -t -A -c "select workspace_id from public.workspace_memberships where user_id = '$USER_A' and role = 'owner' and status = 'active' limit 1;" | head -1)"
psql -d pfe_rls -c "update public.subscription_provider_controls set enabled = true where provider = 'apple';" >/dev/null
BILL_INTENT="$(as_user "$USER_A" "select public.create_subscription_intent('$BILL_WS','vip_yearly','apple');" | tail -1)"
bill_apply() { # status, period_end offset, event id, occurred offset
  psql -d pfe_rls -t -A -c "set role service_role; select public.apply_verified_subscription_event('$BILL_INTENT','apple','$3','orig-bill','vip_yearly','$1',now() + interval '$2',now() + interval '$4');" 2>&1 | tail -1
}
bill_expect "a purchase applies" "$(bill_apply active '1 year' b-1 '-3 hours')" "applied"
bill_expect "grace is active with the grace end as the period end" "$(bill_apply active '16 days' b-2 '-2 hours')" "applied"
BILL_STATE="$(psql -d pfe_rls -t -A -c "select status || ':' || case when period_end < now() + interval '17 days' then 'short' else 'long' end from public.verified_subscriptions where provider_subscription_id = 'orig-bill';")"
if [ "$BILL_STATE" = "active:short" ]; then pass "Billing: a grace period shortens access to the grace end"; else fail "Billing: state after grace was '$BILL_STATE'"; fi
bill_expect "billing retry is past_due" "$(bill_apply past_due '16 days' b-3 '-1 hour')" "applied"
bill_expect "a replayed event is a duplicate" "$(bill_apply past_due '16 days' b-3 '-1 hour')" "duplicate"
bill_expect "an older event is stale" "$(bill_apply expired '1 day' b-4 '-5 hours')" "stale"
bill_expect "a refund applies" "$(bill_apply refunded '1 year' b-5 '-30 minutes')" "applied"
psql -d pfe_rls -c "update public.subscription_provider_controls set enabled = false where provider = 'apple';" >/dev/null

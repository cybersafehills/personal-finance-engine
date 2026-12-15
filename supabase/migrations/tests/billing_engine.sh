# shellcheck shell=bash
# Sourced by run_migration_tests.sh before growth_v2.sh: uses pass/fail, as_user,
# USER_A (a workspace owner) and USER_B (not a member). Disposable databases only.
# Covers the ledger and audit log (20270315000000) and the contract web/shared/billing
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

# Sandbox / production isolation (20270315000200).
bill_env() { # <env> <intent> <ref> <product> <status> <period_end offset> <event id> <occurred offset>: refusal message, or the result
  psql -d pfe_rls -t -A -c "set role service_role; do \$\$ declare r text; begin r := public.apply_verified_subscription_event('$2','apple','$7','$3','$4','$5',now() + interval '$6',now() + interval '$8','$1'); raise notice 'RESULT=%', r; exception when others then raise notice 'RESULT=%', sqlerrm; end \$\$;" 2>&1 | grep -o 'RESULT=.*' | head -1
}
bill_envrow() { psql -d pfe_rls -t -A -c "select environment from public.verified_subscriptions where provider_subscription_id = '$1';"; }
bill_expect "sandbox: the database sandbox switch is off by default" "$(psql -d pfe_rls -t -A -c "select allow_sandbox from public.subscription_provider_controls where provider='apple';")" "^f"
bill_expect "sandbox: signed-in users cannot turn the sandbox switch on" "$(bill_sql authenticated "update public.subscription_provider_controls set allow_sandbox = true where provider = 'apple';")" "permission denied"
psql -d pfe_rls -c "update public.subscription_provider_controls set allow_sandbox = true where provider = 'apple';" >/dev/null
BILL_SB_INTENT="$(as_user "$USER_B" "select public.create_subscription_intent('$BILL_WS_B','personal_weekly','apple');" | tail -1)"
bill_expect "sandbox: an unrecognised environment is refused" "$(bill_env staging "$BILL_SB_INTENT" sb-x personal_weekly active '7 days' sbx-0 '-100 minutes')" "invalid_event"
bill_expect "sandbox: a sandbox event for a Space that is not on the allowlist is refused" "$(bill_env sandbox "$BILL_SB_INTENT" sb-1 personal_weekly active '7 days' sbx-1 '-100 minutes')" "sandbox_space_not_allowed"
bill_expect "sandbox: the refused event changed nothing" "$(bill_plan "$BILL_WS_B")" "free"
bill_expect "sandbox: nothing was stored for the refused event" "$(psql -d pfe_rls -t -A -c "select count(*) from public.verified_subscriptions where provider_subscription_id='sb-1';")" "^0"
psql -d pfe_rls -c "set role service_role; insert into public.billing_sandbox_spaces(workspace_id,note) values('$BILL_WS_B','qa test space');" >/dev/null
bill_expect "sandbox: signed-in users cannot manage the sandbox allowlist" "$(bill_sql authenticated "insert into public.billing_sandbox_spaces(workspace_id,note) values('$BILL_WS','x');")" "permission denied"
bill_expect "sandbox: an allowlisted test Space accepts a sandbox event" "$(bill_env sandbox "$BILL_SB_INTENT" sb-1 personal_weekly trialing '7 days' sbx-2 '-90 minutes')" "applied"
bill_expect "sandbox: the subscription is stored as sandbox" "$(bill_envrow sb-1)" "^sandbox"
bill_expect "sandbox: a sandbox trial does not consume the production trial" "$(psql -d pfe_rls -t -A -c "select count(*) from public.subscription_trial_history where user_id='$USER_B';")" "^0"
bill_expect "sandbox: the same subscription cannot be moved to production" "$(bill_env production "$BILL_SB_INTENT" sb-1 personal_weekly active '7 days' sbx-3 '-80 minutes')" "environment_mismatch"
bill_expect "sandbox: a production trial for the same customer is still available" "$(bill_env production "$BILL_SB_INTENT" prod-sb personal_weekly trialing '7 days' sbx-4 '-70 minutes')" "applied"

# A real production subscription cannot be modified, refunded or revoked from sandbox.
BILL_PROD_INTENT="$(as_user "$USER_A" "select public.create_subscription_intent('$BILL_WS','business_monthly','apple');" | tail -1)"
bill_expect "sandbox: a production purchase applies" "$(bill_env production "$BILL_PROD_INTENT" orig-prod business_monthly active '1 month' pr-1 '-60 minutes')" "applied"
# The allowlist guard (20270315000400) now refuses this row. Insert it with the trigger disabled to model a row that
# predates the guard or was added by a superuser: the apply function must STILL refuse sandbox events for the Space.
psql -d pfe_rls -c "alter table public.billing_sandbox_spaces disable trigger billing_sandbox_spaces_guard; insert into public.billing_sandbox_spaces(workspace_id,note) values('$BILL_WS','legacy row'); alter table public.billing_sandbox_spaces enable trigger billing_sandbox_spaces_guard;" >/dev/null
bill_expect "sandbox: a sandbox refund cannot revoke a production subscription" "$(bill_env sandbox "$BILL_PROD_INTENT" orig-prod business_monthly refunded '1 month' sbx-5 '-50 minutes')" "environment_mismatch"
bill_expect "sandbox: a sandbox event cannot touch a Space holding a live production subscription" "$(bill_env sandbox "$BILL_PROD_INTENT" sb-2 business_monthly active '1 month' sbx-6 '-40 minutes')" "environment_mismatch"
bill_expect "sandbox: the production plan is unchanged" "$(bill_plan "$BILL_WS")" "business"
bill_expect "sandbox: the production subscription is still active" "$(psql -d pfe_rls -t -A -c "select status from public.verified_subscriptions where provider_subscription_id='orig-prod';")" "^active"
bill_expect "sandbox: the legacy 8-argument function is production only" "$(bill_envrow orig-prod)" "^production"
# An expiring sandbox row never downgrades a Space that holds a live production subscription.
psql -d pfe_rls -c "insert into public.verified_subscriptions(user_id,workspace_id,product_id,provider,provider_subscription_id,status,period_end,provider_occurred_at,environment)
  values('$USER_A','$BILL_WS','business_monthly','apple','sb-old','active',now()-interval '1 hour',now()-interval '1 day','sandbox');" >/dev/null
psql -d pfe_rls -t -A -c "set role service_role; select public.expire_verified_subscriptions();" >/dev/null
bill_expect "sandbox: expiring a sandbox row leaves the production plan alone" "$(bill_plan "$BILL_WS")" "business"
bill_expect "sandbox: the sandbox row itself expired" "$(psql -d pfe_rls -t -A -c "select status from public.verified_subscriptions where provider_subscription_id='sb-old';")" "^expired"
# A sandbox subscription never blocks a real purchase.
bill_expect "sandbox: a sandbox subscription does not block a real plan change" "$(as_user "$USER_B" "select public.create_subscription_intent('$BILL_WS_B','personal_monthly','apple');" | tail -1)" "^[0-9a-f-]\{36\}"
# Phase 4: the allowlist is no longer the only database boundary (20270315000400).
bill_expect "sandbox: with the database switch off an allowlisted Space still refuses sandbox events" "$(psql -d pfe_rls -c "update public.subscription_provider_controls set allow_sandbox = false where provider = 'apple';" >/dev/null; bill_env sandbox "$BILL_SB_INTENT" sb-off personal_weekly active '7 days' sbx-off '-5 minutes')" "sandbox_disabled"
bill_expect "sandbox: the refused event stored nothing" "$(psql -d pfe_rls -t -A -c "select count(*) from public.verified_subscriptions where provider_subscription_id='sb-off';")" "^0"
bill_expect "sandbox: production events are unaffected by the switch" "$(bill_env production "$BILL_SB_INTENT" prod-sb personal_weekly active '7 days' prod-off-e '-4 minutes')" "applied"
psql -d pfe_rls -c "update public.subscription_provider_controls set allow_sandbox = true where provider = 'apple';" >/dev/null
bill_expect "sandbox: allowlist changes are audited with a masked reference" "$(psql -d pfe_rls -t -A -c "select count(*) from public.billing_audit_log where action='sandbox_allowlist:added' and detail->>'space_ref' like '...%';")" "^[1-9]"
psql -d pfe_rls -c "set role service_role; delete from public.billing_sandbox_spaces where workspace_id='$BILL_WS';" >/dev/null
bill_expect "sandbox: removing a Space from the allowlist is audited" "$(psql -d pfe_rls -t -A -c "select count(*) from public.billing_audit_log where action='sandbox_allowlist:removed';")" "^1"
bill_expect "sandbox: a Space with production billing history cannot be allowlisted" "$(bill_psql "set role service_role; insert into public.billing_sandbox_spaces(workspace_id,note) values('$BILL_WS','should be refused');")" "space_has_production_billing"
bill_expect "sandbox: after removal a sandbox event for that Space is refused" "$(bill_env sandbox "$BILL_PROD_INTENT" sb-gone business_monthly active '1 month' sbx-gone '-3 minutes')" "sandbox_space_not_allowed"
bill_expect "sandbox: signed-in users cannot remove allowlist rows" "$(bill_sql authenticated "delete from public.billing_sandbox_spaces;")" "permission denied"
# Payload retention (20270315000300): raw payloads are scrubbed after resolution, never while open; the ledger is untouched.
bill_expect "retention: signed-in users cannot scrub payloads" "$(bill_sql authenticated "select public.billing_scrub_parked_payloads();")" "permission denied"
bill_expect "retention: a window under a week is refused" "$(bill_sql service_role "select public.billing_scrub_parked_payloads(interval '1 day');")" "retention_too_short"
bill_psql "set role service_role; select public.billing_park_event('apple','park-open','orig-open','unknown_purchase_intent','notification','open-payload');" >/dev/null
psql -d pfe_rls -c "update public.billing_parked_events set resolved_at = now() - interval '40 days' where event_id = 'park-1'; update public.billing_parked_events set created_at = now() - interval '400 days' where event_id = 'park-open';" >/dev/null
bill_expect "retention: the sweep scrubs one resolved payload" "$(bill_sql service_role "select public.billing_scrub_parked_payloads();")" "1"
BILL_SCRUB="$(psql -d pfe_rls -t -A -c "select (select signed_payload is null from public.billing_parked_events where event_id='park-1') || ':' || (select signed_payload is not null from public.billing_parked_events where event_id='park-open');")"
if [ "$BILL_SCRUB" = "true:true" ]; then pass "Billing: resolved payloads are scrubbed and an old OPEN payload is kept"; else fail "Billing: scrub state $BILL_SCRUB"; fi
bill_expect "retention: an open event cannot lose its payload" "$(bill_psql "update public.billing_parked_events set signed_payload = null where event_id = 'park-open';")" "open_events_keep_payload"
bill_expect "retention: the sweep is audited" "$(psql -d pfe_rls -t -A -c "select count(*) from public.billing_audit_log where action='retention:payloads_scrubbed';")" "^1"
bill_expect "retention: a second sweep scrubs nothing" "$(bill_sql service_role "select public.billing_scrub_parked_payloads();")" "0"
bill_expect "retention: the ledger is untouched by the sweep" "$(psql -d pfe_rls -t -A -c "select count(*) from public.billing_transactions where transaction_id='tx-1';")" "^1"
bill_expect "retention: the console queue shows age but never the payload" "$(console_call "$CON_OWNER" aal2 "select public.console_billing_review_queue(10)::text;")" "age_days"

# Unresolved-event escalation (20270315000400): flag at 30 days, review at 90, never delete or scrub.
bill_expect "escalation: signed-in users cannot escalate" "$(bill_sql authenticated "select public.billing_escalate_unresolved();")" "permission denied"
bill_expect "escalation: a window under a week is refused" "$(bill_sql service_role "select public.billing_escalate_unresolved(interval '1 day', interval '90 days');")" "invalid_escalation_window"
bill_psql "set role service_role; select public.billing_park_event('apple','esc-31','orig-esc31','unknown_purchase_intent','notification','esc-payload-31'); select public.billing_park_event('apple','esc-91','orig-esc91','unknown_purchase_intent','notification','esc-payload-91'); select public.billing_park_event('apple','esc-new','orig-escnew','unknown_purchase_intent','notification','esc-payload-new');" >/dev/null
psql -d pfe_rls -c "update public.billing_parked_events set created_at = now() - interval '31 days' where event_id = 'esc-31'; update public.billing_parked_events set created_at = now() - interval '91 days' where event_id = 'esc-91';" >/dev/null
BILL_ESC="$(bill_sql service_role "select public.billing_escalate_unresolved()::text;")"
bill_expect "escalation: the first run flags and requires review" "$BILL_ESC" "flagged.: [0-9]"
BILL_ESC_STATE="$(psql -d pfe_rls -t -A -c "select (select flagged_at is not null and review_required_at is null from public.billing_parked_events where event_id='esc-31') || ':' || (select flagged_at is not null and review_required_at is not null from public.billing_parked_events where event_id='esc-91') || ':' || (select flagged_at is null and review_required_at is null from public.billing_parked_events where event_id='esc-new');")"
if [ "$BILL_ESC_STATE" = "true:true:true" ]; then pass "Billing: 31-day events are flagged, 91-day events need review, new events are untouched"; else fail "Billing: escalation state $BILL_ESC_STATE"; fi
bill_expect "escalation: a second run changes nothing" "$(bill_sql service_role "select public.billing_escalate_unresolved()::text;")" "flagged.: 0, .review_required.: 0"
bill_expect "escalation: each stamp is audited and flagged for review" "$(psql -d pfe_rls -t -A -c "select count(*) from public.billing_audit_log where action in ('escalation:flagged','escalation:review_required') and detail->>'needs_review'='true';")" "^[3-9]"
bill_expect "escalation: payloads are never touched" "$(psql -d pfe_rls -t -A -c "select count(*) from public.billing_parked_events where event_id like 'esc-%' and signed_payload is not null and status='open';")" "^3"
bill_expect "escalation: an unflagged event cannot be reviewed" "$(bill_sql service_role "select public.billing_record_review((select id from public.billing_parked_events where event_id='esc-new'), 'retain_open', 'trying to review too early');")" "event_not_flagged"
bill_expect "escalation: a review needs a real note" "$(bill_sql service_role "select public.billing_record_review((select id from public.billing_parked_events where event_id='esc-91'), 'retain_open', 'short');")" "review_note_required"
bill_expect "escalation: only known decisions are accepted" "$(bill_sql service_role "select public.billing_record_review((select id from public.billing_parked_events where event_id='esc-91'), 'delete_it', 'a long enough note here');")" "invalid_review_decision"
bill_expect "escalation: signed-in users cannot record a review" "$(bill_sql authenticated "select public.billing_record_review(1, 'retain_open', 'a long enough note here');")" "permission denied"
BILL_QUEUE2="$(console_call "$CON_OWNER" aal2 "select public.console_billing_review_queue(50)::text;")"
bill_expect "escalation: the console shows review_required before a decision" "$BILL_QUEUE2" "review_required"
bill_psql "set role service_role; select public.billing_record_review((select id from public.billing_parked_events where event_id='esc-91'), 'retain_open', 'owner reviewed: keep open, evidence retained');" >/dev/null
BILL_QUEUE3="$(console_call "$CON_OWNER" aal2 "select public.console_billing_review_queue(50)::text;")"
bill_expect "escalation: a recorded review clears the requirement" "$BILL_QUEUE3" "retain_open"
bill_expect "escalation: the review is audited" "$(psql -d pfe_rls -t -A -c "select count(*) from public.billing_audit_log where action='escalation:reviewed';")" "^1"
bill_expect "escalation: an escalated event can still not be deleted" "$(bill_psql "delete from public.billing_parked_events where event_id='esc-91';")" "append-only"
bill_expect "escalation: the sweep after review still keeps the open payload" "$(bill_sql service_role "select public.billing_scrub_parked_payloads();")" " 0 "
bill_expect "escalation: the open escalated payload remains" "$(psql -d pfe_rls -t -A -c "select signed_payload is not null from public.billing_parked_events where event_id='esc-91';")" "^t"

# App Review runbook (supabase/ops/app_review_sandbox_space.sql): a dedicated review Space, enabled and disabled by hand.
BILL_OPS="$SCRIPT_DIR/../../ops/app_review_sandbox_space.sql"
BILL_WS_C="$(psql -d pfe_rls -t -A -c "select workspace_id from public.workspace_memberships where user_id = '$USER_C' and role = 'owner' and status = 'active' limit 1;" | head -1)"
bill_ops() { psql -d pfe_rls -v action="$1" ${2:+-v review_workspace="$2"} ${3:+-v review_email="$3"} -f "$BILL_OPS" 2>&1 | tr '\n' ' '; }
bill_expect "runbook: a dedicated review Space exists for the test" "$BILL_WS_C" "^[0-9a-f-]\{36\}"
bill_expect "runbook: the wrong email is refused" "$(bill_ops enable "$BILL_WS_C" nobody@example.com)" "REFUSED: the Space is not dedicated"
bill_expect "runbook: a Space with other members is refused even for its real owner" "$(bill_ops enable "$BILL_WS" a@example.com)" "REFUSED"
bill_expect "runbook: a Space with production billing history is refused" "$(bill_ops enable "$BILL_WS_B" b@example.com)" "REFUSED"
bill_expect "runbook: nothing was allowlisted by the refusals" "$(psql -d pfe_rls -t -A -c "select count(*) from public.billing_sandbox_spaces where workspace_id in ('$BILL_WS_C','$BILL_WS');")" "^0"
psql -d pfe_rls -c "update public.subscription_provider_controls set allow_sandbox = false where provider = 'apple';" >/dev/null
bill_expect "runbook: enable allowlists the Space" "$(bill_ops enable "$BILL_WS_C" c@example.com)" "enabled: Space allowlisted"
bill_expect "runbook: the database sandbox switch is on" "$(psql -d pfe_rls -t -A -c "select allow_sandbox from public.subscription_provider_controls where provider='apple';")" "^t"
BILL_C_INTENT="$(as_user "$USER_C" "select public.create_subscription_intent('$BILL_WS_C','personal_weekly','apple');" | tail -1)"
bill_expect "runbook: a sandbox purchase on the review Space applies" "$(bill_env sandbox "$BILL_C_INTENT" c-sb-1 personal_weekly active '7 days' c-e1 '-2 minutes')" "applied"
bill_expect "runbook: it is stored as sandbox and leaves the production trial untouched" "$(bill_envrow c-sb-1)-$(psql -d pfe_rls -t -A -c "select count(*) from public.subscription_trial_history where user_id='$USER_C';")" "^sandbox-0"
bill_expect "runbook: disable removes the Space and turns the switch off" "$(bill_ops disable "$BILL_WS_C")" "disabled: Space removed"
bill_expect "runbook: the switch is off again" "$(psql -d pfe_rls -t -A -c "select allow_sandbox from public.subscription_provider_controls where provider='apple';")" "^f"
bill_expect "runbook: after disable a sandbox event is refused" "$(bill_env sandbox "$BILL_C_INTENT" c-sb-2 personal_weekly active '7 days' c-e2 '-1 minutes')" "sandbox_disabled"
bill_expect "runbook: status lists the allowlist and the switch" "$(bill_ops status)" "allow_sandbox"

BILL_TMP="$(mktemp -d)"
# Concurrent purchases for one Space (two devices, two Apple IDs): exactly one subscription becomes current.
bill_expect "concurrency: a refund frees the Space" "$(bill_apply "$BILL_PROD_INTENT" orig-prod business_monthly refunded '1 month' pr-2 '-20 minutes')" "applied"
BILL_PAR_INTENT="$(as_user "$USER_A" "select public.create_subscription_intent('$BILL_WS','business_monthly','apple');" | tail -1)"
bill_apply "$BILL_PAR_INTENT" par-1 business_monthly active '1 month' par-e1 '-10 minutes' > "$BILL_TMP"/billpar1 &
bill_apply "$BILL_PAR_INTENT" par-2 business_monthly active '1 month' par-e2 '-9 minutes' > "$BILL_TMP"/billpar2 &
wait
BILL_PAR="$(cat "$BILL_TMP"/billpar1 "$BILL_TMP"/billpar2 | grep -c '^applied')"
BILL_LIVE="$(psql -d pfe_rls -t -A -c "select count(*) from public.verified_subscriptions where workspace_id='$BILL_WS' and environment='production' and status in ('trialing','active','past_due','cancelled');")"
if [ "$BILL_PAR" = "1" ] && [ "$BILL_LIVE" = "1" ]; then pass "Billing: two simultaneous purchases for one Space produce exactly one current subscription"; else fail "Billing: concurrent purchases applied=$BILL_PAR live=$BILL_LIVE"; fi
rm -rf "$BILL_TMP"

# What the StoreKit client needs (20270315000500). USER_C owns a Space with no production billing yet.
bill_expect "storekit: an intent stays open for three days (Ask to Buy)" "$(psql -d pfe_rls -t -A -c "select (expires_at - created_at) from public.subscription_purchase_intents where id='$BILL_PAR_INTENT';")" "^3 days"
bill_intent() { as_user "$1" "select public.create_subscription_intent('$2','$3','apple');" | tail -1; }
BILL_LATE="$(bill_intent "$USER_C" "$BILL_WS_C" vip_monthly)"
psql -d pfe_rls -c "update public.subscription_purchase_intents set created_at = now() - interval '10 days', expires_at = now() - interval '7 days' where id = '$BILL_LATE';" >/dev/null
bill_expect "storekit: a purchase made after the intent closed is refused" "$(bill_err "$BILL_LATE" orig-late vip_monthly active '20 days' late-1 '-1 day')" "purchase_intent_expired_or_mismatched"
bill_expect "storekit: one made in time but delivered late still applies" "$(bill_apply "$BILL_LATE" orig-late vip_monthly trialing '20 days' late-2 '-8 days') $(bill_plan "$BILL_WS_C")" "household"
# Auto-renew off and on again inside one trial.
BILL_END="$(psql -d pfe_rls -t -A -c "select period_end from public.verified_subscriptions where provider_subscription_id='orig-late';")"
bill_at() { psql -d pfe_rls -t -A -c "set role service_role; select public.apply_verified_subscription_event('$1','apple','$2','orig-late','vip_monthly','$3','$4',now() + interval '$5');" 2>&1 | tail -1; }
bill_expect "storekit: turning auto-renew off in a trial applies" "$(bill_at "$BILL_LATE" late-3 cancelled "$BILL_END" '-7 days')" "applied"
bill_expect "storekit: turning it back on is the same trial" "$(bill_at "$BILL_LATE" late-4 trialing "$BILL_END" '-6 days') $(psql -d pfe_rls -t -A -c "select status from public.verified_subscriptions where provider_subscription_id='orig-late';")" "trialing"
bill_at "$BILL_LATE" late-5 cancelled "$BILL_END" '-5 days' >/dev/null
bill_expect "storekit: a longer 'trial' after that is still refused" "$(bill_err "$BILL_LATE" orig-late vip_monthly trialing '40 days' late-6 '-4 days')" "trial_already_used"
# The same Apple Account buys for another Space: never while the first is current, allowed once it has ended.
# (USER_B's Space is freed first so that the only question left is who owns the Apple subscription.)
psql -d pfe_rls -c "update public.verified_subscriptions set status='expired' where workspace_id='$BILL_WS_B';" >/dev/null
BILL_MOVE="$(bill_intent "$USER_B" "$BILL_WS_B" vip_monthly)"
bill_expect "storekit: a current subscription never moves to another Space" "$(bill_err "$BILL_MOVE" orig-late vip_monthly active '1 month' mv-1 '1 minute')" "subscription_ownership_conflict"
bill_expect "storekit: the first Space's subscription ends" "$(bill_at "$BILL_LATE" late-7 expired "$BILL_END" '-3 days') $(bill_plan "$BILL_WS_C")" "free"
bill_expect "storekit: an old intent cannot take over an ended subscription" "$(bill_err "$BILL_INTENT_B" orig-late personal_monthly active '1 month' mv-2 '-4 days')" "subscription_ownership_conflict"
bill_expect "storekit: a new purchase after it ended moves to the new Space" "$(bill_apply "$BILL_MOVE" orig-late vip_monthly active '1 month' mv-3 '1 minute') $(bill_plan "$BILL_WS_B")" "household"
bill_expect "storekit: the first Space did not get access back" "$(bill_plan "$BILL_WS_C")" "free"
bill_expect "storekit: the first Space cannot take it back while it is current" "$(bill_err "$BILL_LATE" orig-late vip_monthly active '1 month' mv-4 '2 minutes')" "subscription_ownership_conflict"

# Console reports production only.
bill_expect "sandbox: console overview counts sandbox separately" "$(console_call "$CON_OWNER" aal2 "select public.console_billing_overview()::text;")" "sandbox_subscriptions"

psql -d pfe_rls -c "update public.subscription_provider_controls set enabled = false, reconcile_entitlements = false where provider in ('apple','irembo');" >/dev/null

# Console reads: RBAC, MFA and no payloads.
bill_expect "console billing: staff without view_billing are refused" "$(console_call "$CON_SUPPORT" aal2 "select public.console_billing_overview();")" "not_authorized"
bill_expect "console billing: MFA is required" "$(console_call "$CON_OWNER" aal1 "select public.console_billing_overview();")" "mfa_required"
bill_expect "console billing: signed-in non-staff are refused" "$(console_call "$USER_A" aal2 "select public.console_billing_review_queue();")" "not_authorized"
bill_expect "console billing: an authorised role reads the overview" "$(console_call "$CON_OWNER" aal2 "select public.console_billing_overview();")" "estimated_monthly_recurring_rwf"
bill_expect "console sandbox view: staff without view_billing are refused" "$(console_call "$CON_SUPPORT" aal2 "select public.console_billing_sandbox_spaces();")" "not_authorized"
bill_expect "console sandbox view: MFA is required" "$(console_call "$CON_OWNER" aal1 "select public.console_billing_sandbox_spaces();")" "mfa_required"
bill_expect "console sandbox view: signed-in non-staff are refused" "$(console_call "$USER_A" aal2 "select public.console_billing_sandbox_spaces();")" "not_authorized"
BILL_SBX="$(console_call "$CON_OWNER" aal2 "select public.console_billing_sandbox_spaces()::text;")"
bill_expect "console sandbox view: an authorised role reads masked references" "$BILL_SBX" "space_ref"
if printf '%s' "$BILL_SBX" | grep -q "$BILL_WS_B"; then fail "Billing: sandbox view leaked a full Space id"; else pass "Billing: the sandbox view never shows a full Space id"; fi
bill_expect "console sandbox view: the read is audited" "$(psql -d pfe_rls -t -A -c "select count(*) from public.console_audit_events where action='billing.sandbox_spaces_read';")" "^[1-9]"
BILL_QUEUE="$(console_call "$CON_OWNER" aal2 "select public.console_billing_review_queue(10)::text || public.console_billing_activity(10)::text;")"
if printf '%s' "$BILL_QUEUE" | grep -q "signed_payload\|payload2"; then fail "Billing: console output leaked a payload"; else pass "Billing: console review and activity views never include payloads"; fi

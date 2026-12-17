# Sourced after mfa_support_reset.sh (uses its helpers); never run against a
# linked project. Covers 20270228000000.
echo '=== Account recovery hardening ==='
rh_user() { psql -d pfe_rls -t -A -c "insert into auth.users(email, email_confirmed_at) values('$1@example.test', now()) returning id;" | head -1; }
rh_factor() { psql -d pfe_rls -q -c "insert into auth.mfa_factors (user_id, status) values ('$1', 'verified');"; }
# A ticket is assigned to whoever logs it; unassigned here so any agent may act.
rh_ticket() {
  local t
  t="$(console_call "$CON_SUPPORT" aal2 "select public.console_support_create('Lost phone', '${2:-account_access}', 'high', '$1', null);" | sr_last_id)"
  psql -d pfe_rls -q -c "update public.console_support_tickets set assigned_to = null where id = '$t';"
  echo "$t"
}
rh_grant() { # staff customer ticket [methods-sql] [suspicious] [code-age-seconds]
  sr_call "$1" aal2 "select public.console_mfa_reset_grant('$2', '$3', 'Identity confirmed on a call', ${4:-$SR_CHECKS}, ${5:-false});" "${6:-0}"
}
rh_id() { grep -Eo '"id": "[0-9a-f-]{36}"' <<<"$1" | grep -Eo '[0-9a-f-]{36}'; }
rh_sql() { psql -d pfe_rls -t -A -c "$1" 2>&1 | head -1; }
# New staff per block, so one block's grants never trip another's rate limit.
rh_staff() { local u; u="$(rh_user "$1")"; psql -d pfe_rls -q -c "insert into public.console_staff (user_id, role, status) values ('$u', '$2', 'active');"; echo "$u"; }
RH_AGENT="$(rh_staff rh-agent support_agent)"
RH_SEC="$(rh_staff rh-sec security_admin)"
RH_OWNER="$(rh_staff rh-owner platform_owner)"

RH_A="$(rh_user rh-a)"; rh_factor "$RH_A"; RH_TA="$(rh_ticket "$RH_A")"
check_console 'Hardening: the old three-argument grant is gone' "$(sr_call "$RH_AGENT" aal2 "select public.console_mfa_reset_grant('$RH_A', '$RH_TA', 'Identity confirmed on a call');")" 'does not exist'
check_console 'Hardening: an old two-step code is not enough to grant' "$(rh_grant "$RH_AGENT" "$RH_A" "$RH_TA" "$SR_CHECKS" false 1000)" 'mfa_stale'
check_console 'Hardening: one identity check is not enough' "$(rh_grant "$RH_AGENT" "$RH_A" "$RH_TA" "array['registered_phone_callback']")" 'verification_required'
check_console 'Hardening: email and questions alone are not enough' "$(rh_grant "$RH_AGENT" "$RH_A" "$RH_TA" "array['registered_email_reply','account_history_questions']")" 'verification_required'
check_console 'Hardening: an unknown check does not count' "$(rh_grant "$RH_AGENT" "$RH_A" "$RH_TA" "array['registered_phone_callback','trust_me']")" 'verification_required'
RH_BILL="$(rh_ticket "$RH_A" subscription_billing)"
check_console 'Hardening: a billing ticket does not open a reset' "$(rh_grant "$RH_AGENT" "$RH_A" "$RH_BILL")" 'ticket_required'
psql -d pfe_rls -q -c "update public.console_support_tickets set assigned_to = '$RH_OWNER' where id = '$RH_TA';"
check_console "Hardening: not on a ticket assigned to someone else" "$(rh_grant "$RH_AGENT" "$RH_A" "$RH_TA")" 'ticket_required'
psql -d pfe_rls -q -c "update public.console_support_tickets set assigned_to = null, status = 'resolved', resolved_at = now() where id = '$RH_TA';"
check_console 'Hardening: not on a resolved ticket' "$(rh_grant "$RH_AGENT" "$RH_A" "$RH_TA")" 'ticket_required'
psql -d pfe_rls -q -c "update public.console_support_tickets set status = 'open', resolved_at = null where id = '$RH_TA';"
check_console 'Hardening: a security admin cannot grant' "$(rh_grant "$RH_SEC" "$RH_A" "$RH_TA")" 'not_authorized'

RH_OUT="$(rh_grant "$RH_AGENT" "$RH_A" "$RH_TA")"; RH_GA="$(rh_id "$RH_OUT")"
check_console 'Hardening: one staff member approves an ordinary account' "$RH_OUT" '"status": "approved"'
if [ "$(rh_sql "select expires_at - created_at from public.mfa_reset_requests where id='$RH_GA';")" = '1 day' ]; then pass 'Hardening: the approval lasts 24 hours'; else fail 'Hardening: wrong validity'; fi
if [ "$(rh_sql "select kind || ' ' || email from public.mfa_security_notices where user_id='$RH_A';")" = 'reset_approved rh-a@example.test' ]; then pass 'Hardening: a notice is queued to the address on file'; else fail 'Hardening: no grant notice'; fi

RH_CODE="$(sr_server "select public.issue_mfa_reset_code('$RH_A') ->> 'code';")"
if [[ "$RH_CODE" =~ ^[0-9]{8}$ ]]; then pass 'Hardening: an 8-digit code is issued to the server'; else fail "Hardening: code '$RH_CODE'"; fi
if [ "$(rh_sql "select count(*) from public.mfa_reset_requests where code_hash like '%$RH_CODE%';")" = 0 ]; then pass 'Hardening: the code is stored hashed'; else fail 'Hardening: code stored in clear'; fi
check_console 'Hardening: a second code cannot be sent at once' "$(sr_server "select public.issue_mfa_reset_code('$RH_A');")" 'wait'
if as_user_aal "$RH_A" aal1 "select public.issue_mfa_reset_code('$RH_A');" >/dev/null 2>&1; then fail 'Hardening: a session issued its own code'; else pass 'Hardening: a signed-in user cannot read a code'; fi
RH_WRONG=00000000; [ "$RH_CODE" = "$RH_WRONG" ] && RH_WRONG=11111111
check_console 'Hardening: a wrong code is refused' "$(sr_server "select public.claim_mfa_reset('$RH_A', '$RH_WRONG');")" 'invalid'
psql -d pfe_rls -q -c "update public.mfa_reset_requests set code_expires_at = now() - interval '1 second' where id = '$RH_GA';"
check_console 'Hardening: an expired code is refused' "$(sr_server "select public.claim_mfa_reset('$RH_A', '$RH_CODE');")" 'code_expired'
psql -d pfe_rls -q -c "update public.mfa_reset_requests set code_expires_at = now() + interval '5 minutes' where id = '$RH_GA';"
psql -d pfe_rls -q -c "update auth.users set email = 'changed@example.test' where id = '$RH_A';"
check_console 'Hardening: a changed email voids the approval' "$(sr_server "select public.claim_mfa_reset('$RH_A', '$RH_CODE');")" 'unavailable'
psql -d pfe_rls -q -c "update auth.users set email = 'rh-a@example.test' where id = '$RH_A';"

# Ten concurrent completions with the right code: exactly one succeeds.
RH_RACE="$(for _ in $(seq 10); do sr_server "select public.claim_mfa_reset('$RH_A', '$RH_CODE') ->> 'status';" & done; wait)"
if [ "$(grep -c '^ok$' <<<"$RH_RACE")" = 1 ]; then pass 'Hardening: concurrent completions succeed exactly once'; else fail "Hardening: race gave $(tr '\n' ' ' <<<"$RH_RACE")"; fi

# Ten concurrent uses of one recovery code: exactly one succeeds.
RH_RC="$(rh_user rh-codes)"; rh_factor "$RH_RC"
RH_ONE="$(as_user_aal "$RH_RC" aal2 "select (public.generate_mfa_recovery_codes())[1];")"
RH_RACE="$(for _ in $(seq 10); do sr_server "select public.redeem_mfa_recovery_code('$RH_RC', '$RH_ONE');" & done; wait)"
if [ "$(grep -c '^ok$' <<<"$RH_RACE")" = 1 ]; then pass 'Hardening: a recovery code works once under concurrency'; else fail "Hardening: code race gave $(tr '\n' ' ' <<<"$RH_RACE")"; fi

# Five wrong codes withdraw the approval.
RH_B="$(rh_user rh-b)"; rh_factor "$RH_B"; RH_TB="$(rh_ticket "$RH_B")"
rh_grant "$RH_AGENT" "$RH_B" "$RH_TB" >/dev/null
RH_CODE="$(sr_server "select public.issue_mfa_reset_code('$RH_B') ->> 'code';")"
RH_WRONG=00000000; [ "$RH_CODE" = "$RH_WRONG" ] && RH_WRONG=11111111
for _ in 1 2 3 4 5; do sr_server "select public.claim_mfa_reset('$RH_B', '$RH_WRONG');" >/dev/null; done
check_console 'Hardening: five wrong codes withdraw the approval' "$(sr_server "select public.claim_mfa_reset('$RH_B', '$RH_CODE');")" 'unavailable'

# Concurrent grants for one account: one open approval.
RH_C="$(rh_user rh-c)"; rh_factor "$RH_C"; RH_TC="$(rh_ticket "$RH_C")"
RH_RACE="$(for _ in 1 2 3 4 5; do rh_grant "$RH_OWNER" "$RH_C" "$RH_TC" & echo; done; wait)"
if [ "$(rh_sql "select count(*) from public.mfa_reset_requests where user_id='$RH_C' and status='approved';")" = 1 ]; then pass 'Hardening: concurrent grants leave one approval'; else fail 'Hardening: duplicate approvals'; fi

# Withdrawal is immediate, by a security admin too, and needs no fresh code.
RH_GC="$(rh_sql "select id from public.mfa_reset_requests where user_id='$RH_C' and status='approved';")"
sr_call "$RH_SEC" aal2 "select public.console_mfa_reset_cancel('$RH_GC');" 100000 >/dev/null
check_console 'Hardening: a withdrawn approval sends no code' "$(sr_server "select public.issue_mfa_reset_code('$RH_C');")" 'unavailable'
if [ "$(rh_sql "select count(*) from public.mfa_security_notices where user_id='$RH_C' and kind='reset_withdrawn';")" = 1 ]; then pass 'Hardening: withdrawal is notified'; else fail 'Hardening: no withdrawal notice'; fi

# Rate limits.
rh_grant "$RH_OWNER" "$RH_C" "$RH_TC" >/dev/null
psql -d pfe_rls -q -c "update public.mfa_reset_requests set status='cancelled' where user_id='$RH_C';"
rh_grant "$RH_OWNER" "$RH_C" "$RH_TC" >/dev/null
psql -d pfe_rls -q -c "update public.mfa_reset_requests set status='cancelled' where user_id='$RH_C';"
check_console 'Hardening: three approvals a week per customer at most' "$(rh_grant "$RH_OWNER" "$RH_C" "$RH_TC")" 'rate_limited'
RH_BUSY="$(rh_staff rh-busy support_agent)"
for i in 1 2 3 4 5 6; do
  u="$(rh_user "rh-many$i")"; rh_factor "$u"; RH_LAST="$(rh_grant "$RH_BUSY" "$u" "$(rh_ticket "$u")" || true)"
done
check_console 'Hardening: five grants a day per staff member at most' "$RH_LAST" 'rate_limited'

# Privileged and flagged accounts need a second person.
RH_P="$(rh_user rh-priv)"; rh_factor "$RH_P"; RH_TP="$(rh_ticket "$RH_P")"
RH_MEMBER="$(rh_user rh-member)"
RH_WS="$(rh_sql "insert into public.workspaces (kind, name) values ('organization', 'RH Co') returning id;")"
psql -d pfe_rls -q -v ON_ERROR_STOP=1 -c "insert into public.workspace_memberships (workspace_id, user_id, role) values ('$RH_WS', '$RH_P', 'owner'), ('$RH_WS', '$RH_MEMBER', 'member');"
RH_OUT="$(rh_grant "$RH_OWNER" "$RH_P" "$RH_TP")"; RH_GP="$(rh_id "$RH_OUT")"
check_console 'Hardening: an organisation owner is escalated' "$RH_OUT" 'manages_others'
check_console 'Hardening: an escalated reset cannot be completed' "$(sr_server "select public.issue_mfa_reset_code('$RH_P');")" 'unavailable'
check_console 'Hardening: the requester cannot second-approve' "$(sr_call "$RH_OWNER" aal2 "select public.console_mfa_reset_approve('$RH_GP');")" 'self_approval_forbidden'
check_console 'Hardening: a support agent cannot second-approve' "$(sr_call "$RH_AGENT" aal2 "select public.console_mfa_reset_approve('$RH_GP');")" 'not_authorized'
check_console 'Hardening: second approval needs a fresh code' "$(sr_call "$RH_SEC" aal2 "select public.console_mfa_reset_approve('$RH_GP');" 1000)" 'mfa_stale'
check_console 'Hardening: the second approver sees it waiting' "$(sr_call "$RH_SEC" aal2 "select public.console_mfa_reset_list(null);")" "$RH_GP"
check_console 'Hardening: a support agent cannot list the queue' "$(sr_call "$RH_AGENT" aal2 "select public.console_mfa_reset_list(null);")" 'not_authorized'
sr_call "$RH_SEC" aal2 "select public.console_mfa_reset_approve('$RH_GP');" >/dev/null
if [ -n "$(sr_claim "$RH_P")" ]; then pass 'Hardening: two people can reset a privileged account'; else fail 'Hardening: approved escalation unusable'; fi

RH_S="$(rh_user rh-sus)"; rh_factor "$RH_S"
psql -d pfe_rls -q -c "update auth.users set recovery_sent_at = now() - interval '1 hour' where id = '$RH_S';"
check_console 'Hardening: a recent password reset is escalated' "$(rh_grant "$RH_AGENT" "$RH_S" "$(rh_ticket "$RH_S")")" 'recent_password_or_email_change'
RH_F="$(rh_user rh-flag)"; rh_factor "$RH_F"
check_console 'Hardening: staff can escalate a doubtful request' "$(rh_grant "$RH_AGENT" "$RH_F" "$(rh_ticket "$RH_F")" "$SR_CHECKS" true)" 'flagged_by_staff'

# Audit: customer steps are recorded and cannot be rewritten.
if [ "$(rh_sql "select count(distinct action) from public.console_audit_events where actor_user_id='$RH_A' and actor_role='customer';")" -ge 3 ]; then pass 'Hardening: customer recovery steps are audited'; else fail 'Hardening: missing customer audit rows'; fi
if psql -d pfe_rls -q -c "delete from public.console_audit_events where actor_user_id='$RH_A';" >/dev/null 2>&1; then fail 'Hardening: audit rows deleted'; else pass 'Hardening: audit rows cannot be deleted'; fi
if as_user_aal "$RH_A" aal2 "select * from public.mfa_reset_requests;" >/dev/null 2>&1; then fail 'Hardening: customer read the reset table'; else pass 'Hardening: the reset table is private'; fi

# Two-step set-up required again after recovery.
echo '=== Re-enrolment gate ==='
RH_R="$(rh_user rh-gate)"
rh_session() { rh_sql "insert into auth.sessions (user_id, created_at) values ('$RH_R', ${1:-clock_timestamp()}) returning id;"; }
rh_as() { # session aal sql [path]
  psql -d pfe_rls -t -A -c "set role authenticated; select set_config('request.jwt.claim.sub', '$RH_R', false); select set_config('request.jwt.claims', '{\"sub\":\"$RH_R\",\"aal\":\"$2\",\"session_id\":\"$1\"}', false); select set_config('request.path', '${4:-/transactions}', false); $3" 2>&1 | grep -v "^CONTEXT" | tail -1
}
RH_OLD="$(rh_session)"
psql -d pfe_rls -q -v ON_ERROR_STOP=1 -c "insert into public.accounts (workspace_id, name, provider, currency) select workspace_id, 'RH wallet', 'mtn_momo', 'RWF' from public.workspace_memberships where user_id='$RH_R';"
if [ "$(rh_as "$RH_OLD" aal1 'select count(*) from public.accounts;')" = 1 ]; then pass 'Gate: the account is readable before any recovery'; else fail 'Gate: fixture account not visible'; fi
if [ "$(rh_as "$RH_OLD" aal1 'select public.recovery_gate_ok();')" = t ]; then pass 'Gate: an account that never recovered is unaffected'; else fail 'Gate: blocked without recovery'; fi
sr_server "select public.require_mfa_reenrollment('$RH_R');" >/dev/null
check_console 'Gate: a token from before recovery is refused, even two-step' "$(rh_as "$RH_OLD" aal2 'select public.require_second_factor_for_api();')" 'mfa_reenrollment_required'
RH_NEW="$(rh_session)"
check_console 'Gate: a password-only session after recovery is refused' "$(rh_as "$RH_NEW" aal1 'select public.require_second_factor_for_api();')" 'mfa_reenrollment_required'
if [ "$(rh_as "$RH_NEW" aal1 "select count(*) from public.accounts;")" = 0 ]; then pass 'Gate: row policies hide data from live updates too'; else fail 'Gate: rows visible'; fi
check_console 'Gate: a password-only session cannot lift it' "$(rh_as "$RH_NEW" aal1 'select public.complete_mfa_reenrollment();')" 'mfa_required'
check_console 'Gate: an old two-step token cannot lift it' "$(rh_as "$RH_OLD" aal2 'select public.complete_mfa_reenrollment();')" 'mfa_required'
if [ "$(rh_as "$RH_NEW" aal1 'select 1 from public.require_second_factor_for_api();' /rpc/unregister_push_device)" = 1 ]; then pass 'Gate: signing out a phone still works'; else fail 'Gate: push unregister blocked'; fi
# 20270312000000 extends the same hook. Its extra open paths and its kill switch must not
# open the recovery check.
for rh_path in console_my_access invite_preview resolve_payment_request resolve_payment_request_with_details; do
  check_console "Gate: $rh_path stays closed after a recovery" "$(rh_as "$RH_NEW" aal1 'select public.require_second_factor_for_api();' "/rpc/$rh_path")" 'mfa_reenrollment_required'
done
psql -d pfe_rls -q -v ON_ERROR_STOP=1 -c "update public.security_enforcement_controls set enabled = false where control = 'database_mfa_enforcement';"
check_console 'Gate: the second-factor kill switch does not lift it' "$(rh_as "$RH_NEW" aal1 'select public.require_second_factor_for_api();')" 'mfa_reenrollment_required'
if [ "$(rh_as "$RH_NEW" aal1 'select count(*) from public.accounts;')" = 0 ]; then pass 'Gate: the kill switch does not show rows either'; else fail 'Gate: the kill switch opened the row policies'; fi
psql -d pfe_rls -q -v ON_ERROR_STOP=1 -c "update public.security_enforcement_controls set enabled = true where control = 'database_mfa_enforcement';"
if [ "$(rh_as "$RH_NEW" aal2 'select public.complete_mfa_reenrollment();')" = t ]; then pass 'Gate: two-step set-up lifts it'; else fail 'Gate: could not complete'; fi
if [ "$(rh_as "$RH_NEW" aal1 'select public.recovery_gate_ok();')" = t ]; then pass 'Gate: the new session works afterwards'; else fail 'Gate: still blocked'; fi
# Both checks together: a lifted gate does not excuse a password-only session once the new
# authenticator exists.
rh_factor "$RH_R"
check_console 'Gate: after set-up, a password-only session still owes the code' "$(rh_as "$RH_NEW" aal1 'select public.require_second_factor_for_api();')" 'mfa_required'
if [ "$(rh_as "$RH_NEW" aal2 'select 1 from public.require_second_factor_for_api();')" = 1 ]; then pass 'Gate: after set-up, a two-step session is served'; else fail 'Gate: a two-step session is refused after set-up'; fi
if [ "$(rh_as "$RH_OLD" aal2 'select public.recovery_gate_ok();')" = f ]; then pass 'Gate: tokens from before recovery stay refused'; else fail 'Gate: stale token revived'; fi
if [ "$(rh_sql "select position('recovery_gate_ok' in prosrc) > 0 from pg_proc where proname='require_second_factor_for_api';")" = t ]; then pass 'Gate: the API hook still includes the recovery check'; else fail 'Gate: a later migration dropped the recovery check from the API hook'; fi

psql -d pfe_rls -q -c "delete from auth.mfa_factors;" -c "delete from public.console_staff where user_id in ('$RH_AGENT','$RH_SEC','$RH_OWNER','$RH_BUSY');"

# Sourced by the disposable PG17 harness; never run against a linked project.
echo '=== Two-step Support reset ==='
SR_C="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('reset-customer@example.test') returning id;" | head -1)"
SR_APPROVER="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('reset-approver@example.test') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "insert into public.console_staff (user_id, role, status) values ('$SR_APPROVER', 'security_admin', 'active');"
# console_call also echoes the session settings; the result is the last value.
sr_last_id() { grep -Eo '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12} *$' | tr -d ' '; }
SR_TICKET="$(console_call "$CON_SUPPORT" aal2 "select public.console_support_create('Lost phone', 'account_access', 'high', '$SR_C', null);" | sr_last_id)"
sr_request() { console_call "$1" "$2" "select public.console_mfa_reset_request('$3', '$SR_TICKET', '${4:-Identity confirmed on a call}');"; }
sr_server() { psql -d pfe_rls -t -A -c "set role service_role; $1" 2>&1 | tail -1; }

check_console 'Reset: refused without an authenticator to reset' "$(sr_request "$CON_SUPPORT" aal2 "$SR_C")" 'mfa_not_enrolled'
psql -d pfe_rls -q -c "insert into auth.mfa_factors (user_id, status) values ('$SR_C', 'verified'), ('$CON_OWNER', 'verified');"
check_console 'Reset: staff need their own second factor' "$(sr_request "$CON_SUPPORT" aal1 "$SR_C")" 'mfa_required'
check_console 'Reset: a customer cannot request one' "$(sr_request "$SR_C" aal2 "$SR_C")" 'not_authorized'
check_console 'Reset: a staff account cannot be targeted' "$(sr_request "$CON_SUPPORT" aal2 "$CON_OWNER")" 'staff_account'
check_console 'Reset: a reason is required' "$(sr_request "$CON_SUPPORT" aal2 "$SR_C" 'ok')" 'reason_required'
SR_OTHER="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('reset-other@example.test') returning id;" | head -1)"
psql -d pfe_rls -q -c "insert into auth.mfa_factors (user_id, status) values ('$SR_OTHER', 'verified');"
check_console 'Reset: the ticket must be the same customer' "$(sr_request "$CON_SUPPORT" aal2 "$SR_OTHER")" 'ticket_required'

SR_ID="$(sr_request "$CON_OWNER" aal2 "$SR_C" | sr_last_id)"
if [[ "$SR_ID" =~ ^[0-9a-f-]{36}$ ]]; then pass 'Reset: a request is recorded'; else fail "Reset: request failed ($SR_ID)"; fi
check_console 'Reset: only one open request' "$(sr_request "$CON_SUPPORT" aal2 "$SR_C")" 'already_pending'
if [ "$(sr_server "select public.mfa_reset_available('$SR_C');")" = f ]; then pass 'Reset: a waiting request grants nothing'; else fail 'Reset: pending request usable'; fi
check_console 'Reset: the requester cannot approve' "$(console_call "$CON_OWNER" aal2 "select public.console_mfa_reset_decide('$SR_ID', 'approve');")" 'self_approval_forbidden'
check_console 'Reset: a support agent cannot approve' "$(console_call "$CON_SUPPORT" aal2 "select public.console_mfa_reset_decide('$SR_ID', 'approve');")" 'not_authorized'
check_console 'Reset: a second person approves' "$(console_call "$SR_APPROVER" aal2 "select public.console_mfa_reset_decide('$SR_ID', 'approve');")" 'approved'

if as_user_aal "$SR_C" aal1 "select public.claim_mfa_reset('$SR_C');" >/dev/null 2>&1; then fail 'Reset: a session claimed directly'; else pass 'Reset: only the server can complete it'; fi
if [ -z "$(sr_server "select public.claim_mfa_reset('$SR_OTHER');")" ]; then pass 'Reset: another account gets nothing'; else fail 'Reset: approval used by another account'; fi
if [ "$(sr_server "select public.mfa_reset_available('$SR_C');")" = t ]; then pass 'Reset: the customer can see it is approved'; else fail 'Reset: approval not available'; fi
if [ "$(sr_server "select public.claim_mfa_reset('$SR_C');")" = "$SR_ID" ]; then pass 'Reset: the approval is used once'; else fail 'Reset: claim failed'; fi
if [ -z "$(sr_server "select public.claim_mfa_reset('$SR_C');")" ]; then pass 'Reset: it cannot be used twice'; else fail 'Reset: approval reused'; fi
sr_server "select public.release_mfa_reset('$SR_ID');" >/dev/null
psql -d pfe_rls -q -c "update public.mfa_reset_requests set expires_at = now() - interval '1 minute' where id = '$SR_ID';"
if [ -z "$(sr_server "select public.claim_mfa_reset('$SR_C');")" ]; then pass 'Reset: an approval expires'; else fail 'Reset: expired approval used'; fi
SR_ID2="$(sr_request "$CON_SUPPORT" aal2 "$SR_C" | sr_last_id)"
if [[ "$SR_ID2" =~ ^[0-9a-f-]{36}$ ]]; then pass 'Reset: an expired approval does not block a new request'; else fail "Reset: blocked by expired approval ($SR_ID2)"; fi
check_console 'Reset: the approver sees what is waiting' "$(console_call "$SR_APPROVER" aal2 "select public.console_mfa_reset_list();")" "$SR_ID2"
console_call "$SR_APPROVER" aal2 "select public.console_mfa_reset_cancel('$SR_ID2');" >/dev/null
check_console 'Reset: a withdrawn request cannot be approved' "$(console_call "$SR_APPROVER" aal2 "select public.console_mfa_reset_decide('$SR_ID2', 'approve');")" 'not_pending'
psql -d pfe_rls -q -c "delete from auth.mfa_factors where user_id in ('$SR_C', '$SR_OTHER', '$CON_OWNER');"

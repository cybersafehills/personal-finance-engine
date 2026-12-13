# Sourced by the disposable PG17 harness; never run against a linked project.
echo '=== Two-step Support reset ==='
SR_C="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('reset-customer@example.test') returning id;" | head -1)"
SR_SECURITY="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('reset-security@example.test') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "insert into public.console_staff (user_id, role, status) values ('$SR_SECURITY', 'security_admin', 'active');" \
  -c "update auth.users set email_confirmed_at = now() where id = '$SR_C';"
# console_call also echoes the session settings; the result is the last value.
sr_last_id() { grep -Eo '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12} *$' | tr -d ' '; }
SR_TICKET="$(console_call "$CON_SUPPORT" aal2 "select public.console_support_create('Lost phone', 'account_access', 'high', '$SR_C', null);" | sr_last_id)"
# Like console_call, with the time the two-step code was entered ($4 seconds ago).
sr_call() {
  psql -d pfe_rls -t -A -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false); select set_config('request.jwt.claims', json_build_object('sub','$1','aal','$2','amr',json_build_array(json_build_object('method','totp','timestamp', extract(epoch from now())::bigint - ${4:-0})))::text, false); $3" 2>&1 \
    | grep -Ev '^(SET|INSERT [0-9]+ [0-9]+|UPDATE [0-9]+|DELETE [0-9]+)$' | grep -Ev '^\s*$' | grep -v 'set_config' | grep -v '"sub"' | tr '\n' ' '
}
SR_CHECKS="array['registered_phone_callback','account_history_questions']"
sr_request() { sr_call "$1" "$2" "select public.console_mfa_reset_grant('$3', '$SR_TICKET', '${4:-Identity confirmed on a call}', $SR_CHECKS);" | { out="$(cat)"; grep -Eo '"id": "[0-9a-f-]{36}"' <<<"$out" | grep -Eo '[0-9a-f-]{36}' || echo "$out"; }; }
# Issue a fresh emailed code and complete with it; prints the grant id or nothing.
sr_claim() {
  psql -d pfe_rls -q -c "update public.mfa_reset_requests set code_sent_at = now() - interval '2 minutes', code_sends = 0 where user_id = '$1';"
  local code
  code="$(sr_server "select public.issue_mfa_reset_code('$1') ->> 'code';")"
  [ -n "$code" ] || return 0
  sr_server "select public.claim_mfa_reset('$1', '$code') ->> 'id';"
}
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

check_console 'Reset: a security administrator cannot grant one' "$(sr_request "$SR_SECURITY" aal2 "$SR_C")" 'not_authorized'
SR_ID="$(sr_request "$CON_SUPPORT" aal2 "$SR_C")"
if [[ "$SR_ID" =~ ^[0-9a-f-]{36}$ ]]; then pass 'Reset: one support agent can grant it'; else fail "Reset: grant failed ($SR_ID)"; fi
check_console 'Reset: only one open grant' "$(sr_request "$CON_SUPPORT" aal2 "$SR_C")" 'already_approved'
if as_user_aal "$SR_C" aal1 "select public.claim_mfa_reset('$SR_C', '00000000');" >/dev/null 2>&1; then fail 'Reset: a session claimed directly'; else pass 'Reset: only the server can complete it'; fi
if [ -z "$(sr_claim "$SR_OTHER")" ]; then pass 'Reset: another account gets nothing'; else fail 'Reset: approval used by another account'; fi
if [ "$(sr_server "select public.mfa_reset_available('$SR_C');")" = t ]; then pass 'Reset: the customer can see it is approved'; else fail 'Reset: approval not available'; fi
if [ "$(sr_claim "$SR_C")" = "$SR_ID" ]; then pass 'Reset: the approval is used once'; else fail 'Reset: claim failed'; fi
if [ -z "$(sr_claim "$SR_C")" ]; then pass 'Reset: it cannot be used twice'; else fail 'Reset: approval reused'; fi
sr_server "select public.release_mfa_reset('$SR_ID');" >/dev/null
psql -d pfe_rls -q -c "update public.mfa_reset_requests set expires_at = now() - interval '1 minute' where id = '$SR_ID';"
if [ -z "$(sr_claim "$SR_C")" ]; then pass 'Reset: an approval expires'; else fail 'Reset: expired approval used'; fi
SR_ID2="$(sr_request "$CON_SUPPORT" aal2 "$SR_C")"
if [[ "$SR_ID2" =~ ^[0-9a-f-]{36}$ ]]; then pass 'Reset: an expired grant does not block a new one'; else fail "Reset: blocked by expired grant ($SR_ID2)"; fi
check_console 'Reset: staff see the grant' "$(console_call "$CON_SUPPORT" aal2 "select public.console_mfa_reset_list('$SR_C');")" "$SR_ID2"
check_console 'Reset: a customer cannot withdraw it' "$(console_call "$SR_C" aal2 "select public.console_mfa_reset_cancel('$SR_ID2');")" 'not_authorized'
console_call "$CON_SUPPORT" aal2 "select public.console_mfa_reset_cancel('$SR_ID2');" >/dev/null
if [ -z "$(sr_claim "$SR_C")" ]; then pass 'Reset: a withdrawn grant cannot be used'; else fail 'Reset: withdrawn grant used'; fi
# An approval is for the authenticator that was lost. If the account has since
# been given a new one (a recovery code, or the old phone turned up), the
# approval must not be able to remove it.
SR_ID3="$(sr_request "$CON_SUPPORT" aal2 "$SR_C")"
psql -d pfe_rls -q -c "delete from auth.mfa_factors where user_id = '$SR_C';" \
  -c "insert into auth.mfa_factors (user_id, status) values ('$SR_C', 'verified');"
if [ "$(sr_server "select public.mfa_reset_available('$SR_C');")" = f ]; then pass 'Reset: not offered against a newer authenticator'; else fail 'Reset: offered against a newer authenticator'; fi
if [ -z "$(sr_claim "$SR_C")" ]; then pass 'Reset: it cannot remove a newer authenticator'; else fail 'Reset: removed a newer authenticator'; fi
if console_call "$CON_SUPPORT" aal2 "select public.console_mfa_reset_list('$SR_C');" | grep -q '"status": *"approved"'; then fail 'Reset: staff still see an outdated approval as open'; else pass 'Reset: staff see an outdated approval as expired'; fi
# Keep this fixture under the three-approvals-a-week limit.
psql -d pfe_rls -q -c "update public.mfa_reset_requests set created_at = now() - interval '8 days' where id = '$SR_ID';"
SR_ID4="$(sr_request "$CON_SUPPORT" aal2 "$SR_C")"
if [[ "$SR_ID4" =~ ^[0-9a-f-]{36}$ && "$SR_ID4" != "$SR_ID3" ]]; then pass 'Reset: an outdated grant does not block a new one'; else fail "Reset: blocked by outdated grant ($SR_ID4)"; fi
if [ "$(sr_claim "$SR_C")" = "$SR_ID4" ]; then pass 'Reset: the new grant works'; else fail 'Reset: new grant refused'; fi

psql -d pfe_rls -q -c "delete from auth.mfa_factors where user_id in ('$SR_C', '$SR_OTHER', '$CON_OWNER');"

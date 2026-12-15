# Sourced by the disposable PG harness; never run against a linked project.
# A phone that signed out stops receiving the previous person's alerts
# (20270313000000_push_device_revocation.sql).
echo '=== Push device revocation ==='

PR_TOKEN='ExponentPushToken[pr-phone-1]'
PR_S1="$(printf 'a%.0s' $(seq 64))"; PR_S2="$(printf 'b%.0s' $(seq 64))"
pr_user() { psql -d pfe_rls -t -A -q -c "insert into auth.users (email) values ('$1') returning id;" | head -1; }
PR_A="$(pr_user pr-a@example.com)"; PR_B="$(pr_user pr-b@example.com)"
pr_session() { psql -d pfe_rls -t -A -q -c "insert into auth.sessions (user_id) values ('$1') returning id;" | head -1; }
PR_SA="$(pr_session "$PR_A")"; PR_SB="$(pr_session "$PR_B")"
pr_q() { psql -d pfe_rls -t -A -q -c "$1"; }
pr_register() { # user session token secret
  psql -d pfe_rls -t -A -q -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false); select set_config('request.jwt.claims', '{\"sub\":\"$1\",\"aal\":\"aal1\",\"session_id\":\"$2\"}', false); select public.register_push_device('$3', 'ios', '$4');" >/dev/null 2>&1
}
pr_revoke() { psql -d pfe_rls -v ON_ERROR_STOP=1 -t -A -q -c "set role anon; select public.revoke_push_device('$1', '$2');" >/dev/null 2>&1; }
pr_owner() { pr_q "select coalesce((select user_id::text from public.push_devices where expo_push_token = '$PR_TOKEN'), 'none');"; }
pr_notify() { pr_q "insert into public.notifications(workspace_id,user_id,event_key,channel,title)
  select m.workspace_id, '$1', 'transaction.large', 'in_app', 'pr-probe' from public.workspace_memberships m where m.user_id = '$1' limit 1;"; }
pr_claimed() { # user -> number of phones a fresh alert would reach
  pr_q "delete from public.notifications where title = 'pr-probe';"; pr_notify "$1"
  pr_q "select coalesce(sum(cardinality(c.tokens)), 0) from public.claim_notification_pushes(gen_random_uuid(), 200, 300) c join public.notifications n on n.id = c.id where n.title = 'pr-probe' and n.user_id = '$1';"
}
pr_check() { if [ "$2" = "$3" ]; then pass "Push revocation: $1"; else fail "Push revocation: $1 (got '$2', expected '$3')"; fi; }

pr_register "$PR_A" "$PR_SA" "$PR_TOKEN" "$PR_S1"
pr_check 'a phone registers with its session' "$(pr_q "select user_id = '$PR_A' and session_id = '$PR_SA' from public.push_devices where expo_push_token = '$PR_TOKEN';")" 't'
pr_check 'the secret itself is not stored' "$(pr_q "select count(*) from public.push_devices d where d::text like '%$PR_S1%';")" '0'
pr_check 'a signed-in phone receives alerts' "$(pr_claimed "$PR_A")" '1'

pr_revoke "$PR_TOKEN" "$PR_S2"
pr_check 'a wrong secret removes nothing' "$(pr_owner)" "$PR_A"
if psql -d pfe_rls -t -A -q -c "set role anon; select public.register_push_device('$PR_TOKEN','ios','$PR_S1');" >/dev/null 2>&1; then fail 'Push revocation: anon can register'; else pass 'Push revocation: anon cannot register a phone'; fi
if psql -d pfe_rls -t -A -q -c "set role anon; select * from public.push_devices;" >/dev/null 2>&1; then fail 'Push revocation: anon can read push_devices'; else pass 'Push revocation: anon cannot read push_devices'; fi

# Signed out offline, back online later: no session, token and secret only.
pr_revoke "$PR_TOKEN" "$PR_S1"
pr_check 'the phone removes its own row with no session' "$(pr_owner)" 'none'
pr_check 'and receives nothing more' "$(pr_claimed "$PR_A")" '0'

# Offline sign-out, then someone else signs in on the same phone before the removal runs.
pr_register "$PR_A" "$PR_SA" "$PR_TOKEN" "$PR_S1"
pr_register "$PR_B" "$PR_SB" "$PR_TOKEN" "$PR_S2"
pr_check 'the phone moves to the next person' "$(pr_owner)" "$PR_B"
pr_check 'the previous person gets nothing on it' "$(pr_claimed "$PR_A")" '0'
pr_revoke "$PR_TOKEN" "$PR_S1"
pr_check "a late removal leaves the next person's phone alone" "$(pr_owner)" "$PR_B"
pr_check 'who keeps receiving alerts' "$(pr_claimed "$PR_B")" '1'

# The session ended without the phone (signed out elsewhere, password changed, revoked).
pr_q "update auth.sessions set not_after = now() - interval '1 minute' where id = '$PR_SB';"
pr_check 'an expired session receives nothing' "$(pr_claimed "$PR_B")" '0'
pr_q "delete from auth.sessions where id = '$PR_SB';"
pr_check 'a revoked session receives nothing' "$(pr_claimed "$PR_B")" '0'
PR_SB2="$(pr_session "$PR_B")"; pr_register "$PR_B" "$PR_SB2" "$PR_TOKEN" "$PR_S2"
pr_check 'signing in again restores alerts' "$(pr_claimed "$PR_B")" '1'

if psql -d pfe_rls -t -A -q -c "set role authenticated; select public.push_device_session_live(null);" >/dev/null 2>&1; then fail 'Push revocation: clients can probe sessions'; else pass 'Push revocation: clients cannot probe sessions'; fi
pr_q "select public.execute_account_deletion('$PR_B');" >/dev/null
pr_check 'deleting the account removes the phone' "$(pr_owner)" 'none'
pr_q "select public.execute_account_deletion('$PR_A');" >/dev/null

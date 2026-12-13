# Sourced by the disposable PG17 harness; never run against a linked project.
echo '=== Second factor required to read ==='
SF_U="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('second-factor@example.test') returning id;" | head -1)"
SF_WS="$(psql -d pfe_rls -t -A -c "select id from public.workspaces where created_by='$SF_U' and kind='personal' limit 1;")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "insert into public.accounts (workspace_id, name, provider, currency) values ('$SF_WS', 'sf', 'mtn_momo', 'RWF');"

sf_gate() { # aal, path
  as_user_aal "$SF_U" "$1" "select set_config('request.path', '$2', false); select public.require_second_factor_for_api(); select 'ok';" 2>&1
}
sf_accounts() { as_user_aal "$SF_U" "$1" "select count(*) from public.accounts where workspace_id='$SF_WS';"; }

if [ "$(sf_gate aal1 /accounts)" = ok ] && [ "$(sf_accounts aal1)" = 1 ]; then pass 'Second factor: without one, a password session reads as before'; else fail 'Second factor: unenrolled user was blocked'; fi

psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "insert into auth.mfa_factors (user_id, status) values ('$SF_U', 'unverified');"
if [ "$(sf_gate aal1 /accounts)" = ok ]; then pass 'Second factor: a half-finished enrolment blocks nothing'; else fail 'Second factor: unverified factor blocked'; fi

psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "update auth.mfa_factors set status='verified' where user_id='$SF_U';"
SF_REFUSED="$(sf_gate aal1 /accounts || true)"
if [[ "$SF_REFUSED" == *mfa_required* ]]; then pass 'Second factor: a password-only API request is refused'; else fail 'Second factor: password-only API request passed'; fi
if [ "$(sf_accounts aal1)" = 0 ]; then pass 'Second factor: live-update tables show nothing to a password-only session'; else fail 'Second factor: password-only session read rows'; fi
if [ "$(sf_gate aal2 /accounts)" = ok ] && [ "$(sf_accounts aal2)" = 1 ]; then pass 'Second factor: the code restores access'; else fail 'Second factor: aal2 was blocked'; fi
if [ "$(sf_gate aal1 /rpc/unregister_push_device)" = ok ]; then pass 'Second factor: sign-out can still stop notifications'; else fail 'Second factor: push removal refused'; fi

for sf_path in console_my_access invite_preview resolve_payment_request resolve_payment_request_with_details; do
  if [ "$(sf_gate aal1 /rpc/$sf_path || true)" = ok ]; then pass "Second factor: $sf_path stays reachable before the code"; else fail "Second factor: $sf_path refused before the code"; fi
done
SF_NEAR="$(sf_gate aal1 /rpc/console_my_access_export || true)"
if [[ "$SF_NEAR" == *mfa_required* ]]; then pass 'Second factor: the exceptions match whole paths only'; else fail 'Second factor: a look-alike path passed'; fi

SF_SERVICE="$(psql -d pfe_rls -t -A -c "set role service_role; select set_config('request.jwt.claims','{\"role\":\"service_role\"}',false); select public.require_second_factor_for_api(); select 'ok';" 2>&1 | tail -1)"
SF_ANON="$(psql -d pfe_rls -t -A -c "set role anon; select set_config('request.jwt.claims','{\"role\":\"anon\"}',false); select public.require_second_factor_for_api(); select 'ok';" 2>&1 | tail -1)"
if [ "$SF_SERVICE" = ok ] && [ "$SF_ANON" = ok ]; then pass 'Second factor: server and visitor requests are unaffected'; else fail "Second factor: service=$SF_SERVICE anon=$SF_ANON"; fi

# The exceptions excuse the code, never a pending re-enrolment.
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "insert into public.mfa_recovery_gates (user_id, required_at) values ('$SF_U', clock_timestamp());"
SF_GATED="$(sf_gate aal1 /rpc/console_my_access || true) $(sf_gate aal1 /rpc/invite_preview || true)"
if [[ "$SF_GATED" == *mfa_reenrollment_required*mfa_reenrollment_required* ]]; then pass 'Second factor: a pending re-enrolment is not excused by the exceptions'; else fail 'Second factor: an exception opened a gated account'; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "delete from public.mfa_recovery_gates where user_id='$SF_U';"

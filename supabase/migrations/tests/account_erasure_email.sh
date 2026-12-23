# shellcheck shell=bash
# Sourced by run_migration_tests.sh: uses pass/fail and pfe_rls (disposable database only).
# Erasing an account also removes rows that hold only its email address (20270412000200, finding 016).
echo "=== Account erasure removes the email address ==="
aee_q() { psql -d pfe_rls -q -t -A -c "$1" 2>&1 || true; }
aee_expect() { if [ "$2" = "$3" ]; then pass "Erasure email: $1"; else fail "Erasure email: $1 (got: $2)"; fi; }
aee_left() { aee_q "select (select count(*) from public.auth_login_attempts where lower(email) = '$1') || ':' || (select count(*) from public.waitlist_signups where email = '$1') || ':' || (select count(*) from public.workspace_invites where lower(email) = '$1');"; }

AEE_U="$(aee_q "insert into auth.users (email, email_confirmed_at) values ('AEE_one@example.test', now()) returning id;" | head -1)"
AEE_OTHER="$(aee_q "insert into auth.users (email, email_confirmed_at) values ('aeexone@example.test', now()) returning id;" | head -1)"
AEE_WS="$(aee_q "select workspace_id from public.workspace_memberships where user_id = '$AEE_OTHER' limit 1;")"
aee_q "update public.workspace_plans set plan = 'household', assigned_by = 'admin' where workspace_id = '$AEE_WS';" >/dev/null
for e in aee_one@example.test aeexone@example.test; do
  aee_q "select public.record_login_attempt(initcap('$e'), true);
    insert into public.waitlist_signups (email, heard_from, main_goal, phone) values ('$e', 'website', 'spending', 'iphone');
    insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by, expires_at)
      values ('$AEE_WS', initcap('$e'), 'member', 'aee-$e', 'aee', '$AEE_OTHER', now() + interval '7 days');" >/dev/null
done
aee_expect "both people have one of each row" "$(aee_left aee_one@example.test)/$(aee_left aeexone@example.test)" "1:1:1/1:1:1"
aee_q "set role service_role; select public.erase_account('$AEE_U');" >/dev/null
aee_expect "the erased person's email is gone from all three tables" "$(aee_q "select count(*) from auth.users where id = '$AEE_U';")/$(aee_left aee_one@example.test)" "0/0:0:0"
aee_expect "a similar address belonging to somebody else stays" "$(aee_left aeexone@example.test)" "1:1:1"
aee_expect "only the server can erase an account" \
  "$(aee_q "select has_function_privilege('anon', 'public.erase_account(uuid)', 'execute') or has_function_privilege('authenticated', 'public.erase_account(uuid)', 'execute');")" "f"
aee_q "set role service_role; select public.erase_account('$AEE_OTHER');" >/dev/null

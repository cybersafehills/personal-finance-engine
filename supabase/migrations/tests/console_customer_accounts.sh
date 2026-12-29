# shellcheck shell=bash
# Sourced by run_migration_tests.sh: uses pass/fail and pfe_rls (disposable database only).
# Customer emails and pause, suspend, reactivate, delete from the console (20270422000000).
echo "=== Console customer accounts ==="
ca_q() { psql -d pfe_rls -q -t -A -c "$1" 2>&1 || true; }
ca_expect() { if printf '%s' "$2" | grep -q -- "$3"; then pass "Customer accounts: $1"; else fail "Customer accounts: $1 (got: $2)"; fi; }
ca_new() { ca_q "insert into auth.users (email, email_confirmed_at) values ('$1', now()) returning id;" | head -1; }
# ca_as <user> <sql> [seconds since the two-step code; default 10]
ca_as() {
  local ts=$(( $(date +%s) - ${3:-10} ))
  ca_q "set role authenticated; select set_config('request.jwt.claim.sub','$1',false), set_config('request.jwt.claims','{\"sub\":\"$1\",\"aal\":\"aal2\",\"amr\":[{\"method\":\"totp\",\"timestamp\":$ts}]}',false); $2" | awk '/ERROR:/ {e=$0} {l=$0} END {print (e ? e : l)}'
}
ca_act() { ca_as "$CA_OWNER" "select 'done' || public.console_customer_action('$1','$2','${4:-Asked for by the test}',${3:-null})::text;"; }
ca_status() { ca_as "$CA_OWNER" "select public.console_customer_account('$1') ->> 'status';"; }
ca_blocked() { ca_as "$1" "select public.require_second_factor_for_api()::text || 'open';"; }

CA_OWNER="$(ca_new ca-owner@example.test)"; CA_ADMIN="$(ca_new ca-admin@example.test)"; CA_SUPPORT="$(ca_new ca-support@example.test)"
CA_U="$(ca_new ca_person@example.test)"; CA_V="$(ca_new caxperson@example.test)"; CA_W="$(ca_new ca-shared@example.test)"
ca_q "insert into public.console_staff (user_id, role) values ('$CA_OWNER','platform_owner'),('$CA_ADMIN','platform_admin'),('$CA_SUPPORT','support_agent');" >/dev/null

# Emails
ca_find() { ca_as "$1" "select public.console_customer_directory('$2')::text;"; }
ca_expect "the owner finds a customer by email" "$(ca_find "$CA_OWNER" CA_person@example)" '"email": "ca_person@example.test"'
CA_HIT="$(ca_find "$CA_OWNER" ca_person@example)"
if printf '%s' "$CA_HIT" | grep -q caxperson; then fail "Customer accounts: _ matched any character"; else pass "Customer accounts: _ in an email is not a wildcard"; fi
ca_expect "an administrator cannot search by email" "$(ca_find "$CA_ADMIN" ca_person@example)" '^\[\]$'
ca_expect "a support agent cannot search by email" "$(ca_find "$CA_SUPPORT" ca_person@example)" '^\[\]$'
CA_ROW="$(ca_find "$CA_SUPPORT" "$CA_U")"
if printf '%s' "$CA_ROW" | grep -q customer_ref && ! printf '%s' "$CA_ROW" | grep -Eq 'email|is_staff|store_sub'; then pass "Customer accounts: other roles get the row without the email"; else fail "Customer accounts: support row was $CA_ROW"; fi
ca_expect "an administrator cannot open the account card" "$(ca_as "$CA_ADMIN" "select public.console_customer_account('$CA_U');")" "not_authorized"

# Who may act, and on whom
ca_expect "an administrator cannot suspend" "$(ca_as "$CA_ADMIN" "select public.console_customer_action('$CA_U','suspend','Asked for by the test');")" "not_authorized"
ca_expect "a customer cannot suspend" "$(ca_as "$CA_V" "select public.console_customer_action('$CA_U','suspend','Asked for by the test');")" "not_authorized"
ca_expect "an old two-step code is refused" "$(ca_as "$CA_OWNER" "select public.console_customer_action('$CA_U','suspend','Asked for by the test');" 1000)" "mfa_stale"
ca_expect "own account is refused" "$(ca_act "$CA_OWNER" delete_now)" "own_account"
ca_expect "staff are refused" "$(ca_act "$CA_ADMIN" delete_now)" "staff_customer"
ca_expect "a short reason is refused" "$(ca_act "$CA_U" suspend null no)" "reason_required"
ca_expect "an unknown action is refused" "$(ca_act "$CA_U" ban)" "invalid_kind"
ca_expect "a pause needs an end" "$(ca_act "$CA_U" pause)" "invalid_pause_end"
ca_expect "a customer cannot read the holds" "$(ca_as "$CA_U" "select count(*) from public.customer_account_holds;")" "permission denied"

# Suspend and reactivate
ca_q "insert into auth.sessions (user_id) values ('$CA_U'), ('$CA_V');" >/dev/null
ca_expect "before: the API answers" "$(ca_blocked "$CA_U")" "open"
ca_expect "suspend works" "$(ca_act "$CA_U" suspend)" "done"
ca_expect "the API refuses a token issued before" "$(ca_blocked "$CA_U")" "account_blocked"
ca_expect "rows are refused too" "$(ca_as "$CA_U" "select count(*) from public.workspaces;")" "^0$"
ca_expect "only that person's sessions are gone" "$(ca_q "select count(*) filter (where user_id = '$CA_U') || ':' || count(*) filter (where user_id = '$CA_V') from auth.sessions;")" "^0:1$"
ca_expect "somebody else is unaffected" "$(ca_blocked "$CA_V")" "open"
ca_expect "the list filters by suspended" "$(ca_as "$CA_OWNER" "select public.console_customer_directory('$CA_U','suspended')::text;")" "ca_person"
ca_q "update public.security_enforcement_controls set enabled = false;" >/dev/null
ca_expect "the two-step kill switch does not lift a block" "$(ca_as "$CA_U" "select public.session_assurance_ok();")" "^f$"
ca_q "update public.security_enforcement_controls set enabled = true;" >/dev/null
ca_expect "reactivating needs no fresh code" "$(ca_as "$CA_OWNER" "select 'done' || public.console_customer_action('$CA_U','reactivate','Asked for by the test')::text;" 5000)" "done"
ca_expect "the API answers again" "$(ca_blocked "$CA_U")" "open"
ca_expect "reactivating twice is refused" "$(ca_act "$CA_U" reactivate)" "already_active"

# Pause ends by itself
ca_expect "pause works" "$(ca_act "$CA_U" pause "now() + interval '2 days'")" "done"
ca_expect "paused is shown" "$(ca_status "$CA_U")" "^paused$"
ca_expect "paused is blocked" "$(ca_blocked "$CA_U")" "account_blocked"
ca_q "update auth.users set banned_until = now() - interval '1 second' where id = '$CA_U'; update public.customer_account_holds set ends_at = now() - interval '1 second' where user_id = '$CA_U' and lifted_at is null;" >/dev/null
ca_expect "a pause that ended is active again" "$(ca_status "$CA_U")/$(ca_blocked "$CA_U")" "^active/open$"

# Delete with 30 days, undone
ca_expect "delete works after an ended pause" "$(ca_act "$CA_U" delete)" "done"
ca_expect "delete blocks and schedules 30 days out" "$(ca_blocked "$CA_U") $(ca_q "select status || ':' || (scheduled_for::date - now()::date) from public.account_deletion_requests where user_id = '$CA_U';")" "account_blocked.* scheduled:30"
ca_expect "it is not due yet" "$(ca_q "select count(*) from public.pending_account_deletions(500) d where d = '$CA_U';")" "^0$"
ca_expect "suspending it cannot lose the deletion" "$(ca_act "$CA_U" suspend)" "deletion_scheduled"
ca_expect "undo works" "$(ca_act "$CA_U" reactivate)" "done"
ca_expect "undo cancels the deletion" "$(ca_q "select status from public.account_deletion_requests where user_id = '$CA_U';")" "^cancelled$"

# A deletion the customer asked for is theirs
ca_as "$CA_V" "select public.request_account_deletion();" >/dev/null
ca_expect "the customer's own request is kept" "$(ca_act "$CA_V" delete)" "customer_asked_deletion"
ca_act "$CA_V" suspend >/dev/null; ca_act "$CA_V" reactivate >/dev/null
ca_expect "reactivating does not cancel it" "$(ca_q "select status from public.account_deletion_requests where user_id = '$CA_V';")" "^scheduled$"

# Shared Spaces are protected
CA_WS="$(ca_q "insert into public.workspaces (name, kind, created_by) values ('CA home','household','$CA_W') returning id;" | head -1)"
ca_q "insert into public.workspace_memberships (workspace_id, user_id, role, status) values ('$CA_WS','$CA_W','owner','active'),('$CA_WS','$CA_U','member','active') on conflict do nothing;" >/dev/null
ca_expect "an owner of a shared Space is not deleted" "$(ca_act "$CA_W" delete)" "owns_shared_space"
ca_expect "nor erased now" "$(ca_act "$CA_W" delete_now)" "owns_shared_space"
ca_expect "and is left untouched" "$(ca_status "$CA_W")" "^active$"

# Delete now
ca_expect "delete now works" "$(ca_act "$CA_U" delete_now)" "done"
ca_expect "the person is gone, the log row and other people stay" "$(ca_q "select (select count(*) from auth.users where id = '$CA_U') || ':' || (select count(*) from public.account_deletion_log where deleted_user_id = '$CA_U') || ':' || (select count(*) from auth.users where id = '$CA_W');")" "^0:1:1$"
ca_expect "erasing again finds nobody" "$(ca_act "$CA_U" delete_now)" "customer_not_found"
ca_expect "every action is audited without the reason" "$(ca_q "select string_agg(action, ',' order by created_at, action) || (bool_or(metadata::text like '%Asked for%'))::text from public.console_audit_events where target_id = left('$CA_U',8) and actor_user_id = '$CA_OWNER';")" "^customer.suspended,customer.reactivated,customer.paused,customer.deletion_scheduled,customer.reactivated,customer.erasedfalse$"

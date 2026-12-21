# Sourced by run_migration_tests.sh on disposable pfe_rls only, after
# recurring_payments.sh. Covers 20270404000000_missing_notification_alerts.sql.
echo '=== Alerts: large payments, goals, owners, sharing, reports ==='

ma_q() { psql -d pfe_rls -t -A -q -v ON_ERROR_STOP=1 -c "$1"; }
ma_check() { if [ "$2" = "$3" ]; then pass "Alerts: $1"; else fail "Alerts: $1 (got '$2', expected '$3')"; fi; }
ma_user() { ma_q "insert into auth.users (email) values ('$1') returning id;" | head -1; }
ma_who() { ma_q "select coalesce(string_agg(u.email, ',' order by u.email collate \"C\"), '') from public.notifications n join auth.users u on u.id = n.user_id where n.channel = 'in_app' and n.event_key = '$1' and n.resource_id = '$2';"; }

MA_O="$(ma_user ma-owner@example.com)"; MA_M="$(ma_user ma-member@example.com)"; MA_X="$(ma_user ma-outsider@example.com)"
MA_WS="$(ma_q "select workspace_id from public.workspace_memberships where user_id = '$MA_O' limit 1;")"
MA_HH="$(as_user "$MA_O" "select public.create_household_workspace('MA Home');")"
ma_q "set role service_role; insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$MA_HH', '$MA_M', 'member', 'active', now());" >/dev/null
ma_src() { ma_q "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, created_by) values ('$MA_O', 'mtn_momo', 'mobile_money', '$1', 'RWF', '$MA_O') returning id;" | head -1; }
MA_PRIV="$(ma_src 'MA private')"; MA_SHARED="$(ma_src 'MA shared')"

# --- Sharing ----------------------------------------------------------------
ma_sharing() { ma_q "select coalesce(string_agg(u.email || ':' || n.title, ' | ' order by n.created_at, u.email collate \"C\"), '') from public.notifications n join auth.users u on u.id = n.user_id where n.channel = 'in_app' and n.event_key = 'source.sharing_changed' and n.workspace_id = '$MA_HH';"; }
as_user "$MA_O" "select public.allocate_source_to_space('$MA_SHARED', '$MA_HH', 'share_account', false, now() - interval '30 days');" >/dev/null
ma_check 'sharing an account tells the other members, not its owner' "$(ma_sharing)" 'ma-member@example.com:An account was shared with you'
as_user "$MA_O" "select public.allocate_source_to_space('$MA_SHARED', '$MA_HH', 'share_account', false, now() - interval '30 days');" >/dev/null
ma_check 'sharing it again unchanged says nothing' "$(ma_q "select count(*) from public.notifications where channel = 'in_app' and event_key = 'source.sharing_changed' and workspace_id = '$MA_HH';")" '1'
as_user "$MA_O" "select public.set_source_visibility('$MA_SHARED', 'share_transactions');" >/dev/null
as_user "$MA_O" "select public.set_source_space_link_status('$MA_SHARED', '$MA_HH', 'paused');" >/dev/null
as_user "$MA_O" "select public.set_source_space_link_status('$MA_SHARED', '$MA_HH', 'active');" >/dev/null
ma_check 'narrowing, pausing and resuming each say what happened' "$(ma_q "select string_agg(title, ' | ' order by created_at) from public.notifications where channel = 'in_app' and event_key = 'source.sharing_changed' and workspace_id = '$MA_HH';")" \
  'An account was shared with you | What a shared account shows has changed | Sharing of an account was paused | Sharing of an account was turned back on'
ma_check 'no sharing alert names the account' "$(ma_q "select count(*) from public.notifications where event_key = 'source.sharing_changed' and workspace_id = '$MA_HH' and (title || coalesce(body, '')) like '%MA shared%';")" '0'

# --- Large payments ---------------------------------------------------------
ma_acct() { ma_q "insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$1', '$2', 'other', 'RWF', $3) returning id;" | head -1; }
MA_ACCT_WS="$(ma_acct "$MA_WS" 'MA wallet' null)"; MA_ACCT_HH="$(ma_acct "$MA_HH" 'MA home wallet' null)"
# ma_tx workspace source amount [occurred_at] [source kind] [extra col] [extra val] [pending]
ma_tx() {
  local msg=null acct="$MA_ACCT_WS" state="'success', 'settled', -$3, 0, true, 'test'"
  [ "$1" = "$MA_HH" ] && acct="$MA_ACCT_HH"
  [ "${8:-}" = pending ] && state="'pending', 'pending', 0, 0, false, 'test'"
  [ "${5:-mtn_momo}" = mtn_momo ] && msg="'$(ma_q "insert into public.momo_messages (raw_message, processing_status, message_fingerprint) values ('test', 'processed', gen_random_uuid()::text) returning id;" | head -1)'"
  ma_q "set role service_role; insert into public.transactions (momo_message_id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, settlement_state, principal_effect_rwf, fee_effect_rwf, affects_balance, effect_reason, amount_rwf, fee_rwf, occurred_at, parser_version, dedupe_fingerprint ${6:+, $6}) values ($msg, '${5:-mtn_momo}', $2, '$acct', '$1', 'send_money', 'out', $state, $3, 0, ${4:-now()}, 'test', gen_random_uuid()::text ${7:+, $7}) returning id;" | tail -1
}
# Who was told about a payment. A payment that was never saved is a failure, not silence.
ma_told() {
  if [ -z "$1" ]; then echo 'payment not saved'; else ma_who transaction.large "$1"; fi
}
MA_T="$(ma_tx "$MA_WS" null 100000)"
ma_check 'a payment at the limit tells its owner once' "$(ma_told "$MA_T")" 'ma-owner@example.com'
ma_check 'it says sent, with no amount' "$(ma_q "select title || '|' || (body ~ '[0-9]')::text || '|' || resource_type from public.notifications where resource_id = '$MA_T';")" 'Large payment sent|false|transaction'
ma_q "set role service_role; update public.transactions set category = 'Rent', settlement_state = 'settled' where id = '$MA_T';" >/dev/null
ma_check 'editing it later does not repeat the alert' "$(ma_q "select count(*) from public.notifications where resource_id = '$MA_T';")" '1'
ma_check 'just under the limit is quiet' "$(ma_told "$(ma_tx "$MA_WS" null 99999)")" ''
ma_check 'message history from a new phone is quiet' "$(ma_told "$(ma_tx "$MA_WS" null 500000 "now() - interval '2 days'")")" ''
ma_check 'a statement import is quiet' "$(ma_told "$(ma_tx "$MA_WS" null 500000 'now()' statement)")" ''
ma_check 'a suspected duplicate is quiet' "$(ma_told "$(ma_tx "$MA_WS" null 500000 'now()' mtn_momo dedupe_state "'possible_duplicate'")")" ''
ma_check 'a payment you typed in yourself is quiet' "$(ma_told "$(ma_tx "$MA_WS" null 500000 'now()' manual record_created_by_user_id "'$MA_O'")")" ''
ma_check "a private account's payment tells only its owner in a household" "$(ma_told "$(ma_tx "$MA_HH" "'$MA_PRIV'" 500000)")" 'ma-owner@example.com'
ma_check "a shared account's payment tells everyone it is shared with" "$(ma_told "$(ma_tx "$MA_HH" "'$MA_SHARED'" 500000)")" 'ma-member@example.com,ma-owner@example.com'
ma_check 'a household payment on no account tells nobody' "$(ma_told "$(ma_tx "$MA_HH" null 500000)")" ''
as_user "$MA_O" "insert into public.report_preferences (workspace_id, user_id, daily_report_enabled, alert_large_transaction_rwf) values ('$MA_WS', '$MA_O', true, 250000);" >/dev/null
ma_check 'your own higher limit is respected' "$(ma_told "$(ma_tx "$MA_WS" null 249999)")/$(ma_told "$(ma_tx "$MA_WS" null 250000)")" '/ma-owner@example.com'
as_user "$MA_O" "insert into public.space_member_notification_prefs (workspace_id, user_id, event_key, channel, enabled) values ('$MA_WS', '$MA_O', 'transaction.large', 'in_app', false);" >/dev/null
ma_check 'turning the alert off stops it' "$(ma_told "$(ma_tx "$MA_WS" null 900000)")" ''
as_user "$MA_O" "delete from public.space_member_notification_prefs where user_id = '$MA_O';" >/dev/null 2>&1 || ma_q "delete from public.space_member_notification_prefs where user_id = '$MA_O';" >/dev/null

MA_P="$(ma_tx "$MA_WS" null 900000 'now()' mtn_momo '' '' pending)"
MA_P_BEFORE="$(ma_told "$MA_P")"
ma_q "set role service_role; update public.transactions set status = 'success', settlement_state = 'settled', principal_effect_rwf = -900000, affects_balance = true where id = '$MA_P';" >/dev/null
ma_check 'a pending payment tells you when it settles, not before' "$MA_P_BEFORE/$(ma_told "$MA_P")" '/ma-owner@example.com'

# An alert that breaks must never lose the payment.
ma_q "alter function public.enqueue_notification_once(uuid, uuid[], text, text, text, text, uuid, text, jsonb, text) rename to ma_hidden;" >/dev/null
MA_BROKEN="$(ma_tx "$MA_WS" null 900000 2>/dev/null)"
ma_q "alter function public.ma_hidden(uuid, uuid[], text, text, text, text, uuid, text, jsonb, text) rename to enqueue_notification_once;" >/dev/null
ma_check 'a payment is still saved when its alert fails' "$(ma_q "select count(*) from public.transactions where id::text = '$MA_BROKEN';")/$(ma_told "$MA_BROKEN")" '1/'

# --- Goals ------------------------------------------------------------------
ma_goal() { ma_q "insert into public.financial_goals (workspace_id, goal_type, name, currency, target_amount_minor, created_by) values ('$1', 'general_savings', 'MA Car', 'RWF', 1000000, '$MA_O') returning id;" | head -1; }
ma_give() { ma_q "insert into public.goal_contributions (goal_id, workspace_id, amount_minor, created_by) values ('$1', '$2', $3, '$4');" >/dev/null; }
MA_G="$(ma_goal "$MA_HH")"
ma_give "$MA_G" "$MA_HH" 1000 "$MA_M"
ma_check "someone else's contribution tells the goal's owner" "$(ma_who goal.contribution "$MA_G")" 'ma-owner@example.com'
ma_give "$MA_G" "$MA_HH" 1000 "$MA_O"
ma_check 'your own contribution does not tell you' "$(ma_who goal.contribution "$MA_G")" 'ma-owner@example.com'
ma_give "$MA_G" "$MA_HH" 300000 "$MA_M"
ma_check 'reaching a milestone sends that alert instead of both' "$(ma_who goal.contribution "$MA_G")/$(ma_who goal.milestone "$MA_G")" 'ma-owner@example.com/ma-owner@example.com'

# --- Owners -----------------------------------------------------------------
MA_MEMBERSHIP="$(ma_q "select id from public.workspace_memberships where workspace_id = '$MA_HH' and user_id = '$MA_M';")"
ma_owner() { ma_q "select coalesce(string_agg(u.email || ':' || n.title, ' | ' order by n.created_at, u.email collate \"C\"), '') from public.notifications n join auth.users u on u.id = n.user_id where n.channel = 'in_app' and n.event_key = 'owner.transferred' and n.workspace_id = '$MA_HH';"; }
as_user "$MA_O" "select public.set_member_role('$MA_MEMBERSHIP', 'admin');" >/dev/null
ma_check 'a change that is not about owners is quiet' "$(ma_owner)" ''
as_user "$MA_O" "select public.set_member_role('$MA_MEMBERSHIP', 'owner');" >/dev/null
ma_check 'a new Owner is told, and the person who did it is not' "$(ma_owner)" 'ma-member@example.com:You are now an Owner'
MA_OWN_MEMBERSHIP="$(ma_q "select id from public.workspace_memberships where workspace_id = '$MA_HH' and user_id = '$MA_O';")"
as_user "$MA_O" "select public.set_member_role('$MA_OWN_MEMBERSHIP', 'member');" >/dev/null
ma_check 'stepping down tells the others' "$(ma_owner)" 'ma-member@example.com:You are now an Owner | ma-member@example.com:The Owners of a Space changed'

# --- Reports ----------------------------------------------------------------
ma_run() { ma_q "set role service_role; insert into public.report_runs (workspace_id, user_id, report_type, period_start, period_end, timezone, status, scheduled_for) values ('$1', '$2', 'daily', now() - $3::interval - interval '1 day', now() - $3::interval, 'Africa/Kigali', 'generated', now()) returning id;" | tail -1; }
MA_R="$(ma_run "$MA_WS" "$MA_O" "'1 hour'")"
ma_check 'a scheduled daily report says it is ready' "$(ma_who report.daily "$MA_R")" 'ma-owner@example.com'
ma_q "set role service_role; update public.report_runs set status = 'delivering' where id = '$MA_R'; update public.report_runs set status = 'generated' where id = '$MA_R';" >/dev/null
ma_check 'a delivery retry does not repeat it' "$(ma_who report.daily "$MA_R")" 'ma-owner@example.com'
ma_check 'an old report is quiet' "$(ma_who report.daily "$(ma_run "$MA_WS" "$MA_O" "'5 days'")")" ''
MA_XWS="$(ma_q "select workspace_id from public.workspace_memberships where user_id = '$MA_X' limit 1;")"
ma_check 'someone without scheduled reports is not told about one they just made' "$(ma_who report.daily "$(ma_run "$MA_XWS" "$MA_X" "'1 hour'")")" ''
ma_sum() { ma_q "set role service_role; select public.notify_period_summary('$MA_XWS', '$1', '$2', '2026-12-14', 'Your week in money', 'x');" | tail -1; }
ma_check 'a weekly summary is written once for a period' "$(ma_sum "$MA_X" weekly),$(ma_sum "$MA_X" weekly)" '1,0'
ma_check 'a summary is never queued as an email' "$(ma_q "select count(*) from public.notifications where channel = 'email' and user_id = '$MA_X';")" '0'
ma_check 'a summary cannot reach someone outside the Space' "$(ma_sum "$MA_O" weekly)" '0'
if ma_sum "$MA_X" yearly >/dev/null 2>&1; then fail 'Alerts: an unknown summary kind was accepted'; else pass 'Alerts: an unknown summary kind is refused'; fi
if as_user "$MA_X" "select public.notify_period_summary('$MA_XWS', '$MA_X', 'weekly', '2026-12-21', 'Forged', 'x');" >/dev/null 2>&1; then
  fail 'Alerts: a signed-in user could write a summary alert'
else
  pass 'Alerts: only the server can write a summary alert'
fi
ma_check 'catalog defaults and the resolver agree for every event' "$(ma_q "select count(*) from public.notification_event_catalog() c where c.default_in_app <> public.notification_default_enabled(c.event_key, 'in_app') or c.default_email <> public.notification_default_enabled(c.event_key, 'email');")" '0'

# --- Emails do not go out weeks late -----------------------------------------
ma_q "insert into public.notifications (workspace_id, user_id, event_key, channel, title, created_at) values
  ('$MA_XWS', '$MA_X', 'budget.exceeded', 'email', 'fresh', now()), ('$MA_XWS', '$MA_X', 'budget.exceeded', 'email', 'stale', now() - interval '4 days');" >/dev/null
ma_check 'only email alerts from the last three days are sent' "$(ma_q "select string_agg(c.title, ',') from public.claim_notification_emails(gen_random_uuid(), 200) c join auth.users u on u.email = c.email where u.id = '$MA_X';")" 'fresh'

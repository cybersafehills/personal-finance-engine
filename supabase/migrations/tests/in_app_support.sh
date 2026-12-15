# Sourced by the disposable PG17 harness; never run against a linked project.
# In-app customer support (20270306000000): requester isolation, staff
# permission, internal notes never reach a customer, validation / limits /
# idempotency, status rules, generic notifications, export and erasure.
echo '=== In-app support ==='
set +e  # a failed lookup must show as a FAIL line, not end the run

SP_A="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('support-a@example.com') returning id;" | head -1)"
SP_B="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('support-b@example.com') returning id;" | head -1)"
SP_ANALYST="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('support-analyst@example.com') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "insert into public.console_staff (user_id, role, status) values ('$SP_ANALYST', 'read_only_analyst', 'active');"
SP_WS_A="$(psql -d pfe_rls -t -A -c "select id from public.workspaces where kind = 'personal' and created_by = '$SP_A' limit 1;" | head -1)"
if [ -z "$SP_WS_A" ]; then
  echo "NOTE: no personal workspace was created for the test user; the notification checks will be skipped"
fi

sp() { console_call "$1" "${3:-aal1}" "$2"; }   # sp <user> <sql> [aal]
sp_id() { { grep -Eo '"id": *"[0-9a-f-]{36}"' || true; } | head -1 | grep -Eo '[0-9a-f-]{36}'; }
sp_has() { printf '%s' "$2" | grep -q -- "$3" && pass "Support: $1" || fail "Support: $1 (got: $2)"; }
sp_lacks() { printf '%s' "$2" | grep -q -- "$3" && fail "Support: $1 (found '$3' in: $2)" || pass "Support: $1"; }
SP_TOK1='11111111-1111-4111-8111-111111111111'
SP_CTX='{"platform": "ios", "app_version": "1.4.0", "screen": "Wallets"}'

# --- the release gate: OFF is the shipped state ---
SP_SW="$(psql -d pfe_rls -t -A -c "select enabled from public.support_channel_controls where key = 'in_app_support';")"
if [ "$SP_SW" = f ]; then pass 'Support: the in-app switch ships OFF'; else fail "Support: switch is '$SP_SW' at install"; fi
sp_has 'with the switch off a customer cannot open a request (direct call)' "$(sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'other', 'Hello there', 'A message body');")" 'support_disabled'
sp_has 'with the switch off a customer cannot list' "$(sp "$SP_A" "select public.support_my_requests();")" 'support_disabled'
sp_has 'with the switch off a customer cannot read, reply or reopen' "$(sp "$SP_A" "select public.support_my_request(gen_random_uuid()); select public.support_reply(gen_random_uuid(), gen_random_uuid(), 'hi'); select public.support_reopen(gen_random_uuid(), gen_random_uuid(), 'hi');")" 'support_disabled'
sp_has 'with the switch off the export still works' "$(sp "$SP_A" "select public.support_export_my_data();")" '"requests"'
sp_has 'with the switch off nothing was written' "$(psql -d pfe_rls -t -A -c "select count(*) from public.console_support_tickets where source = 'in_app';")" '^0$'
sp_has 'a support agent cannot flip the release switch' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_channel_set('in_app_support', true);")" 'not_authorized'
sp_has 'a platform administrator cannot flip the release switch' "$(console_call "$CON_ADMIN" aal2 "select public.console_support_channel_set('in_app_support', true);")" 'not_authorized'
sp_has 'a customer cannot flip the release switch' "$(sp "$SP_A" "select public.console_support_channel_set('in_app_support', true);" aal2)" 'not_authorized'
sp_has 'the owner needs MFA to flip it' "$(console_call "$CON_OWNER" aal1 "select public.console_support_channel_set('in_app_support', true);")" 'mfa_required'
# Missing configuration fails closed.
psql -d pfe_rls -q -c "create temp table _sw as select * from public.support_channel_controls where key = 'in_app_support'; delete from public.support_channel_controls where key = 'in_app_support';"
sp_has 'a missing switch row reads as OFF' "$(psql -d pfe_rls -t -A -c "select public.support_in_app_enabled();")" '^f$'
psql -d pfe_rls -q -c "insert into public.support_channel_controls (key, enabled) values ('in_app_support', false) on conflict do nothing;"
console_call "$CON_OWNER" aal2 "select public.console_support_channel_set('in_app_support', true);" >/dev/null
sp_has 'the owner (aal2) can turn it on, audited' "$(psql -d pfe_rls -t -A -c "select count(*) from public.console_audit_events where action = 'support.channel.set' and target_id = 'in_app_support';")" '^[1-9]'

# --- creating a request ---
SP_R1="$(sp "$SP_A" "select public.support_create_request('$SP_TOK1', 'payment_issue', 'Transfer not showing', 'My transfer from last night is not listed.', '$SP_CTX'::jsonb);")"
SP_T1="$(printf '%s' "$SP_R1" | sp_id)"
if [[ "$SP_T1" =~ ^[0-9a-f-]{36}$ ]]; then pass 'Support: a customer can open a request'; else fail "Support: create failed ($SP_R1)"; fi
sp_has 'the new request is Open and has a T- reference' "$SP_R1" '"status": "open"'
SP_R1B="$(sp "$SP_A" "select public.support_create_request('$SP_TOK1', 'payment_issue', 'Transfer not showing', 'My transfer from last night is not listed.');")"
sp_has 'retrying with the same token returns the same request' "$SP_R1B" "$SP_T1"
sp_has 'and says it was a duplicate' "$SP_R1B" '"duplicate": true'
SP_R1C="$(sp "$SP_A" "select public.support_create_request('22222222-2222-4222-8222-222222222222', 'payment_issue', 'Transfer not showing', 'My transfer from last night is not listed.');")"
sp_has 'the same words sent again with a new token do not make a second request' "$SP_R1C" "$SP_T1"
SP_N="$(psql -d pfe_rls -t -A -c "select count(*) from public.console_support_tickets where customer_id = '$SP_A' and source = 'in_app';")"
if [ "$SP_N" = 1 ]; then pass 'Support: exactly one request exists after the retries'; else fail "Support: $SP_N requests after retries"; fi

# --- validation ---
sp_has 'unknown category is rejected' "$(sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'hacking', 'Hello there', 'A message body');")" 'invalid_category'
sp_has 'staff-only category is rejected' "$(sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'unsorted', 'Hello there', 'A message body');")" 'invalid_category'
sp_has 'a short subject is rejected' "$(sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'other', 'ab', 'A message body');")" 'invalid_subject'
sp_has 'a long subject is rejected' "$(sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'other', repeat('x', 161), 'A message body');")" 'invalid_subject'
sp_has 'an empty body is rejected' "$(sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'other', 'Hello there', '    ');")" 'invalid_body'
sp_has 'an over-long body is rejected' "$(sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'other', 'Hello there', repeat('x', 4001));")" 'invalid_body'
sp_has 'control characters are rejected' "$(sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'other', 'Hello there', 'bad' || chr(7) || 'body');")" 'invalid_body'
sp_has 'unknown context keys are rejected' "$(sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'other', 'Hello there', 'A message body', '{\"device_id\": \"abc\"}'::jsonb);")" 'invalid_context'
sp_has 'a bad platform in the context is rejected' "$(sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'other', 'Hello there', 'A message body', '{\"platform\": \"toaster\"}'::jsonb);")" 'invalid_context'
sp_has 'an anonymous caller cannot create' "$(psql -d pfe_rls -t -A -c "set role anon; select public.support_create_request(gen_random_uuid(), 'other', 'Hello there', 'A message body');" 2>&1)" 'permission denied'

# --- isolation between two customers ---
sp_has 'the owner sees the request in their list' "$(sp "$SP_A" "select public.support_my_requests();")" "$SP_T1"
sp_lacks "another customer's list is empty of it" "$(sp "$SP_B" "select public.support_my_requests();")" "$SP_T1"
sp_has "another customer cannot read it (looks like not_found)" "$(sp "$SP_B" "select public.support_my_request('$SP_T1');")" 'not_found'
sp_has 'another customer cannot reply to it' "$(sp "$SP_B" "select public.support_reply('$SP_T1', gen_random_uuid(), 'Hi from B');")" 'not_found'
sp_has 'another customer cannot reopen it' "$(sp "$SP_B" "select public.support_reopen('$SP_T1', gen_random_uuid(), 'Hi from B');")" 'not_found'
sp_has 'a request that never existed reads the same' "$(sp "$SP_B" "select public.support_my_request('00000000-0000-0000-0000-00000000dead');")" 'not_found'
sp "$SP_B" "select public.support_mark_seen('$SP_T1');" >/dev/null
SP_SEEN="$(psql -d pfe_rls -t -A -c "select customer_seen_at is not null and last_customer_message_at is not null from public.console_support_tickets where id = '$SP_T1';")"
sp_has 'mark_seen by someone else changes nothing for the owner (still readable)' "$(sp "$SP_A" "select public.support_my_request('$SP_T1');")" 'Transfer not showing'
sp_has 'customers cannot read the tables directly' "$(sp "$SP_A" "select count(*) from public.support_in_app_messages;")" 'permission denied'
sp_has 'customers cannot read tickets directly' "$(sp "$SP_A" "select count(*) from public.console_support_tickets;")" 'permission denied'
sp_has 'customers cannot call staff functions' "$(sp "$SP_A" "select public.console_support_in_app_list();" aal2)" 'not_authorized'
sp_has 'customers cannot call internal helpers' "$(sp "$SP_A" "select public.support_in_app_guard('$SP_T1');")" 'permission denied'

# --- staff permission ---
sp_has 'support agent can list in-app requests' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_list();")" "$SP_T1"
sp_has 'platform owner can list in-app requests' "$(console_call "$CON_OWNER" aal2 "select public.console_support_in_app_list();")" "$SP_T1"
sp_has 'platform administrator cannot list in-app requests' "$(console_call "$CON_ADMIN" aal2 "select public.console_support_in_app_list();")" 'not_authorized'
sp_has 'read-only analyst cannot list in-app requests' "$(console_call "$SP_ANALYST" aal2 "select public.console_support_in_app_list();")" 'not_authorized'
sp_has 'staff need aal2' "$(console_call "$CON_SUPPORT" aal1 "select public.console_support_in_app_list();")" 'mfa_required'
sp_has 'platform administrator cannot read an in-app request' "$(console_call "$CON_ADMIN" aal2 "select public.console_support_in_app_get('$SP_T1');")" 'not_authorized'
sp_has "the older ticket reader refuses an administrator for an in-app request" "$(console_call "$CON_ADMIN" aal2 "select public.console_support_get('$SP_T1');")" 'not_authorized'
sp_has 'the older note writer refuses an administrator' "$(console_call "$CON_ADMIN" aal2 "select public.console_support_add_note('$SP_T1', 'sneaky');")" 'not_authorized'
sp_has 'the older status changer refuses an administrator' "$(console_call "$CON_ADMIN" aal2 "select public.console_support_set_status('$SP_T1', 'closed');")" 'not_authorized'
sp_has 'the older assigner refuses an administrator' "$(console_call "$CON_ADMIN" aal2 "select public.console_support_assign('$SP_T1', '$CON_SUPPORT');")" 'not_authorized'
sp_lacks 'the general queue does not list in-app requests' "$(console_call "$CON_ADMIN" aal2 "select public.console_support_list('active', 100);")" "$SP_T1"
sp_has 'an administrator can still use the general queue' "$(console_call "$CON_ADMIN" aal2 "select public.console_support_list('active', 5);")" '"rows"'
sp_has 'a non-staff customer cannot reply as staff' "$(console_call "$SP_A" aal2 "select public.console_support_in_app_reply('$SP_T1', gen_random_uuid(), 'I am support');")" 'not_authorized'

SP_GET="$(console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_get('$SP_T1');")"
sp_has 'staff see the thread' "$SP_GET" 'My transfer from last night'
sp_has 'staff see the context the customer chose to send' "$SP_GET" 'Wallets'
sp_has 'the account is masked' "$SP_GET" 's\*\*\*@example.com'
sp_lacks 'the full email is never shown' "$SP_GET" 'support-a@example.com'
sp_has 'the staff read is audited' "$(psql -d pfe_rls -t -A -c "select count(*) from public.console_audit_events where action = 'support.in_app_viewed';")" '^[1-9]'
sp_lacks 'the audit trail never holds message text' "$(psql -d pfe_rls -t -A -c "select string_agg(coalesce(metadata::text,''), ' ') from public.console_audit_events where action like 'support.%';")" 'My transfer'

# --- internal notes stay internal ---
sp_lacks 'staff can add an internal note' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_add_note('$SP_T1', 'zzINTERNALNOTEzz check the ledger');")" 'ERROR'
sp_has 'staff see the note' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_get('$SP_T1');")" 'zzINTERNALNOTEzz'

# --- staff reply, notification, status ---
SP_NOTIF_BEFORE="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where user_id = '$SP_A' and event_key = 'support.update';")"
SP_TOK2='33333333-3333-4333-8333-333333333333'
sp_has 'staff can reply and ask for more information' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_reply('$SP_T1', '$SP_TOK2', 'zzSECRETREPLYzz Please send the amount and date.', 'waiting');")" '"duplicate": false'
sp_has 'a double-sent reply is stored once' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_reply('$SP_T1', '$SP_TOK2', 'zzSECRETREPLYzz Please send the amount and date.', 'waiting');")" '"duplicate": true'
SP_MSGS="$(psql -d pfe_rls -t -A -c "select count(*) from public.support_in_app_messages where ticket_id = '$SP_T1' and author = 'staff';")"
if [ "$SP_MSGS" = 1 ]; then pass 'Support: one staff message is stored'; else fail "Support: $SP_MSGS staff messages"; fi
SP_VIEW="$(sp "$SP_A" "select public.support_my_request('$SP_T1');")"
sp_has 'the customer sees the staff reply' "$SP_VIEW" 'Please send the amount and date'
sp_has 'and the status is Waiting for you' "$SP_VIEW" '"status": "waiting_for_you"'
sp_lacks 'but never the internal note' "$SP_VIEW" 'zzINTERNALNOTEzz'
sp_lacks 'nor in the list' "$(sp "$SP_A" "select public.support_my_requests();")" 'zzINTERNALNOTEzz'
sp_lacks 'nor in the export' "$(sp "$SP_A" "select public.support_export_my_data();")" 'zzINTERNALNOTEzz'
sp_has 'the list flags an unread reply' "$(sp "$SP_A" "select public.support_my_requests();")" '"has_unread_reply": true'
sp_has 'the list shows the latest response preview' "$(sp "$SP_A" "select public.support_my_requests();")" '"preview": "zzSECRETREPLYzz'
sp "$SP_A" "select public.support_mark_seen('$SP_T1');" >/dev/null
sp_has 'viewing it clears the unread flag' "$(sp "$SP_A" "select public.support_my_requests();")" '"has_unread_reply": false'

if [ -n "$SP_WS_A" ]; then
  SP_NOTIF_AFTER="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where user_id = '$SP_A' and event_key = 'support.update';")"
  if [ "$SP_NOTIF_AFTER" -gt "$SP_NOTIF_BEFORE" ]; then pass 'Support: a reply notifies the customer'; else fail "Support: no notification ($SP_NOTIF_BEFORE -> $SP_NOTIF_AFTER)"; fi
  sp_has 'support copy is OneLedger-branded and generic' "$(psql -d pfe_rls -t -A -c "select title || ' | ' || body from public.notifications where user_id = '$SP_A' and event_key = 'support.update' limit 1;")" '^OneLedger Support | There is an update'
  sp_has 'phone push is withheld by default (marked sent, in-app unaffected)' "$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where user_id = '$SP_A' and event_key = 'support.update' and channel = 'in_app' and push_sent_at is null;")" '^0$'
  sp_has 'email is off by default' "$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where user_id = '$SP_A' and event_key = 'support.update' and channel = 'email';")" '^0$'
  sp_has 'the catalogue defaults are in-app on, email off' "$(psql -d pfe_rls -t -A -c "select default_in_app::text || default_email::text from public.notification_event_catalog() where event_key = 'support.update';")" '^truefalse$'
  sp_has 'an unrelated event keeps its email default' "$(psql -d pfe_rls -t -A -c "select public.notification_default_enabled('budget.exceeded', 'email');")" '^t$'
  sp_lacks 'the notification never carries the message or ticket text' "$(psql -d pfe_rls -t -A -c "select title || ' | ' || body || ' | ' || metadata::text from public.notifications where user_id = '$SP_A' and event_key = 'support.update';")" 'zzSECRETREPLYzz\|Transfer\|amount'
  psql -d pfe_rls -q -c "insert into public.space_member_notification_prefs (workspace_id, user_id, event_key, channel, enabled) values ('$SP_WS_A', '$SP_A', 'support.update', 'in_app', false) on conflict (workspace_id, user_id, event_key, channel) do update set enabled = false;" 2>/dev/null
  SP_BEFORE_OFF="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where user_id = '$SP_A' and event_key = 'support.update' and channel = 'in_app';")"
  console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_reply('$SP_T1', gen_random_uuid(), 'Another note while alerts are off.', 'in_progress');" >/dev/null
  SP_AFTER_OFF="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where user_id = '$SP_A' and event_key = 'support.update' and channel = 'in_app';")"
  if [ "$SP_BEFORE_OFF" = "$SP_AFTER_OFF" ]; then pass 'Support: a customer who turned alerts off gets no in-app notice'; else fail 'Support: notified despite preference'; fi
  sp_has 'and the reply is still recorded' "$(sp "$SP_A" "select public.support_my_request('$SP_T1');")" 'Another note while alerts are off'
fi

# --- customer reply and status rules ---
SP_TOK3='44444444-4444-4444-8444-444444444444'
sp_has 'the customer can reply' "$(sp "$SP_A" "select public.support_reply('$SP_T1', '$SP_TOK3', 'It was 5,000 RWF at 9pm.');")" '"duplicate": false'
sp_has 'a retried reply is stored once' "$(sp "$SP_A" "select public.support_reply('$SP_T1', '$SP_TOK3', 'It was 5,000 RWF at 9pm.');")" '"duplicate": true'
sp_has 'an empty reply is rejected' "$(sp "$SP_A" "select public.support_reply('$SP_T1', gen_random_uuid(), '  ');")" 'invalid_body'
sp_has 'the customer cannot reopen an open request' "$(sp "$SP_A" "select public.support_reopen('$SP_T1', gen_random_uuid(), 'Still broken');")" 'cannot_reopen'
sp_has 'staff cannot resolve through the plain status call' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_set_status('$SP_T1', 'resolved', 'done');")" 'use_resolve'
sp_has 'a resolution needs a real summary' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_resolve('$SP_T1', gen_random_uuid(), 'ok');")" 'invalid_summary'
SP_TOK4='55555555-5555-4555-8555-555555555555'
sp_has 'staff can resolve with a summary' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_resolve('$SP_T1', '$SP_TOK4', 'The transfer was delayed by the provider and now appears in your history.');")" '"duplicate": false'
sp_has 'a repeated resolve is idempotent' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_resolve('$SP_T1', '$SP_TOK4', 'The transfer was delayed by the provider and now appears in your history.');")" '"duplicate": true'
SP_VIEW2="$(sp "$SP_A" "select public.support_my_request('$SP_T1');")"
sp_has 'the customer reads the resolution summary' "$SP_VIEW2" '"resolution_summary": "The transfer was delayed'
sp_has 'the request is Resolved and can be reopened' "$SP_VIEW2" '"can_reopen": true'
sp_has 'a resolved request refuses a plain reply' "$(sp "$SP_A" "select public.support_reply('$SP_T1', gen_random_uuid(), 'One more thing');")" 'request_closed'
sp_has 'staff cannot reply to a resolved request' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_reply('$SP_T1', gen_random_uuid(), 'hello')")" 'ticket_closed'
SP_TOK5='66666666-6666-4666-8666-666666666666'
sp_has 'the customer can reopen it' "$(sp "$SP_A" "select public.support_reopen('$SP_T1', '$SP_TOK5', 'It is still not showing.');")" '"status": "open"'
sp_has 'a retried reopen is idempotent' "$(sp "$SP_A" "select public.support_reopen('$SP_T1', '$SP_TOK5', 'It is still not showing.');")" '"duplicate": true'
SP_RC="$(psql -d pfe_rls -t -A -c "select reopen_count from public.console_support_tickets where id = '$SP_T1';")"
if [ "$SP_RC" = 1 ]; then pass 'Support: the reopen is counted once'; else fail "Support: reopen_count=$SP_RC"; fi
# Reopen window: 14 days after resolution.
psql -d pfe_rls -q -c "update public.console_support_tickets set status = 'resolved', resolved_at = now() - interval '15 days' where id = '$SP_T1';"
sp_has 'a reopen after 14 days is refused' "$(sp "$SP_A" "select public.support_reopen('$SP_T1', gen_random_uuid(), 'Still broken');")" 'cannot_reopen'
psql -d pfe_rls -q -c "update public.console_support_tickets set status = 'closed' where id = '$SP_T1';"
sp_has 'a closed request cannot be reopened' "$(sp "$SP_A" "select public.support_reopen('$SP_T1', gen_random_uuid(), 'Still broken');")" 'cannot_reopen'
sp_has 'a closed request reads as Closed' "$(sp "$SP_A" "select public.support_my_request('$SP_T1');")" '"status": "closed"'

# --- limits ---
for i in 1 2 3 4; do
  sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'other', 'Rate test $i', 'Rate limit body number $i');" >/dev/null
done
sp_has 'a sixth request in a day is rate limited' "$(sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'other', 'Rate test 6', 'Rate limit body number six');")" 'rate_limited'
sp_has 'another customer is not affected' "$(sp "$SP_B" "select public.support_create_request(gen_random_uuid(), 'other', 'My own question', 'Different customer, different budget.');")" '"duplicate": false'
SP_T2="$(psql -d pfe_rls -t -A -c "select id from public.console_support_tickets where customer_id = '$SP_A' and subject = 'Rate test 1';")"
for i in 1 2 3 4 5 6 7; do
  sp "$SP_A" "select public.support_reply('$SP_T2', gen_random_uuid(), 'follow up $i');" >/dev/null || true
done
sp_has 'after eight messages in a row the next is held until support answers' "$(sp "$SP_A" "select public.support_reply('$SP_T2', gen_random_uuid(), 'follow up 8');")" 'rate_limited'

# --- grants ---
sp_has 'no table grant for authenticated on the thread table' "$(psql -d pfe_rls -t -A -c "select has_table_privilege('authenticated', 'public.support_in_app_messages', 'select') or has_table_privilege('anon', 'public.support_in_app_messages', 'select');")" '^f$'
sp_has 'the thread table is immutable (update)' "$(psql -d pfe_rls -t -A -c "update public.support_in_app_messages set body = 'x';" 2>&1)" 'immutable'
sp_has 'anon cannot run the staff reader' "$(psql -d pfe_rls -t -A -c "set role anon; select public.console_support_in_app_get('$SP_T1');" 2>&1)" 'permission denied'
sp_has 'the notification catalogue lists the support event' "$(psql -d pfe_rls -t -A -c "select count(*) from public.notification_event_catalog() where event_key = 'support.update';")" '^1$'

# --- export, then erasure ---
SP_EXP="$(sp "$SP_A" "select public.support_export_my_data();")"
sp_has 'the export holds the customer requests' "$SP_EXP" 'Transfer not showing'
sp_has 'the export holds both sides of the thread' "$SP_EXP" 'It was 5,000 RWF at 9pm'
sp_lacks "the export never holds another customer's request" "$SP_EXP" 'My own question'

SP_TB="$(psql -d pfe_rls -t -A -c "select id from public.console_support_tickets where customer_id = '$SP_B' and source = 'in_app';" | head -1)"
console_call "$CON_SUPPORT" aal2 "select public.console_support_add_note('$SP_TB', 'note that must go with the account');" >/dev/null
if psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "set role service_role; select public.execute_account_deletion('$SP_B');" >$ARTIFACT_DIR/pfe_sp_erase.log 2>&1; then
  pass 'Support: account erasure completes with support history present'
else
  fail 'Support: account erasure failed'; sed 's/^/  SP| /' $ARTIFACT_DIR/pfe_sp_erase.log >&2
fi
SP_LEFT="$(psql -d pfe_rls -t -A -c "select (select count(*) from public.console_support_tickets where id = '$SP_TB') + (select count(*) from public.support_in_app_messages where ticket_id = '$SP_TB') + (select count(*) from public.console_support_ticket_events where ticket_id = '$SP_TB');")"
if [ "$SP_LEFT" = 0 ]; then pass 'Support: erasure removed the requests, messages and internal notes'; else fail "Support: $SP_LEFT support rows survived erasure"; fi
SP_OTHER_LEFT="$(psql -d pfe_rls -t -A -c "select count(*) from public.console_support_tickets where customer_id = '$SP_A' and source = 'in_app';")"
if [ "$SP_OTHER_LEFT" -ge 1 ]; then pass "Support: erasing one account leaves another customer's requests alone"; else fail 'Support: erasure removed someone else'; fi
sp_has 'events stay append-only outside erasure' "$(psql -d pfe_rls -t -A -c "delete from public.console_support_ticket_events;" 2>&1)" 'append-only'
rm -f $ARTIFACT_DIR/pfe_sp_erase.log

# --- explicit email opt-in and push switch (default-off channels honour choices) ---
if [ -n "$SP_WS_A" ]; then
  psql -d pfe_rls -q -c "insert into public.space_member_notification_prefs (workspace_id, user_id, event_key, channel, enabled) values ('$SP_WS_A', '$SP_A', 'support.update', 'in_app', true), ('$SP_WS_A', '$SP_A', 'support.update', 'email', true) on conflict (workspace_id, user_id, event_key, channel) do update set enabled = excluded.enabled;"
fi
SP_TP="$(psql -d pfe_rls -t -A -c "select id from public.console_support_tickets where customer_id = '$SP_A' and subject = 'Rate test 2';")"
console_call "$CON_OWNER" aal2 "select public.console_support_channel_set('support_push', true);" >/dev/null
console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_reply('$SP_TP', gen_random_uuid(), 'Opt-in channel check.', 'waiting');" >/dev/null
if [ -n "$SP_WS_A" ]; then
  sp_has 'an explicit email opt-in is honoured' "$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where resource_id = '$SP_TP' and channel = 'email';")" '^1$'
  sp_has 'with the push switch on, push is left claimable' "$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where resource_id = '$SP_TP' and channel = 'in_app' and push_sent_at is null;")" '^1$'
fi
console_call "$CON_OWNER" aal2 "select public.console_support_channel_set('support_push', false);" >/dev/null

# --- retention: 90 days after the latest Resolved/Closed ---
SP_D="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('support-d@example.com') returning id;" | head -1)"
SP_F="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('support-f@example.com') returning id;" | head -1)"
SP_MK() { sp "${2:-$SP_D}" "select public.support_create_request(gen_random_uuid(), 'other', 'Retention $1', 'Retention body $1 zzRETAINzz');" | sp_id; }
SP_TICK() { psql -d pfe_rls -t -A -c "select id from public.console_support_tickets where subject = 'Retention $1';" | head -1; }
for n in old closedlate held reopened edge91; do SP_MK $n >/dev/null; done
SP_MK edge89 "$SP_F" >/dev/null
R_OLD="$(SP_TICK old)"; R_CL="$(SP_TICK closedlate)"; R_HELD="$(SP_TICK held)"; R_RE="$(SP_TICK reopened)"; R_E91="$(SP_TICK edge91)"; R_E89="$(SP_TICK edge89)"
console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_reply('$R_OLD', gen_random_uuid(), 'zzSTAFFTEXTzz hello', 'waiting');" >/dev/null
console_call "$CON_SUPPORT" aal2 "select public.console_support_add_note('$R_OLD', 'zzINTERNALRETAINzz');" >/dev/null
psql -d pfe_rls -q -c "update public.console_support_tickets set status = 'resolved' where id in ('$R_OLD', '$R_CL', '$R_HELD', '$R_RE', '$R_E91', '$R_E89');"
sp_has 'resolving starts the clock (final_at is set)' "$(psql -d pfe_rls -t -A -c "select count(*) from public.console_support_tickets where id = '$R_OLD' and final_at is not null;")" '^1$'
# Age them (final_at only: this does not fire the status trigger).
psql -d pfe_rls -q -c "update public.console_support_tickets set final_at = now() - interval '91 days' where id in ('$R_OLD', '$R_CL', '$R_HELD', '$R_RE');
  update public.console_support_tickets set final_at = now() - interval '90 days' - interval '1 minute' where id = '$R_E91';
  update public.console_support_tickets set final_at = now() - interval '89 days 23 hours' where id = '$R_E89';"
psql -d pfe_rls -q -c "update public.console_support_tickets set status = 'closed' where id = '$R_CL';"
sp_has 'resolved then closed restarts the clock (the later event wins)' "$(psql -d pfe_rls -t -A -c "select final_at > now() - interval '1 minute' from public.console_support_tickets where id = '$R_CL';")" '^t$'
psql -d pfe_rls -q -c "update public.console_support_tickets set status = 'open' where id = '$R_RE';"
sp_has 'a reopened request has no clock' "$(psql -d pfe_rls -t -A -c "select final_at is null from public.console_support_tickets where id = '$R_RE';")" '^t$'
sp_has 'only the owner can place a hold' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_hold_set('$R_HELD', true, 'legal_hold');")" 'not_authorized'
sp_has 'a hold needs a recognised reason' "$(console_call "$CON_OWNER" aal2 "select public.console_support_hold_set('$R_HELD', true, 'because');")" 'invalid_reason'
console_call "$CON_OWNER" aal2 "select public.console_support_hold_set('$R_HELD', true, 'legal_hold');" >/dev/null
sp_has 'a hold is audited' "$(psql -d pfe_rls -t -A -c "select count(*) from public.console_audit_events where action = 'support.hold_placed';")" '^1$'
sp_has 'no one but the service role can run retention' "$(sp "$SP_D" "select public.support_retention_run(true);" aal2)" 'permission denied'
SP_DRY="$(psql -d pfe_rls -t -A -c "set role service_role; select public.support_retention_run(true);" | tail -1)"
sp_has 'the dry run counts the 91-day and 90-day-plus-a-minute tickets' "$SP_DRY" '"eligible_tickets": 2'
sp_has 'the dry run counts the held one separately' "$SP_DRY" '"held_past_cutoff": 1'
sp_lacks 'the dry run carries no ticket content' "$SP_DRY" 'zzRETAINzz\|Retention\|zzSTAFFTEXTzz'
sp_has 'a real run is refused while the purge switch is off' "$(psql -d pfe_rls -t -A -c "set role service_role; select public.support_retention_run(false);" 2>&1)" 'purge_disabled'
sp_has 'nothing was deleted by the refused run' "$(psql -d pfe_rls -t -A -c "select count(*) from public.console_support_tickets where id = '$R_OLD';")" '^1$'
SP_NOTICES_BEFORE="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where resource_id = '$R_OLD';")"
console_call "$CON_OWNER" aal2 "select public.console_support_channel_set('retention_purge', true);" >/dev/null
SP_RUN="$(psql -d pfe_rls -t -A -c "set role service_role; select public.support_retention_run(false);" | tail -1)"
sp_has 'the real run deletes exactly the two eligible tickets' "$SP_RUN" '"deleted_tickets": 2'
SP_GONE="$(psql -d pfe_rls -t -A -c "select (select count(*) from public.console_support_tickets where id in ('$R_OLD', '$R_E91')) + (select count(*) from public.support_in_app_messages where ticket_id in ('$R_OLD', '$R_E91')) + (select count(*) from public.console_support_ticket_events where ticket_id in ('$R_OLD', '$R_E91')) + (select count(*) from public.notifications where resource_id in ('$R_OLD', '$R_E91'));")"
if [ "$SP_GONE" = 0 ]; then pass 'Support: purge removed tickets, messages, internal notes and notification records'; else fail "Support: $SP_GONE rows survived the purge"; fi
SP_KEPT="$(psql -d pfe_rls -t -A -c "select count(*) from public.console_support_tickets where id in ('$R_CL', '$R_HELD', '$R_RE', '$R_E89');")"
if [ "$SP_KEPT" = 4 ]; then pass 'Support: restarted, held, reopened and inside-the-boundary tickets survived'; else fail "Support: $SP_KEPT of 4 protected tickets survived"; fi
sp_has 'the thread of a held ticket is intact' "$(psql -d pfe_rls -t -A -c "select count(*) from public.support_in_app_messages where ticket_id = '$R_HELD';")" '^1$'
sp_has 'a repeat run deletes nothing (idempotent)' "$(psql -d pfe_rls -t -A -c "set role service_role; select public.support_retention_run(false);" | tail -1)" '"deleted_tickets": 0'
sp_has 'the run is audited with counts only' "$(psql -d pfe_rls -t -A -c "select metadata::text from public.console_audit_events where action = 'support.retention_purge' order by created_at limit 1;")" '"tickets": 2'
sp_lacks 'the audit trail holds no customer or content' "$(psql -d pfe_rls -t -A -c "select string_agg(coalesce(target_id,'') || coalesce(metadata::text,'') || coalesce(actor_user_id::text,''), ' ') from public.console_audit_events where action = 'support.retention_purge';")" "$SP_D\|zzRETAINzz"
# A request that is reopened and resolved again starts a NEW clock.
psql -d pfe_rls -q -c "update public.console_support_tickets set status = 'resolved' where id = '$R_RE';"
sp_has 'resolving again starts a new clock' "$(psql -d pfe_rls -t -A -c "select final_at > now() - interval '1 minute' from public.console_support_tickets where id = '$R_RE';")" '^t$'
console_call "$CON_OWNER" aal2 "select public.console_support_hold_set('$R_HELD', false);" >/dev/null
sp_has 'a released hold is eligible again on the dry run' "$(psql -d pfe_rls -t -A -c "set role service_role; select public.support_retention_run(true);" | tail -1)" '"eligible_tickets": 1'
console_call "$CON_OWNER" aal2 "select public.console_support_channel_set('retention_purge', false);" >/dev/null

# --- scheduled account erasure, end to end ---
SP_E="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('support-e@example.com') returning id;" | head -1)"
sp "$SP_E" "select public.support_create_request(gen_random_uuid(), 'privacy_data', 'Erase me later', 'Body zzERASEzz');" >/dev/null
SP_TE="$(psql -d pfe_rls -t -A -c "select id from public.console_support_tickets where customer_id = '$SP_E';" | head -1)"
console_call "$CON_SUPPORT" aal2 "select public.console_support_add_note('$SP_TE', 'internal about E');" >/dev/null
sp_has 'a customer can schedule their own account deletion' "$(as_user_aal "$SP_E" aal2 "select status from public.request_account_deletion('testing');")" 'scheduled'
sp_lacks 'before the grace window closes the account is not due' "$(psql -d pfe_rls -t -A -c "set role service_role; select * from public.pending_account_deletions(50);")" "$SP_E"
psql -d pfe_rls -q -c "update public.account_deletion_requests set scheduled_for = now() - interval '1 minute' where user_id = '$SP_E';"
sp_has 'after the grace window the cron queue returns the account' "$(psql -d pfe_rls -t -A -c "set role service_role; select * from public.pending_account_deletions(50);")" "$SP_E"
SP_OTHER_BEFORE="$(psql -d pfe_rls -t -A -c "select count(*) from public.console_support_tickets where customer_id = '$SP_A';")"
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "set role service_role; select public.execute_account_deletion('$SP_E');" >/dev/null 2>&1 && pass 'Support: the scheduled erasure completes' || fail 'Support: scheduled erasure failed'
sp_has 'erasure removed the ticket, thread and internal notes' "$(psql -d pfe_rls -t -A -c "select (select count(*) from public.console_support_tickets where id = '$SP_TE') + (select count(*) from public.support_in_app_messages where ticket_id = '$SP_TE') + (select count(*) from public.console_support_ticket_events where ticket_id = '$SP_TE');")" '^0$'
sp_has "erasure left another customer's requests alone" "$(psql -d pfe_rls -t -A -c "select count(*) from public.console_support_tickets where customer_id = '$SP_A';")" "^$SP_OTHER_BEFORE\$"
sp_has 'the erasure was logged without content' "$(psql -d pfe_rls -t -A -c "select count(*) from public.account_deletion_log where deleted_user_id = '$SP_E';")" '^1$'
sp_lacks 'the staff audit trail kept no customer id or text after erasure' "$(psql -d pfe_rls -t -A -c "select string_agg(coalesce(metadata::text,'') || coalesce(target_id,''), ' ') from public.console_audit_events where action like 'support.%';")" "$SP_E\|zzERASEzz\|internal about E"

# --- rollback: switch off again with live tickets ---
SP_LIVE="$(psql -d pfe_rls -t -A -c "select id from public.console_support_tickets where customer_id = '$SP_A' and subject = 'Rate test 3';")"
console_call "$CON_OWNER" aal2 "select public.console_support_channel_set('in_app_support', false);" >/dev/null
sp_has 'rolled back: the customer cannot read their request' "$(sp "$SP_A" "select public.support_my_request('$SP_LIVE');")" 'support_disabled'
sp_has 'rolled back: the customer cannot reply' "$(sp "$SP_A" "select public.support_reply('$SP_LIVE', gen_random_uuid(), 'still there?');")" 'support_disabled'
sp_has 'rolled back: the customer cannot open a new request' "$(sp "$SP_A" "select public.support_create_request(gen_random_uuid(), 'other', 'Hello again', 'Another message');")" 'support_disabled'
sp_has 'rolled back: export still returns the history' "$(sp "$SP_A" "select public.support_export_my_data();")" 'Rate test 3'
sp_has 'rolled back: staff can still read the thread (audited)' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_get('$SP_LIVE');")" 'Rate test 3'
sp_has 'rolled back: staff cannot send a reply nobody could read' "$(console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_reply('$SP_LIVE', gen_random_uuid(), 'hello', 'waiting');")" 'support_disabled'
SP_N_BEFORE="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where resource_id = '$SP_LIVE';")"
console_call "$CON_SUPPORT" aal2 "select public.console_support_in_app_resolve('$SP_LIVE', gen_random_uuid(), 'Closing this out during the rollback.');" >/dev/null
sp_has 'rolled back: staff can still close out a case' "$(psql -d pfe_rls -t -A -c "select status from public.console_support_tickets where id = '$SP_LIVE';")" '^resolved$'
sp_has 'rolled back: closing a case sends no notification' "$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where resource_id = '$SP_LIVE';")" "^$SP_N_BEFORE\$"
sp_has 'rolled back: erasure of an account is unaffected by the switch' "$(psql -d pfe_rls -t -A -c "select has_function_privilege('service_role', 'public.execute_account_deletion(uuid)', 'execute');")" '^t$'
console_call "$CON_OWNER" aal2 "select public.console_support_channel_set('in_app_support', true);" >/dev/null
sp_has 'switching back on restores access to the same request' "$(sp "$SP_A" "select public.support_my_request('$SP_LIVE');")" 'Rate test 3'

set -e

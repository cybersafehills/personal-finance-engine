# Sourced by run_migration_tests.sh. "Check this": a message that could not be
# read with certainty is a question for its owner, never a transaction
# (20270418000000).
echo "=== Message checks: asked once, seen only by the owner, recorded only on their answer ==="

mc_check() {
  if [ "$2" = "$3" ]; then pass "Message checks: $1"; else fail "Message checks: $1 (got '$2', want '$3')"; fi
}
mc_sql() { psql -d pfe_rls -v ON_ERROR_STOP=1 -t -A -c "$1" 2>&1 | grep -Ev '^(SET|INSERT|UPDATE|DELETE)' | head -1; }
mc_as() { as_user "$1" "$2" 2>&1; }

MC_U="$(mc_sql "insert into auth.users (email) values ('mc-owner@example.com') returning id;")"
MC_V="$(mc_sql "insert into auth.users (email) values ('mc-member@example.com') returning id;")"
mc_space() {
  MC_WS="$(mc_sql "insert into public.workspaces (name, kind) values ('MC', 'household') returning id;")"
  mc_sql "insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$MC_WS', '$MC_U', 'owner', 'active', now()), ('$MC_WS', '$MC_V', 'owner', 'active', now());" >/dev/null
  MC_SRC="$(mc_sql "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, created_by) values ('$MC_U', 'mtn_momo', 'mobile_money', 'MC', 'RWF', '$MC_U') returning id;")"
  MC_ACC="$(mc_sql "insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$MC_WS', 'MC', 'mtn_momo', 'RWF', '$MC_SRC') returning id;")"
  MC_CONN="$(mc_sql "insert into public.ingestion_connections (workspace_id, account_id, label, credential_hash, credential_prefix, created_by) values ('$MC_WS', '$MC_ACC', 'MC', gen_random_uuid()::text, 'pfe_mcmc', '$MC_U') returning id;")"
}
# mc_message [text]: a stored message nobody could read
mc_message() { mc_sql "insert into public.momo_messages (raw_message, ingestion_connection_id, processing_status, message_fingerprint, device_received_at) values ('${1:-unclear message}', '$MC_CONN', 'needs_review', gen_random_uuid()::text, now()) returning id;"; }
# mc_open message amount [direction] [reason] [time]
mc_open() { mc_sql "set role service_role; select coalesce(public.open_message_check('$1', '${4:-unclear_details}', $2, '${3:-out}', 'Jane', ${5:-now()})::text, 'silent');"; }
mc_count() { mc_as "$1" "select count(*) from public.list_message_checks('$MC_WS');"; }
mc_txns() { mc_sql "select count(*) || ',' || coalesce(sum(net_effect_rwf), 0) from public.transactions where workspace_id = '$MC_WS';"; }
mc_state() { mc_sql "select k.status || ',' || m.processing_status || ',' || (k.transaction_id is not null) from public.message_checks k join public.momo_messages m on m.id = k.momo_message_id where k.id = '$1';"; }
mc_record() { mc_as "$1" "select public.record_message_check('$2', '$3', '$4', '$MC_ACC', 'other', 'out', 5000, 100, 'Jane');"; }

mc_space
MC_M="$(mc_message 'Token 1234-5678-9012-3456-7890 for 5,000 RWF')"
MC_K="$(mc_open "$MC_M" 5000)"
mc_check "the owner is asked" "$(mc_count "$MC_U")" "1"
mc_check "another owner of the same Space is not shown the message" "$(mc_count "$MC_V")" "0"
mc_check "nothing is recorded before the answer" "$(mc_txns)" "0,0"
mc_check "a prepaid token is not shown" "$(mc_as "$MC_U" "select message from public.list_message_checks('$MC_WS');")" "Token •••• for 5,000 RWF"
mc_check "the same message is asked about once" "$(mc_open "$MC_M" 7000)" "silent"
mc_check "the same payment reported twice is asked about once" "$(mc_open "$(mc_message)" 5000)" "silent"
case "$(mc_as "$MC_U" "select count(*) from public.message_checks;")" in
  *"permission denied"*) pass "Message checks: the app cannot read the table itself" ;;
  *) fail "Message checks: the app can read the table itself" ;;
esac
case "$(mc_as "$MC_U" "select public.open_message_check('$MC_M', 'loan');")" in
  *"permission denied"*) pass "Message checks: the app cannot raise a question" ;;
  *) fail "Message checks: the app can raise a question" ;;
esac
MC_OP="$(mc_sql "select gen_random_uuid();")"; MC_T="$(mc_sql "select gen_random_uuid();")"
case "$(mc_record "$MC_V" "$MC_K" "$MC_OP" "$MC_T")" in
  *not_found_or_forbidden*) pass "Message checks: another member cannot answer" ;;
  *) fail "Message checks: another member could answer" ;;
esac
mc_check "a yes records the payment" "$(mc_record "$MC_U" "$MC_K" "$MC_OP" "$MC_T")" "$MC_T"
mc_check "with its amount and fee" "$(mc_txns)" "1,-5100"
mc_check "and closes the message for good" "$(mc_state "$MC_K")" "recorded,processed,true"
mc_check "a repeated yes is the same answer" "$(mc_record "$MC_U" "$MC_K" "$MC_OP" "$MC_T")" "$MC_T"
mc_check "and records nothing more" "$(mc_txns)" "1,-5100"
case "$(mc_record "$MC_U" "$MC_K" "$(mc_sql "select gen_random_uuid();")" "$(mc_sql "select gen_random_uuid();")")" in
  *already_answered*) pass "Message checks: an answered question cannot be recorded again" ;;
  *) fail "Message checks: an answered question was recorded again" ;;
esac

mc_space
MC_K="$(mc_open "$(mc_message)" 5000)"
mc_as "$MC_U" "select public.dismiss_message_check('$MC_K', 'not_completed');" >/dev/null
mc_check "'it did not go through' records nothing" "$(mc_txns)" "0,0"
mc_check "and closes the message for good" "$(mc_state "$MC_K")" "not_completed,rejected,false"
mc_check "and it is no longer shown" "$(mc_count "$MC_U")" "0"

# The message is read after all, by a later rule: the question must not add it twice.
mc_space
MC_M="$(mc_message)"; MC_K="$(mc_open "$MC_M" null)"
mc_check "a question without an amount is shown" "$(mc_count "$MC_U")" "1"
mc_sql "update public.momo_messages set processing_status = 'processed' where id = '$MC_M';" >/dev/null
mc_check "a message read later is no longer asked about" "$(mc_count "$MC_U")" "0"
case "$(mc_record "$MC_U" "$MC_K" "$(mc_sql "select gen_random_uuid();")" "$(mc_sql "select gen_random_uuid();")")" in
  *already_answered*) pass "Message checks: a message read later cannot be recorded again" ;;
  *) fail "Message checks: a message read later was recorded again" ;;
esac
case "$(mc_as "$MC_U" "select public.dismiss_message_check('$MC_K', 'not_transaction');")" in
  *already_answered*) pass "Message checks: a message read later cannot be dismissed" ;;
  *) fail "Message checks: a message read later was dismissed" ;;
esac
mc_check "and nothing was added" "$(mc_txns)" "0,0"

# False alarms.
mc_space
mc_as "$MC_U" "select public.create_manual_transaction('$MC_ACC', 'other', 'out', 5000, 100, now(), 'Jane', null);" >/dev/null
mc_check "a payment already recorded is not asked about" "$(mc_open "$(mc_message)" 5000)" "silent"
mc_check "nor when the message gives the total with the fee" "$(mc_open "$(mc_message)" 5100)" "silent"
mc_check "money returned is asked about although the payment is recorded" "$([ "$(mc_open "$(mc_message)" 5000 in money_returned)" != "silent" ] && echo asked)" "asked"
mc_check "an old message is not asked about" "$(mc_open "$(mc_message)" 9000 out unclear_details "now() - interval '4 days'")" "silent"
MC_M="$(mc_message)"; mc_sql "update public.momo_messages set processing_status = 'processed' where id = '$MC_M';" >/dev/null
mc_check "a message that was read is not asked about" "$(mc_open "$MC_M" 9100)" "silent"
mc_space
mc_open "$(mc_message)" 5000 >/dev/null
mc_as "$MC_U" "select public.create_manual_transaction('$MC_ACC', 'other', 'out', 5000, 0, now(), 'Jane', null);" >/dev/null
mc_check "a question disappears when the payment is recorded another way" "$(mc_count "$MC_U")" "0"
mc_space
mc_sql "update public.message_checks set status = 'not_transaction', answered_at = now() where status = 'open';" >/dev/null
for MC_A in 1001 1002 1003 1004 1005 1006; do MC_LAST="$(mc_open "$(mc_message)" "$MC_A")"; done
mc_check "never more than five open questions" "$MC_LAST,$(mc_count "$MC_U")" "silent,5"
mc_sql "update public.message_checks set created_at = now() - interval '15 days' where workspace_id = '$MC_WS';" >/dev/null
mc_check "an unanswered question expires after 14 days" "$(mc_count "$MC_U")" "0"

# Deleting the account removes the questions with the messages.
mc_sql "delete from public.workspace_memberships where user_id = '$MC_V';" >/dev/null
mc_sql "set role service_role; select public.erase_account('$MC_U');" >/dev/null
mc_check "erasing the account removes them" "$(mc_sql "select count(*) from public.message_checks where owner_user_id = '$MC_U';")" "0"

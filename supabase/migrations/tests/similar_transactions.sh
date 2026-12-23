# Sourced by run_migration_tests.sh. The same payment recorded from two places
# is offered for review, never merged or dropped (20270410000000).
echo "=== Similar transactions: typed, captured and imported copies of one payment ==="

ST_U="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('st-owner@example.com') returning id;" | head -1)"
st_check() {
  if [ "$2" = "$3" ]; then pass "Similar transactions: $1"; else fail "Similar transactions: $1 (got '$2', want '$3')"; fi
}
# A fresh Space for each case, so cases cannot match each other's rows.
st_space() {
  ST_WS="$(psql -d pfe_rls -t -A -c "insert into public.workspaces (name, kind) values ('ST', 'personal') returning id;" | head -1)"
  psql -d pfe_rls -q -c "insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$ST_WS', '$ST_U', 'owner', 'active', now());" >/dev/null
  ST_SRC="$(psql -d pfe_rls -t -A -c "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, created_by) values ('$ST_U', 'mtn_momo', 'mobile_money', 'ST', 'RWF', '$ST_U') returning id;" | head -1)"
  ST_ACC="$(psql -d pfe_rls -t -A -c "insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$ST_WS', 'ST', 'mtn_momo', 'RWF', '$ST_SRC') returning id;" | head -1)"
}
# st_typed amount time [direction] [account]
st_typed() { as_user "$ST_U" "select public.create_manual_transaction('${4:-$ST_ACC}', 'other', '${3:-out}', $1, 0, '$2', 'Typed name', null);"; }
# st_capture_sql amount time ref [fee]: the row ingest-momo writes
st_capture_sql() {
  echo "with m as (insert into public.momo_messages (raw_message) values ('st ' || gen_random_uuid()) returning id) insert into public.transactions (momo_message_id, account_id, workspace_id, financial_source_id, source, transaction_type, direction, status, currency, amount_rwf, fee_rwf, principal_effect_rwf, fee_effect_rwf, settlement_state, affects_balance, effect_reason, counterparty_name, occurred_at, parser_version, external_transaction_id, dedupe_fingerprint) select m.id, '$ST_ACC', '$ST_WS', '$ST_SRC', 'mtn_momo', 'send_money', 'out', 'success', 'RWF', $1, ${4:-0}, -$1, -${4:-0}, 'settled', true, 'test', 'SMS NAME', '$2', 'test', '$3', gen_random_uuid()::text from m returning id;"
}
st_capture() { psql -d pfe_rls -v ON_ERROR_STOP=1 -t -A -c "$(st_capture_sql "$@")" | head -1; }
st_import() { as_user "$ST_U" "select (r->>'created') || ',' || (r->>'flagged_possible_duplicate') || ',' || (r->>'skipped') from public.import_statement_transactions('$ST_SRC', '$1'::jsonb) r;"; }
# Every review card as "sources:states", oldest key first.
st_cards() { as_user "$ST_U" "select coalesce(string_agg(card, ' ' order by card collate \"C\"), 'none') from (select string_agg(source || ':' || dedupe_state, '+' order by source collate \"C\") as card from public.space_duplicate_review('$ST_WS') group by fingerprint) c;"; }
st_total() { psql -d pfe_rls -t -A -c "select count(*) || ',' || coalesce(sum(net_effect_rwf), 0) from public.transactions where workspace_id = '$ST_WS' and dedupe_state <> 'merged';"; }
ST_PAIR='manual:possible_duplicate+mtn_momo:unique'

st_space
ST_M="$(st_typed 5000 '2026-08-10T10:00:00Z')"
ST_C="$(st_capture 5000 '2026-08-10T09:57:00Z' 11000000001 100)"
st_check "typed then captured is one card, with the typed row flagged" "$(st_cards)" "$ST_PAIR"
st_check "and nothing is merged or dropped before the person answers" "$(st_total)" "2,-10100"
as_user "$ST_U" "select public.merge_duplicate_transaction('$ST_M', '$ST_C');" >/dev/null
st_check "merging leaves one payment, with the provider's fee" "$(st_total) $(st_cards)" "1,-5100 none"

st_space
st_capture 5000 '2026-08-10T09:57:00Z' 11000000002 >/dev/null
ST_M="$(st_typed 5000 '2026-08-10T10:00:00Z')"
st_check "captured then typed is one card, with the typed row flagged" "$(st_cards)" "$ST_PAIR"
as_user "$ST_U" "select public.dismiss_possible_duplicate('$ST_M');" >/dev/null
st_check "two real equal payments are both kept after 'not a duplicate'" "$(st_total) $(st_cards)" "2,-10000 none"

# The phone's own save path.
st_space
st_capture 5000 '2026-08-10T09:57:00Z' 11000000003 >/dev/null
as_user "$ST_U" "select public.sync_create_manual_transaction(gen_random_uuid(), gen_random_uuid(), '$ST_ACC', 'other', 'out', 5000, 0, '2026-08-10T10:00:00Z', null, null);" >/dev/null
st_check "an entry sent by the offline queue is flagged too" "$(st_cards)" "$ST_PAIR"

st_space
st_capture 5000 '2026-08-10T09:00:00Z' 11000000004 >/dev/null
st_capture 5000 '2026-08-10T09:30:00Z' 11000000005 >/dev/null
st_check "two equal captured payments are never questioned" "$(st_cards) $(st_total)" "none 2,-10000"
st_typed 5000 '2026-08-10T10:00:00Z' >/dev/null
st_check "one typed entry is matched to one of them only" "$(st_cards)" "$ST_PAIR"

st_space
st_typed 5000 '2026-08-10T10:00:00Z' >/dev/null
st_typed 5000 '2026-08-10T10:05:00Z' >/dev/null
st_check "two equal typed entries are never questioned" "$(st_cards)" "none"
st_capture 5000 '2026-08-10T09:57:00Z' 11000000006 >/dev/null
st_capture 5000 '2026-08-10T10:04:00Z' 11000000007 >/dev/null
st_check "and each is then matched to its own message" "$(st_cards)" "$ST_PAIR $ST_PAIR"

# "Yesterday" saves now minus 24 hours, and a day without a time saves noon.
st_space
st_capture 5000 '2026-08-10T18:30:00Z' 11000000008 >/dev/null
st_typed 5000 '2026-08-10T10:00:00Z' >/dev/null
st_check "a rough time on the same day still matches" "$(st_cards)" "$ST_PAIR"

st_space
ST_ACC2="$(psql -d pfe_rls -t -A -c "insert into public.accounts (workspace_id, name, provider, currency) values ('$ST_WS', 'ST Cash', 'bank', 'RWF') returning id;" | head -1)"
st_capture 5000 '2026-08-10T10:00:00Z' 11000000009 >/dev/null
st_typed 5000 '2026-08-12T10:00:00Z' >/dev/null
st_typed 5001 '2026-08-10T10:00:00Z' >/dev/null
st_typed 5000 '2026-08-10T10:00:00Z' in >/dev/null
st_typed 5000 '2026-08-10T10:00:00Z' out "$ST_ACC2" >/dev/null
st_check "another day, amount, direction or account does not match" "$(st_cards)" "none"

st_space
# This Space's own wallet has no source, so only the Space keeps them apart.
psql -d pfe_rls -q -c "update public.accounts set financial_source_id = null where id = '$ST_ACC';"
st_typed 5000 '2026-08-10T10:00:00Z' >/dev/null
st_check "another Space's payment does not match" "$(st_cards)" "none"
ST_ACC2="$(psql -d pfe_rls -t -A -c "insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$ST_WS', 'ST Linked', 'mtn_momo', 'RWF', '$ST_SRC') returning id;" | head -1)"
ST_ACC="$ST_ACC2" st_capture 5000 '2026-08-10T10:00:00Z' 11000000012 >/dev/null
st_check "an entry typed against a wallet with no source matches the linked wallet" "$(st_cards)" "$ST_PAIR"
ST_OTHER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('st-other@example.com') returning id;" | head -1)"
st_check "and someone outside the Space sees no card" "$(as_user "$ST_OTHER" "select count(*) from public.space_duplicate_review('$ST_WS');")" "0"

# The person removes a typed entry (void: reversed, and out of every total) and
# types it again: the removed one is never matched, the new one is.
st_space
ST_M="$(st_typed 5000 '2026-08-10T10:00:00Z')"
if [ "$(psql -d pfe_rls -t -A -c "select count(*) from pg_proc where proname = 'void_transaction';")" = "1" ]; then
  as_user "$ST_U" "select public.void_transaction('$ST_M', 'wrong_details');" >/dev/null
else
  psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "update public.transactions set status = 'reversed', settlement_state = 'reversed', principal_effect_rwf = 0, fee_effect_rwf = 0, affects_balance = false, effect_reason = 'voided' where id = '$ST_M';" >/dev/null
fi
st_capture 5000 '2026-08-10T09:57:00Z' 11000000013 >/dev/null
st_check "a removed entry is not matched" "$(st_cards)" "none"
st_typed 5000 '2026-08-10T10:00:00Z' >/dev/null
st_check "and typing it again is" "$(st_cards)" "$ST_PAIR"

# The kept half of a flagged pair is removed instead of merged: the typed entry
# is the only record left and must not stay waiting on a card nobody can see.
st_space
ST_M2="$(st_typed 5000 '2026-08-10T10:00:00Z')"
ST_K2="$(st_capture 5000 '2026-08-10T09:57:00Z' 11000000014)"
st_check "a typed entry and its message make a pair" "$(st_cards)" "$ST_PAIR"
as_user "$ST_U" "select public.void_transaction('$ST_K2', 'entered_twice');" >/dev/null
st_check "removing the kept half frees the flagged one" "$(psql -d pfe_rls -t -A -c "select dedupe_state from public.transactions where id = '$ST_M2';") $(st_cards) $(st_total)" "unique none 1,-5000"

# A typed entry is removed, its message arrives, then the entry is put back:
# the two are the same payment and must be offered, not both counted quietly.
st_space
ST_M4="$(st_typed 5000 '2026-08-10T10:00:00Z')"
as_user "$ST_U" "select public.void_transaction('$ST_M4', 'wrong_details');" >/dev/null
st_capture 5000 '2026-08-10T09:57:00Z' 11000000015 >/dev/null
st_check "nothing to ask while the typed entry is removed" "$(st_cards)" "none"
as_user "$ST_U" "select public.restore_transaction('$ST_M4');" >/dev/null
st_check "putting it back asks about the message that came meanwhile" "$(st_cards)" "$ST_PAIR"

# Both saved at the same moment: the message's transaction is still open when
# the typed entry arrives, so neither can see the other without the lock.
st_space
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "begin; $(st_capture_sql 5000 '2026-08-10T09:57:00Z' 11000000011) select pg_sleep(3); commit;" >/dev/null &
ST_BG=$!
for _ in $(seq 1 50); do
  [ "$(psql -d pfe_rls -t -A -c "select count(*) from pg_stat_activity where datname = 'pfe_rls' and query like '%pg_sleep(3)%' and wait_event = 'PgSleep';")" -ge 1 ] && break
  sleep 0.05
done
st_typed 5000 '2026-08-10T10:00:00Z' >/dev/null
wait "$ST_BG"
st_check "a message and a typed entry saved at the same moment are matched" "$(st_cards)" "$ST_PAIR"

st_check "the check itself cannot be called by a signed-in user" "$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated', 'public.flag_similar_transaction()', 'EXECUTE') || ',' || has_function_privilege('anon', 'public.flag_similar_transaction()', 'EXECUTE');")" "false,false"

# --- Statement import over captured messages (20270410000100, OL-IOS-029) ---
st_line() { echo "{\"occurred_at\":\"$1\",\"amount_minor\":$2,\"direction\":\"${4:-out}\",\"counterparty\":\"Statement name\",\"external_ref\":\"$3\"}"; }
st_space
st_capture 5000 '2026-08-10T09:57:00Z' 12000000001 100 >/dev/null
st_capture 7000 '2026-08-11T09:57:00Z' 12000000002 >/dev/null
ST_FILE="[$(st_line 2026-08-10T00:00:00Z 5000 12000000001),$(st_line 2026-08-10T00:00:00Z 100 12000000001),$(st_line 2026-08-11T00:00:00Z 7000 ' 12000000002 ')]"
st_check "an overlapping import with the same numbers adds nothing" "$(st_import "$ST_FILE") $(st_total)" "0,0,3 2,-12100"
st_check "and nothing when imported again" "$(st_import "$ST_FILE") $(st_total)" "0,0,3 2,-12100"
st_check "a fee included in the amount is the same payment too" "$(st_import "[$(st_line 2026-08-10T00:00:00Z 5100 12000000001)]")" "0,0,1"
st_check "the same number with another amount is saved and flagged" "$(st_import "[$(st_line 2026-08-10T00:00:00Z 4900 12000000001)]") $(st_cards)" "1,1,0 mtn_momo:unique+statement:possible_duplicate"
st_check "money back under the same number is a separate entry" "$(st_import "[$(st_line 2026-08-10T00:00:00Z 5000 12000000001 in)]")" "1,0,0"
st_check "a different number is a different payment" "$(st_import "[$(st_line 2026-08-10T00:00:00Z 5000 12000000009)]")" "1,0,0"

# A captured payment the person removed is not brought back by its statement line.
st_space
ST_K3="$(st_capture 5000 '2026-08-10T09:57:00Z' 12000000020)"
as_user "$ST_U" "select public.void_transaction('$ST_K3', 'wrong_details');" >/dev/null
st_check "a removed payment stays removed when its statement is imported" "$(st_import "[$(st_line 2026-08-10T00:00:00Z 5000 12000000020)]") $(st_total)" "0,0,1 0,0"

st_space
st_capture 5000 '2026-08-10T09:57:00Z' 12000000003 >/dev/null
st_capture 5000 '2026-08-10T15:00:00Z' 12000000004 >/dev/null
ST_FILE='[{"occurred_at":"2026-08-10T00:00:00Z","amount_minor":5000,"direction":"out","counterparty":"X"},{"occurred_at":"2026-08-10T00:00:00Z","amount_minor":5000,"direction":"out","counterparty":"X"},{"occurred_at":"2026-08-12T00:00:00Z","amount_minor":5000,"direction":"out","counterparty":"X"}]'
ST_SPAIR='mtn_momo:unique+statement:possible_duplicate'
st_check "lines with no number are saved and flagged against one message each" "$(st_import "$ST_FILE") $(st_cards)" "3,2,0 $ST_SPAIR $ST_SPAIR"
st_check "importing that file again adds nothing" "$(st_import "$ST_FILE") $(st_total)" "0,0,3 5,-25000"

st_space
st_import "[$(st_line 2026-08-10T00:00:00Z 5000 12000000005)]" >/dev/null
st_capture 5000 '2026-08-10T09:57:00Z' 12000000005 >/dev/null
st_check "a message that arrives after the import is flagged, not dropped" "$(st_cards) $(st_total)" "$ST_SPAIR 2,-10000"

st_space
st_typed 5000 '2026-08-10T10:00:00Z' >/dev/null
st_check "a typed entry then imported is flagged" "$(st_import "[$(st_line 2026-08-10T00:00:00Z 5000 12000000006)]") $(st_cards)" "1,0,0 manual:possible_duplicate+statement:unique"

st_space
st_import "[$(st_line 2026-08-10T10:00:00Z 5000 A),$(st_line 2026-08-10T18:00:00Z 5000 B)]" >/dev/null
st_capture 5000 '2026-08-10T10:01:00Z' 12000000007 >/dev/null
st_check "a line with a time only matches a message near that time" "$(st_cards)" "$ST_SPAIR"

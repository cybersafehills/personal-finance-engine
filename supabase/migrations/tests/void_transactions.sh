# Sourced by run_migration_tests.sh on disposable pfe_rls only.
# Covers 20270409000000_void_transactions.sql (OL-IOS-006).
echo '=== Void a transaction: leaves every total, comes back exactly ==='

vt_q() { psql -d pfe_rls -t -A -q -v ON_ERROR_STOP=1 -c "$1"; }
vt_check() { if [ "$2" = "$3" ]; then pass "Void: $1"; else fail "Void: $1 (got '$2', expected '$3')"; fi; }
vt_user() { vt_q "insert into auth.users (email) values ('$1') returning id;" | head -1; }
# vt_refused <label> <user> <sql> <error text>
vt_refused() {
  if as_user "$2" "$3" >/dev/null 2>"$ARTIFACT_DIR/pfe_vt.log"; then
    fail "Void: $1 was allowed"
  elif grep -q "$4" "$ARTIFACT_DIR/pfe_vt.log"; then
    pass "Void: $1 is refused"
  else
    fail "Void: $1 failed for another reason ($(tail -1 "$ARTIFACT_DIR/pfe_vt.log"))"
  fi
}

VT_O="$(vt_user vt-owner@example.com)"; VT_X="$(vt_user vt-outsider@example.com)"
VT_WS="$(vt_q "select workspace_id from public.workspace_memberships where user_id = '$VT_O' limit 1;")"
VT_ACC="$(vt_q "insert into public.accounts (workspace_id, name, provider, currency) values ('$VT_WS', 'VT wallet', 'other', 'RWF') returning id;" | head -1)"
VT_ACC2="$(vt_q "insert into public.accounts (workspace_id, name, provider, currency) values ('$VT_WS', 'VT savings', 'other', 'RWF') returning id;" | head -1)"
vt_add() { # account type direction amount fee who
  as_user "$VT_O" "select public.create_manual_transaction('$1', '$2', '$3', $4, $5, now() - interval '1 hour', '$6', null);"
}
as_user "$VT_O" "select public.record_manual_balance_observation('$VT_ACC', 200000, now() - interval '2 hours', null);" >/dev/null
VT_KEEP="$(vt_add "$VT_ACC" merchant_payment out 7000 100 'VT Shop')"
VT_BUDGET="$(vt_q "insert into public.budgets (workspace_id, name, period_start, period_end, income_amount_minor, normalized_monthly_income_minor, normalized_annual_income_minor, income_frequency, currency, status, created_by) values ('$VT_WS', 'VT budget', current_date - 5, current_date + 5, 60000, 60000, 720000, 'monthly', 'RWF', 'draft', '$VT_O') returning id;" | head -1)"
vt_q "insert into public.budget_allocations (budget_id, workspace_id, allocation_type, percentage, target_amount_minor) values ('$VT_BUDGET', '$VT_WS', 'ESSENTIALS', 100.00, 60000);
      update public.budgets set status = 'active', activated_at = now() where id = '$VT_BUDGET';"
as_user "$VT_O" "select public.sweep_budget_thresholds('$VT_WS');" >/dev/null
# What the budget check itself last worked out.
vt_budget() {
  as_user "$VT_O" "select public.sweep_budget_thresholds('$VT_WS');" >/dev/null
  vt_q "select last_bucket from public.budget_threshold_state where budget_id = '$VT_BUDGET' and scope = '__total__';"
}

# Every total a reader can compute, as the owner sees it. "old_" lines are the
# exact filters app versions without voids already use.
vt_totals() {
  as_user "$VT_O" "select jsonb_build_object(
    'wallet', (select baseline_amount_minor + net_effect_since_minor from public.account_balance_baselines_v where account_id = '$VT_ACC'),
    'wallet_count', (select txns_since_count + unresolved_since_count from public.account_balance_baselines_v where account_id = '$VT_ACC'),
    'old_settled', (select coalesce(sum(principal_effect_rwf + fee_effect_rwf), 0) || '/' || count(*) from public.financial_activity_v where workspace_id = '$VT_WS' and settlement_state = 'settled'),
    'old_not_merged', (select coalesce(sum(amount_rwf + fee_rwf), 0) || '/' || count(*) from public.transactions where workspace_id = '$VT_WS' and dedupe_state <> 'merged'),
    'success', (select coalesce(sum(amount_rwf), 0) from public.transactions where workspace_id = '$VT_WS' and status = 'success'),
    'net_effect', (select coalesce(sum(net_effect_rwf), 0) from public.transactions where workspace_id = '$VT_WS'),
    'own_transfers', (select count(*) from public.financial_activity_v where workspace_id = '$VT_WS' and is_own_transfer and dedupe_state <> 'merged'),
    'search', (select count(*) from public.transactions where workspace_id = '$VT_WS' and dedupe_state <> 'merged' and counterparty_name ilike '%VT%'),
    'offline', (select coalesce(sum((r->>'principal_effect_rwf')::bigint), 0) || '/' || count(*) from jsonb_array_elements(public.sync_financial_snapshot_page(null, 500)->'rows') r where r->>'dedupe_state' <> 'merged' and r->>'settlement_state' = 'settled'),
    'by_category', (select jsonb_object_agg(coalesce(c, '-'), n) from (select category c, sum(abs(principal_effect_rwf + fee_effect_rwf)) n from public.financial_activity_v where workspace_id = '$VT_WS' and direction = 'out' and settlement_state = 'settled' and dedupe_state <> 'merged' group by 1) x),
    'goals', (select coalesce(sum(current_amount_minor), 0) from public.financial_goals where workspace_id = '$VT_WS'));"
}

VT_BEFORE="$(vt_totals)"
VT_BUDGET_BEFORE="$(vt_budget)"
VT_BAD="$(vt_add "$VT_ACC" merchant_payment out 50000 250 'VT Typo')"
VT_WITH="$(vt_totals)"
vt_check 'the wallet is as expected before the mistake' "$(echo "$VT_BEFORE" | grep -o '"wallet": [0-9]*')" '"wallet": 192900'
vt_check 'the mistake moves the wallet by 50,250' "$(echo "$VT_WITH" | grep -o '"wallet": [0-9]*')" '"wallet": 142650'
vt_check 'the mistake fills most of the budget' "$VT_BUDGET_BEFORE|$(vt_budget)" 'ok|at_risk'
VT_ROW="select amount_rwf, fee_rwf, status, settlement_state, principal_effect_rwf, fee_effect_rwf, affects_balance, effect_reason, dedupe_state, voided_at, voided_by, void_reason, void_snapshot from public.transactions where id = '$VT_BAD'"
VT_ROW_BEFORE="$(vt_q "$VT_ROW;")"

vt_refused "voiding another Space's transaction" "$VT_X" "select public.void_transaction('$VT_BAD', 'other');" transaction_not_found
vt_refused 'an unknown reason' "$VT_O" "select public.void_transaction('$VT_BAD', 'because');" invalid_reason
vt_check 'a refused void changes nothing' "$(vt_q "$VT_ROW;")" "$VT_ROW_BEFORE"

VT_CURSOR="$(vt_q "select updated_at from public.transactions where id = '$VT_BAD';")"
vt_check 'the owner can void it' "$(as_user "$VT_O" "select (r->>'status') || '|' || (r->>'changed') from public.void_transaction('$VT_BAD', 'wrong_details') r;")" 'voided|true'
vt_check 'every total returns to its earlier value' "$(vt_totals)" "$VT_BEFORE"
vt_check 'the budget returns to its earlier value' "$(vt_budget)" 'ok'
vt_check 'the row stays, with its amount, who, when and why' "$(vt_q "select amount_rwf || '|' || fee_rwf || '|' || (voided_by = '$VT_O') || '|' || (voided_at is not null) || '|' || void_reason from public.transactions where id = '$VT_BAD';")" '50000|250|true|true|wrong_details'
vt_check 'the change reaches phones with a local copy' "$(as_user "$VT_O" "select dedupe_state from public.sync_transactions_changes('$VT_CURSOR', null, 500) where id = '$VT_BAD';")" 'merged'
vt_check 'voiding again changes nothing' "$(as_user "$VT_O" "select (r->>'status') || '|' || (r->>'changed') from public.void_transaction('$VT_BAD', 'other') r;")" 'voided|false'
vt_check 'and writes one history entry, without the amount' "$(vt_q "select count(*) || '|' || bool_or(e::text like '%50000%') from public.space_audit_events e where resource_id = '$VT_BAD' and event_type = 'transaction.voided';")" '1|false'

vt_refused 'writing the void columns directly' "$VT_O" "update public.transactions set voided_at = null where id = '$VT_BAD';" 'permission denied'
vt_q "set role service_role; update public.transactions set status = 'success', settlement_state = 'settled', principal_effect_rwf = -1, affects_balance = true, amount_rwf = 1, dedupe_state = 'unique' where id = '$VT_BAD';" >/dev/null
vt_check 'a late import cannot bring it back' "$(vt_totals)" "$VT_BEFORE"
vt_refused 'folding a live payment into a voided one' "$VT_O" "select public.merge_duplicate_transaction('$VT_KEEP', '$VT_BAD');" transaction_voided

vt_refused "restoring another Space's transaction" "$VT_X" "select public.restore_transaction('$VT_BAD');" transaction_not_found
vt_check 'the owner can put it back' "$(as_user "$VT_O" "select (r->>'status') || '|' || (r->>'changed') from public.restore_transaction('$VT_BAD') r;")" 'active|true'
vt_check 'every total is as it was with it' "$(vt_totals)" "$VT_WITH"
vt_check 'the row is exactly as it was' "$(vt_q "$VT_ROW;")" "$VT_ROW_BEFORE"
vt_check 'putting it back again changes nothing' "$(as_user "$VT_O" "select (r->>'changed') from public.restore_transaction('$VT_BAD') r;")" 'false'
vt_check 'the history keeps both steps' "$(vt_q "select string_agg(event_type, ',' order by event_type collate \"C\") from public.space_audit_events where resource_id = '$VT_BAD';")" 'transaction.restored,transaction.voided'

# --- A move between own wallets ----------------------------------------------
as_user "$VT_O" "select public.void_transaction('$VT_BAD', 'other');" >/dev/null
VT_IN="$(vt_add "$VT_ACC2" money_received in 3000 0 'VT Move')"
VT_ONE_LEG="$(vt_totals)"
VT_OUT="$(vt_add "$VT_ACC" send_money out 3000 0 'VT Move')"
as_user "$VT_O" "insert into public.transfer_links (workspace_id, out_transaction_id, in_transaction_id, linked_by) values ('$VT_WS', '$VT_OUT', '$VT_IN', '$VT_O');" >/dev/null
VT_LINKED="$(vt_totals)"
vt_void() { as_user "$VT_O" "select public.void_transaction('$1', 'entered_twice');" >/dev/null; }
vt_back() { as_user "$VT_O" "select public.restore_transaction('$1');" >/dev/null; }
vt_void "$VT_OUT"
vt_check 'voiding one half of a move leaves the other as ordinary money' "$(vt_totals)" "$VT_ONE_LEG"
vt_refused 'marking a voided entry as half of a move' "$VT_O" "insert into public.transfer_links (workspace_id, out_transaction_id, in_transaction_id, linked_by) values ('$VT_WS', '$VT_OUT', '$VT_IN', '$VT_O');" transaction_voided
vt_back "$VT_OUT"
vt_check 'putting it back links the two again' "$(vt_totals)" "$VT_LINKED"
vt_void "$VT_OUT"; vt_void "$VT_IN"; vt_back "$VT_OUT"; vt_back "$VT_IN"
vt_check 'the link survives voiding both, whichever returns first' "$(vt_totals)" "$VT_LINKED"

# --- A goal it was counted towards -------------------------------------------
VT_GOAL="$(vt_q "insert into public.financial_goals (workspace_id, goal_type, name, currency, target_amount_minor, created_by) values ('$VT_WS', 'general_savings', 'VT Goal', 'RWF', 1000000, '$VT_O') returning id;" | head -1)"
VT_G_BEFORE="$(vt_totals)"
VT_GTX="$(vt_add "$VT_ACC" bank_transfer out 4000 0 'VT Goal')"
vt_q "insert into public.goal_contributions (goal_id, workspace_id, transaction_id, amount_minor, source, created_by) values ('$VT_GOAL', '$VT_WS', '$VT_GTX', 4000, 'transaction_link', '$VT_O');" >/dev/null
VT_G_WITH="$(vt_totals)"
vt_void "$VT_GTX"
vt_check 'a goal loses the money too' "$(vt_totals)" "$VT_G_BEFORE"
vt_back "$VT_GTX"
vt_check 'and gets it back' "$(vt_totals)" "$VT_G_WITH"

# --- A regular payment it had settled ----------------------------------------
VT_REC="$(vt_q "insert into public.recurring_payments (workspace_id, direction, name, counterparty_name, amount_minor, currency, cadence, interval_count, anchor_date, next_due_date, status, created_by) values ('$VT_WS', 'out', 'VT Rent', 'VT Landlord', 9000, 'RWF', 'monthly', 1, current_date, current_date, 'active', '$VT_O') returning id;" | head -1)"
VT_RTX="$(vt_add "$VT_ACC" send_money out 9000 0 'VT Landlord')"
VT_DUE="select (next_due_date = current_date)::text || '|' || coalesce(last_settled_by, 'none') from public.recurring_payments where id = '$VT_REC';"
vt_check 'the payment settles the due date' "$(vt_q "$VT_DUE")" 'false|match'
vt_void "$VT_RTX"
vt_check 'voiding it makes the date due again' "$(vt_q "$VT_DUE")" 'true|none'
vt_back "$VT_RTX"
vt_check 'putting it back settles the date again' "$(vt_q "$VT_DUE")" 'false|match'

# --- Rows that prove something else ------------------------------------------
VT_LTX="$(vt_add "$VT_ACC" send_money out 1100 0 'VT Paid')"
vt_q "insert into public.payment_reconciliations (payment_intent_id, workspace_id, transaction_id, match_method, status) select i.id, '$VT_WS', '$VT_LTX', 'manual', 'linked' from public.payment_intents i where not exists (select 1 from public.payment_reconciliations r where r.payment_intent_id = i.id and r.status = 'linked') limit 1;" >/dev/null
vt_refused 'a transaction tied to a payment' "$VT_O" "select public.void_transaction('$VT_LTX', 'other');" linked_to_payment
VT_MTX="$(vt_add "$VT_ACC" merchant_payment out 7000 100 'VT Shop')"
as_user "$VT_O" "select public.merge_duplicate_transaction('$VT_MTX', '$VT_KEEP');" >/dev/null
vt_refused 'a merged duplicate' "$VT_O" "select public.void_transaction('$VT_MTX', 'other');" already_merged

# --- A shared Space ----------------------------------------------------------
VT_M="$(vt_user vt-member@example.com)"; VT_V="$(vt_user vt-viewer@example.com)"
VT_HH="$(as_user "$VT_O" "select public.create_household_workspace('VT Home');")"
vt_q "insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$VT_HH', '$VT_M', 'member', 'active', now()), ('$VT_HH', '$VT_V', 'viewer', 'active', now());" >/dev/null
VT_SRC="$(vt_q "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, created_by) values ('$VT_O', 'bank', 'bank_account', 'VT bank', 'RWF', '$VT_O') returning id;" | head -1)"
VT_HACC="$(vt_q "insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$VT_HH', 'VT bank', 'bank', 'RWF', '$VT_SRC') returning id;" | head -1)"
VT_HTX="$(vt_q "insert into public.transactions (source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version) values ('manual', '$VT_SRC', '$VT_HACC', '$VT_HH', 'merchant_payment', 'out', 'success', 2000, 0, now(), 'test') returning id;" | head -1)"
vt_refused "a member voiding from an account they cannot see" "$VT_M" "select public.void_transaction('$VT_HTX', 'other');" transaction_not_found
as_user "$VT_O" "select public.allocate_source_to_space('$VT_SRC', '$VT_HH', 'share_transactions', false, now() - interval '1 day');" >/dev/null
vt_refused 'a viewer voiding' "$VT_V" "select public.void_transaction('$VT_HTX', 'other');" transaction_not_found
vt_check 'a member who may edit it can void it, even before it is processed' "$(as_user "$VT_M" "select r->>'changed' from public.void_transaction('$VT_HTX', 'other') r;")" 'true'
vt_back_hh="$(as_user "$VT_O" "select r->>'changed' from public.restore_transaction('$VT_HTX') r;")"
vt_check 'and another editor can put it back unprocessed' "$vt_back_hh|$(vt_q "select status || '|' || coalesce(settlement_state, 'none') from public.transactions where id = '$VT_HTX';")" 'true|success|none'
vt_check 'nobody signed out can void' "$(vt_q "select has_function_privilege('anon', 'public.void_transaction(uuid, text)', 'EXECUTE') or has_function_privilege('anon', 'public.restore_transaction(uuid)', 'EXECUTE');")" 'f'

# A statement already made is a frozen copy: it is not rewritten.
VT_ST="$(vt_q "insert into public.statements (statement_id, workspace_id, created_by, period_start, period_end, timezone, total_debit_minor, transaction_count) values ('OL-ST-20261222-VTVTVT', '$VT_WS', '$VT_O', now() - interval '1 day', now(), 'Africa/Kigali', 7100, 1) returning id;" | head -1)"
vt_void "$VT_KEEP"
vt_check 'a statement already made keeps its figures' "$(vt_q "select total_debit_minor || '|' || transaction_count from public.statements where id::text = '$VT_ST';")" '7100|1'
rm -f "$ARTIFACT_DIR/pfe_vt.log"

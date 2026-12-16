# Sourced by run_migration_tests.sh. Statement import must not lose or
# duplicate money.
echo "=== Statement import: identical lines, re-import and currency ==="

SI_U="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('si-owner@example.com') returning id;" | head -1)"
SI_WS="$(psql -d pfe_rls -t -A -c "insert into public.workspaces (name, kind) values ('SI Personal', 'personal') returning id;" | head -1)"
si_wallet() {
  local src
  src="$(psql -d pfe_rls -t -A -c "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, created_by) values ('$SI_U', 'bank', 'bank_account', '$1', '$1', '$SI_U') returning id;" | head -1)"
  psql -d pfe_rls -q -c "insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$SI_WS', 'SI $1', 'bank', '$1', '$src');" >/dev/null
  echo "$src"
}
psql -d pfe_rls -q -c "insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$SI_WS', '$SI_U', 'owner', 'active', now());" >/dev/null
SI_RWF="$(si_wallet RWF)"
SI_USD="$(si_wallet USD)"

si_import() {
  as_user "$SI_U" "select (r->>'created') || ',' || (r->>'skipped') from public.import_statement_transactions('$SI_RWF', '$1'::jsonb) r;"
}
si_total() {
  psql -d pfe_rls -t -A -c "select count(*) || ',' || coalesce(sum(principal_effect_rwf), 0) from public.transactions where financial_source_id = '$SI_RWF';"
}
si_check() {
  if [ "$2" = "$3" ]; then pass "Statement import: $1"; else fail "Statement import: $1 (got '$2', want '$3')"; fi
}

# Two identical purchases on one day, as a date-only statement shows them.
SI_TWICE='[{"occurred_at":"2026-08-01T00:00:00Z","amount_minor":500,"direction":"out","counterparty":"Airtime"},{"occurred_at":"2026-08-01T00:00:00Z","amount_minor":500,"direction":"out","counterparty":"Airtime"}]'
si_check "two identical lines in one file are both saved" "$(si_import "$SI_TWICE")" "2,0"
si_check "importing the same file again adds nothing" "$(si_import "$SI_TWICE")" "0,2"
si_check "the ledger holds both purchases" "$(si_total)" "2,-1000"

# A line imported before times were read as Kigali time (14:30 saved as 14:30Z)
# must not come back as a second copy when the same file is read again.
si_import '[{"occurred_at":"2026-08-02T14:30:00Z","amount_minor":900,"direction":"out","counterparty":"Fuel"}]' >/dev/null
si_check "a timed line imported the old way is recognised" \
  "$(si_import '[{"occurred_at":"2026-08-02T12:30:00Z","amount_minor":900,"direction":"out","counterparty":"Fuel","local_time":true}]')" "0,1"
si_check "a timed line imported the new way is saved once" \
  "$(si_import '[{"occurred_at":"2026-08-03T12:30:00Z","amount_minor":900,"direction":"out","counterparty":"Fuel","local_time":true}]')" "1,0"
si_check "and recognised when read again" \
  "$(si_import '[{"occurred_at":"2026-08-03T12:30:00Z","amount_minor":900,"direction":"out","counterparty":"Fuel","local_time":true}]')" "0,1"

# And the other way round: phone apps from before the change keep sending
# 14:30 as 14:30Z after the website has saved the same line at 12:30Z.
si_check "a timed line saved the new way is recognised from an older app" \
  "$(si_import '[{"occurred_at":"2026-08-03T14:30:00Z","amount_minor":900,"direction":"out","counterparty":"Fuel"}]')" "0,1"
SI_PAIR_NEW='[{"occurred_at":"2026-08-04T12:30:00Z","amount_minor":300,"direction":"out","counterparty":"Bus","local_time":true},{"occurred_at":"2026-08-04T12:30:00Z","amount_minor":300,"direction":"out","counterparty":"Bus","local_time":true}]'
SI_PAIR_OLD='[{"occurred_at":"2026-08-04T14:30:00Z","amount_minor":300,"direction":"out","counterparty":"Bus"},{"occurred_at":"2026-08-04T14:30:00Z","amount_minor":300,"direction":"out","counterparty":"Bus"}]'
si_check "two identical timed lines are both saved" "$(si_import "$SI_PAIR_NEW")" "2,0"
si_check "and neither comes back from an older app" "$(si_import "$SI_PAIR_OLD")" "0,2"

SI_PAIR2_OLD='[{"occurred_at":"2026-08-05T14:30:00Z","amount_minor":300,"direction":"out","counterparty":"Bus"},{"occurred_at":"2026-08-05T14:30:00Z","amount_minor":300,"direction":"out","counterparty":"Bus"}]'
SI_PAIR2_NEW='[{"occurred_at":"2026-08-05T12:30:00Z","amount_minor":300,"direction":"out","counterparty":"Bus","local_time":true},{"occurred_at":"2026-08-05T12:30:00Z","amount_minor":300,"direction":"out","counterparty":"Bus","local_time":true}]'
si_check "two identical timed lines from an older app are both saved" "$(si_import "$SI_PAIR2_OLD")" "2,0"
si_check "and neither comes back when read the new way" "$(si_import "$SI_PAIR2_NEW")" "0,2"

if as_user "$SI_U" "select public.import_statement_transactions('$SI_USD', '$SI_TWICE'::jsonb);" >/dev/null 2>&1; then
  fail "Statement import: a dollar account accepted whole-unit amounts"
else
  pass "Statement import: a non-franc account is refused (amounts would be 100 times too small)"
fi

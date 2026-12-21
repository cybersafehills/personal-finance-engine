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

# The account made during setup has no source (20270318000000).
SI_NEW="$(psql -d pfe_rls -t -A -c "insert into public.accounts (workspace_id, name, provider, currency) values ('$SI_WS', 'SI First', 'mtn_momo', 'RWF') returning id;" | head -1)"
SI_NEW_USD="$(psql -d pfe_rls -t -A -c "insert into public.accounts (workspace_id, name, provider, currency) values ('$SI_WS', 'SI First USD', 'bank', 'USD') returning id;" | head -1)"
SI_ORG="$(psql -d pfe_rls -t -A -c "insert into public.workspaces (name, kind) values ('SI Org', 'organization') returning id;" | head -1)"
SI_OTHER="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('si-other@example.com') returning id;" | head -1)"
SI_ORG_ACC="$(psql -d pfe_rls -t -A -c "insert into public.accounts (workspace_id, name, provider, currency) values ('$SI_ORG', 'SI Org First', 'bank', 'RWF') returning id;" | head -1)"
psql -d pfe_rls -q -c "insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$SI_ORG', '$SI_U', 'owner', 'active', now()), ('$SI_WS', '$SI_OTHER', 'viewer', 'active', now());" >/dev/null
si_source_of() { psql -d pfe_rls -t -A -c "select coalesce((select s.owner_user_id || ',' || s.visibility_mode || ',' || s.source_type from public.financial_sources s where s.id = a.financial_source_id), 'none') from public.accounts a where a.id = '$1';"; }
si_sources() { psql -d pfe_rls -t -A -c "select count(*) from public.financial_sources where owner_user_id in ('$SI_U', '$SI_OTHER');"; }
as_user "$SI_OTHER" "select public.prepare_personal_import_accounts();" >/dev/null
si_check "someone who is not the owner cannot claim the account" "$(si_source_of "$SI_NEW")" "none"
as_user "$SI_U" "select public.prepare_personal_import_accounts();" >/dev/null
si_check "the account made during setup can be imported into, and stays private" "$(si_source_of "$SI_NEW")" "$SI_U,personal_only,mobile_money"
si_check "other currencies are left alone" "$(si_source_of "$SI_NEW_USD")" "none"
si_check "an organisation's account is left alone" "$(si_source_of "$SI_ORG_ACC")" "none"
SI_COUNT="$(si_sources)"
as_user "$SI_U" "select public.prepare_personal_import_accounts();" >/dev/null
si_check "doing it twice adds nothing" "$(si_sources)" "$SI_COUNT"
SI_NEW_SRC="$(psql -d pfe_rls -t -A -c "select financial_source_id from public.accounts where id = '$SI_NEW';")"
si_check "and the import then works" "$(as_user "$SI_U" "select (r->>'created') || ',' || (r->>'skipped') from public.import_statement_transactions('$SI_NEW_SRC', '$SI_TWICE'::jsonb) r;")" "2,0"

if as_user "$SI_U" "select public.import_statement_transactions('$SI_USD', '$SI_TWICE'::jsonb);" >/dev/null 2>&1; then
  fail "Statement import: a dollar account accepted whole-unit amounts"
else
  pass "Statement import: a non-franc account is refused (amounts would be 100 times too small)"
fi

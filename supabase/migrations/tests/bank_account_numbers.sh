# Sourced by run_migration_tests.sh on disposable pfe_rls only.
# Covers 20270420000000_bank_account_numbers.sql.
echo "=== Bank account numbers: saved with the wallet, read only by their owner ==="

bn_q() { psql -d pfe_rls -t -A -q -v ON_ERROR_STOP=1 -c "$1" 2>&1 | head -1; }
bn_as() { as_user "$1" "$2" 2>&1 | tail -1; }
bn_check() { if [ "$2" = "$3" ]; then pass "Bank numbers: $1"; else fail "Bank numbers: $1 (got '$2', want '$3')"; fi; }
bn_refused() { case "$2" in *"$3"*) pass "Bank numbers: $1 is refused" ;; *) fail "Bank numbers: $1 (got '$2')" ;; esac; }

BN_O="$(bn_q "insert into auth.users (email) values ('bn-owner@example.com') returning id;")"
BN_M="$(bn_q "insert into auth.users (email) values ('bn-member@example.com') returning id;")"
BN_WS="$(bn_q "insert into public.workspaces (name, kind) values ('BN', 'organization') returning id;")"
bn_q "insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$BN_WS', '$BN_O', 'owner', 'active', now()), ('$BN_WS', '$BN_M', 'owner', 'active', now());" >/dev/null

BN_A="$(bn_as "$BN_O" "select public.create_bank_wallet('$BN_WS', 'Equity', 'RWF', ' 4002 111 222333 ');")"
bn_check "the number is kept without spaces" "$(bn_as "$BN_O" "select account_number from public.wallet_account_numbers where account_id = '$BN_A';")" "4002111222333"
bn_check "only its last four digits go to the message reader" "$(bn_q "select s.masked_identifier from public.accounts a join public.financial_sources s on s.id = a.financial_source_id where a.id = '$BN_A';")" "•••• 2333"
bn_check "another owner of the same Space cannot read it" "$(bn_as "$BN_M" "select count(*) from public.wallet_account_numbers;")" "0"
bn_refused "another owner changing it" "$(as_user "$BN_M" "select public.set_wallet_account_number('$BN_WS', '$BN_A', '999999');" 2>&1)" wallet_not_found
bn_refused "writing the table directly" "$(as_user "$BN_O" "update public.wallet_account_numbers set account_number = '999999';" 2>&1)" "permission denied"
bn_as "$BN_O" "select public.set_wallet_account_number('$BN_WS', '$BN_A', '0012-3400/56');" >/dev/null
bn_check "the owner changes it, zeroes and separators kept" "$(bn_as "$BN_O" "select account_number from public.wallet_account_numbers where account_id = '$BN_A';")" "0012-3400/56"
bn_check "and the last four digits follow" "$(bn_q "select s.masked_identifier from public.accounts a join public.financial_sources s on s.id = a.financial_source_id where a.id = '$BN_A';")" "•••• 0056"
for BN_BAD in '12*3400#' 'EQUITY' '12'; do
  bn_refused "the number '$BN_BAD'" "$(as_user "$BN_O" "select public.set_wallet_account_number('$BN_WS', '$BN_A', '$BN_BAD');" 2>&1)" invalid_account_number
done
bn_refused "a new account with a bad number" "$(as_user "$BN_O" "select public.create_bank_wallet('$BN_WS', 'Bad', 'RWF', '#1');" 2>&1)" invalid_account_number
bn_check "and that account is not left behind" "$(bn_q "select count(*) from public.accounts where workspace_id = '$BN_WS';")" "1"
BN_C="$(bn_as "$BN_O" "select public.create_supported_wallet('$BN_WS', 'Cash', 'cash', 'RWF');")"
bn_refused "a number on a cash wallet" "$(as_user "$BN_O" "select public.set_wallet_account_number('$BN_WS', '$BN_C', '123456');" 2>&1)" wallet_not_found
bn_as "$BN_O" "select public.set_wallet_account_number('$BN_WS', '$BN_A', '');" >/dev/null
bn_check "an empty number removes both" "$(bn_q "select (select count(*) from public.wallet_account_numbers) || '/' || (s.masked_identifier is null) from public.accounts a join public.financial_sources s on s.id = a.financial_source_id where a.id = '$BN_A';")" "0/true"
BN_ANON="$(bn_q "select has_function_privilege('anon', 'public.set_wallet_account_number(uuid,uuid,text)', 'execute') or has_function_privilege('anon', 'public.create_bank_wallet(uuid,text,text,text)', 'execute') or has_table_privilege('anon', 'public.wallet_account_numbers', 'select');")"
bn_check "signed-out callers have no access" "$BN_ANON" "f"

# The website and sign-up insert the account row alone.
as_user "$BN_O" "insert into public.accounts (workspace_id, name, provider, currency) values ('$BN_WS', 'Access', 'bank', 'RWF');" >/dev/null 2>&1
bn_check "a bank account added on the website belongs to whoever added it" "$(bn_q "select s.owner_user_id = '$BN_O' and s.provider = 'bank' from public.accounts a join public.financial_sources s on s.id = a.financial_source_id where a.workspace_id = '$BN_WS' and a.name = 'Access';")" "t"
BN_W="$(bn_q "select id from public.accounts where workspace_id = '$BN_WS' and name = 'Access';")"
bn_as "$BN_O" "select public.set_wallet_account_number('$BN_WS', '$BN_W', '700011112222');" >/dev/null
bn_check "and can be given its number" "$(bn_as "$BN_O" "select account_number from public.wallet_account_numbers where account_id = '$BN_W';")" "700011112222"

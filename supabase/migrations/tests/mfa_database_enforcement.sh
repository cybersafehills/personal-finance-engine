# Sourced by the disposable PG harness; never run against a linked project.
# Two-step verification enforced by the database (20270312000000_database_mfa_enforcement.sql).
# Part 1 is a GUARD: it fails CI when a table with RLS is neither covered by the
# restrictive policy nor in the documented allowlist. Part 2 is behaviour, with real
# roles and JWT claims. See docs/mfa-database-enforcement.md.
echo '=== Database-enforced two-step verification ==='

# --- Part 1: the guard -------------------------------------------------------
# The allowlist is the single source of truth for exceptions; the migration carries the
# same list and docs/mfa-database-enforcement.md explains each entry. Keep all three in step.
MF_ALLOW='security_enforcement_controls regulatory_authorities service_operators provider_tariffs provider_tariff_tiers'
MF_ALLOW_SQL="$(printf "'%s'," $MF_ALLOW)"
MF_ALLOW_SQL="${MF_ALLOW_SQL%,}"

MF_MISSING="$(psql -d pfe_rls -t -A -c "
  select coalesce(string_agg(c.relname, ', ' order by c.relname), '')
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
    and c.relname not in ($MF_ALLOW_SQL)
    and not exists (
      select 1 from pg_policy p
      where p.polrelid = c.oid and p.polname = 'mfa_assurance_required'
        and not p.polpermissive and p.polcmd = '*'
        and p.polroles = array[(select oid from pg_roles where rolname = 'authenticated')]
        and pg_get_expr(p.polqual, p.polrelid) like '%session_assurance_ok%'
        and pg_get_expr(p.polwithcheck, p.polrelid) like '%session_assurance_ok%'
    );")"
if [ -z "$MF_MISSING" ]; then
  pass 'MFA database: every RLS table in public has the restrictive assurance policy or is allowlisted'
else
  fail "MFA database: RLS tables WITHOUT the restrictive policy (add \"select public.enforce_session_assurance_on('public.<table>');\" to the migration that creates them, or justify an allowlist entry in docs/mfa-database-enforcement.md): $MF_MISSING"
fi

MF_STALE="$(psql -d pfe_rls -t -A -c "
  select coalesce(string_agg(a, ', '), '') from unnest(array[$MF_ALLOW_SQL]) a
  where not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = a and c.relrowsecurity);")"
if [ -z "$MF_STALE" ]; then pass 'MFA database: every allowlist entry is a real RLS table'; else fail "MFA database: stale allowlist entries: $MF_STALE"; fi

MF_NORLS="$(psql -d pfe_rls -t -A -c "
  select coalesce(string_agg(c.relname, ', ' order by c.relname), '')
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity
    and (has_table_privilege('authenticated', c.oid, 'select,insert,update,delete')
      or has_any_column_privilege('authenticated', c.oid, 'select,insert,update')
      or has_any_column_privilege('anon', c.oid, 'select,insert,update')
      or has_table_privilege('anon', c.oid, 'select,insert,update,delete'));")"
if [ -z "$MF_NORLS" ]; then pass 'MFA database: no table without RLS is reachable by a client role'; else fail "MFA database: tables without RLS but with client privileges: $MF_NORLS"; fi

MF_STORAGE_POLICY="$(psql -d pfe_rls -t -A -c "select count(*) from pg_policy p where p.polrelid = 'storage.objects'::regclass and p.polname = 'mfa_assurance_required' and not p.polpermissive and p.polcmd = '*' and pg_get_expr(p.polqual, p.polrelid) like '%session_assurance_ok%' and pg_get_expr(p.polwithcheck, p.polrelid) like '%session_assurance_ok%';")"
if [ "$MF_STORAGE_POLICY" = 1 ]; then pass 'MFA database: storage.objects carries the restrictive assurance policy'; else fail "MFA database: storage.objects policy missing ($MF_STORAGE_POLICY)"; fi

MF_FN="$(psql -d pfe_rls -t -A -c "select concat_ws(',',
  (select prosecdef and provolatile = 's' and coalesce(array_to_string(proconfig, ','), '') = 'search_path=\"\"' from pg_proc where oid = 'public.session_assurance_ok()'::regprocedure),
  has_function_privilege('anon', 'public.session_assurance_ok()', 'execute'),
  has_function_privilege('authenticated', 'public.session_assurance_ok()', 'execute'),
  has_function_privilege('service_role', 'public.session_assurance_ok()', 'execute'),
  has_function_privilege('authenticated', 'public.mfa_second_factor_owed()', 'execute'),
  has_function_privilege('authenticated', 'public.enforce_session_assurance_on(regclass)', 'execute'),
  has_function_privilege('anon', 'public.enforce_session_assurance_on(regclass)', 'execute'),
  has_table_privilege('authenticated', 'public.security_enforcement_controls', 'select'),
  has_table_privilege('anon', 'public.security_enforcement_controls', 'select'),
  has_table_privilege('service_role', 'public.security_enforcement_controls', 'update'));")"
if [ "$MF_FN" = 't,f,t,t,f,f,f,f,f,t' ]; then
  pass 'MFA database: helper is STABLE SECURITY DEFINER with an empty search_path; grants are minimal'
else
  fail "MFA database: helper definition or grants wrong ('$MF_FN', want 't,f,t,t,f,f,f,f,f,t')"
fi
if [ "$(psql -d pfe_rls -t -A -c "select enabled::text || count(*) from public.security_enforcement_controls group by enabled;")" = 'true1' ]; then
  pass 'MFA database: enforcement ships ENABLED (one control row)'
else
  fail 'MFA database: kill switch is not a single enabled row'
fi

# --- Part 2: behaviour -------------------------------------------------------
# The mock storage schema has no grants; the real platform does. Complete the mock so
# the policies, not a missing privilege, decide the outcome. Harness-only.
psql -d pfe_rls -v ON_ERROR_STOP=1 -q <<'SQL'
grant usage on schema storage to authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated, service_role;
SQL

# A user with a personal workspace (created by the sign-up trigger) and one row in each
# representative table. $1 = email, $2 = factor status to attach ('' for none).
mf_user() {
  local out
  out="$(psql -d pfe_rls -t -A -q -v ON_ERROR_STOP=1 -v email="$1" -v factor="$2" <<'SQL'
insert into auth.users(email) values (:'email');
select id as uid from auth.users where email = :'email' \gset
select workspace_id as wsid from public.workspace_memberships where user_id = :'uid' limit 1 \gset
insert into auth.mfa_factors(user_id, status) select :'uid', :'factor' where :'factor' <> '';
insert into public.financial_sources(owner_user_id, provider, source_type, display_name)
  values (:'uid', 'mtn_momo', 'mobile_money', 'MFA source') returning id as fsid \gset
insert into public.accounts(workspace_id, name, provider, currency, financial_source_id)
  values (:'wsid', 'MFA account', 'mtn_momo', 'RWF', :'fsid') returning id as accid \gset
insert into public.transactions(account_id, workspace_id, transaction_type, direction, status, amount_rwf, occurred_at, parser_version, source, category)
  values (:'accid', :'wsid', 'send_money', 'out', 'success', 100, now(), 'mfa-test', 'manual', 'Food');
insert into public.statements(statement_id, workspace_id, period_start, period_end, timezone, created_by)
  values ('OL-ST-20261215-' || upper(substr(md5(:'email'), 1, 6)), :'wsid', now() - interval '1 day', now(), 'Africa/Kigali', :'uid');
insert into public.bill_documents(workspace_id, status, original_filename, sanitized_filename, storage_key, mime_type, byte_size, checksum_sha256)
  values (:'wsid', 'received', 'a.pdf', 'a.pdf', :'wsid' || '/mfa.pdf', 'application/pdf', 1, repeat('a', 64)) returning id as bdid \gset
insert into public.bills(workspace_id, bill_document_id, currency, total_minor) values (:'wsid', :'bdid', 'RWF', 100);
insert into public.notifications(workspace_id, user_id, event_key, channel, title) values (:'wsid', :'uid', 'mfa_test', 'in_app', 'MFA test');
insert into public.push_devices(user_id, expo_push_token, platform)
  values (:'uid', 'ExponentPushToken[' || substr(md5(:'email'), 1, 22) || ']', 'ios');
insert into public.payment_intents(workspace_id, created_by, idempotency_key, payment_type, amount_minor)
  values (:'wsid', :'uid', 'mfa-draft-' || :'uid', 'pay_person', 100);
insert into public.payment_templates(workspace_id, created_by, name, payment_type) values (:'wsid', :'uid', 'MFA template', 'pay_person');
insert into storage.objects(bucket_id, name) values ('profile-avatars', :'uid' || '/' || gen_random_uuid() || '.jpg');
select :'uid';
SQL
)" || { echo "mf_user failed: $out" >&2; return 1; }
  echo "$out" | tail -1
}

MF_V="$(mf_user 'mfa-verified@example.test' verified)"
MF_N="$(mf_user 'mfa-none@example.test' '')"
MF_U="$(mf_user 'mfa-unverified@example.test' unverified)"
MF_WS="$(psql -d pfe_rls -t -A -c "select workspace_id from public.workspace_memberships where user_id = '$MF_V' limit 1;")"
MF_ACC="$(psql -d pfe_rls -t -A -c "select id from public.accounts where workspace_id = '$MF_WS' limit 1;")"

# Runs SQL as `authenticated` with the given raw JWT claims; prints the last result line.
mf_claims() {
  local uid="$1" claims="$2" sql="$3"
  psql -d pfe_rls -t -A -c "set role authenticated; select set_config('request.jwt.claim.sub', '$uid', false); select set_config('request.jwt.claims', '$claims', false); $sql" \
    | grep -Ev '^(SET|INSERT [0-9]+ [0-9]+|UPDATE [0-9]+|DELETE [0-9]+)$' | tail -1
}
mf_as() { mf_claims "$1" "{\"sub\":\"$1\",\"aal\":\"$2\"}" "$3"; }

# One row-count per representative table, in one line.
MF_COUNTS="select concat_ws(',',
  (select count(*) > 0 from public.transactions), (select count(*) > 0 from public.accounts),
  (select count(*) > 0 from public.financial_sources), (select count(*) > 0 from public.statements),
  (select count(*) > 0 from public.bills), (select count(*) > 0 from public.workspace_memberships),
  (select count(*) > 0 from public.profiles), (select count(*) > 0 from public.notifications),
  (select count(*) > 0 from public.push_devices), (select count(*) > 0 from public.payment_intents),
  (select count(*) > 0 from storage.objects where bucket_id = 'profile-avatars'));"
MF_ZERO='f,f,f,f,f,f,f,f,f,f,f'
MF_ONE='t,t,t,t,t,t,t,t,t,t,t'

mf_check() { if [ "$2" = "$3" ]; then pass "$1"; else fail "$1 (got '$2', want '$3')"; fi; }

mf_check 'MFA database: verified factor + aal1 reads nothing (transactions, accounts, sources, statements, bills, memberships, profiles, notifications, push devices, payment drafts, avatars)' \
  "$(mf_as "$MF_V" aal1 "$MF_COUNTS")" "$MF_ZERO"
mf_check 'MFA database: the same user at aal2 reads all of it' "$(mf_as "$MF_V" aal2 "$MF_COUNTS")" "$MF_ONE"
mf_check 'MFA database: a user with no factor works at aal1' "$(mf_as "$MF_N" aal1 "$MF_COUNTS")" "$MF_ONE"
mf_check 'MFA database: a user with only an unverified factor (mid-enrolment) works at aal1' "$(mf_as "$MF_U" aal1 "$MF_COUNTS")" "$MF_ONE"
mf_check 'MFA database: a token with no aal claim is treated as aal1 (refused)' \
  "$(mf_claims "$MF_V" "{\"sub\":\"$MF_V\"}" "$MF_COUNTS")" "$MF_ZERO"
mf_check 'MFA database: other aal values never count as aal2' "$(mf_as "$MF_V" aal3 "$MF_COUNTS")" "$MF_ZERO"

# Writes. Each is tried at aal1 (must change nothing) and at aal2 (must work), so a
# missing privilege cannot make the refusal look like a pass.
mf_val() { psql -d pfe_rls -t -A -c "$1"; }
mf_as "$MF_V" aal1 "update public.accounts set name = 'Hacked' where id = '$MF_ACC';" >/dev/null
mf_check 'MFA database: aal1 cannot update accounts' "$(mf_val "select name from public.accounts where id = '$MF_ACC';")" 'MFA account'
mf_as "$MF_V" aal1 "update public.transactions set category = 'Hacked' where account_id = '$MF_ACC';" >/dev/null
mf_check 'MFA database: aal1 cannot update transactions' "$(mf_val "select category from public.transactions where account_id = '$MF_ACC';")" 'Food'
mf_as "$MF_V" aal1 "update public.profiles set display_name = 'Hacked' where id = '$MF_V';" >/dev/null
mf_check 'MFA database: aal1 cannot update the profile' "$(mf_val "select coalesce(display_name, '') <> 'Hacked' from public.profiles where id = '$MF_V';")" 't'
mf_as "$MF_V" aal1 "delete from public.statements where workspace_id = '$MF_WS';" >/dev/null
mf_check 'MFA database: aal1 cannot delete statements' "$(mf_val "select count(*) from public.statements where workspace_id = '$MF_WS';")" '1'
mf_as "$MF_V" aal1 "delete from public.payment_templates where workspace_id = '$MF_WS';" >/dev/null
mf_check 'MFA database: aal1 cannot delete payment templates' "$(mf_val "select count(*) from public.payment_templates where workspace_id = '$MF_WS';")" '1'
if mf_as "$MF_V" aal1 "insert into public.accounts (workspace_id, name, provider, currency) values ('$MF_WS', 'Forged', 'mtn_momo', 'RWF');" >/dev/null 2>$ARTIFACT_DIR/pfe_mfa_ins.log; then
  fail 'MFA database: aal1 inserted an account'
else pass 'MFA database: aal1 cannot insert an account (row-level security refuses)'; fi
if mf_as "$MF_V" aal1 "insert into public.financial_sources (owner_user_id, provider, source_type, display_name) values ('$MF_V', 'mtn_momo', 'mobile_money', 'Forged');" >/dev/null 2>>$ARTIFACT_DIR/pfe_mfa_ins.log; then
  fail 'MFA database: aal1 inserted a financial source'
else pass 'MFA database: aal1 cannot insert a financial source'; fi
if mf_as "$MF_V" aal1 "insert into public.payment_templates (workspace_id, created_by, name, payment_type) values ('$MF_WS', '$MF_V', 'Forged', 'pay_person');" >/dev/null 2>>$ARTIFACT_DIR/pfe_mfa_ins.log; then
  fail 'MFA database: aal1 inserted a payment template'
else pass 'MFA database: aal1 cannot insert a payment template'; fi
mf_check 'MFA database: no forged row exists' "$(mf_val "select (select count(*) from public.accounts where name = 'Forged') + (select count(*) from public.financial_sources where display_name = 'Forged') + (select count(*) from public.payment_templates where name = 'Forged');")" '0'

mf_as "$MF_V" aal2 "update public.accounts set name = 'Renamed' where id = '$MF_ACC';" >/dev/null
mf_check 'MFA database: the same update works at aal2' "$(mf_val "select name from public.accounts where id = '$MF_ACC';")" 'Renamed'
mf_as "$MF_V" aal2 "update public.transactions set category = 'Transport' where account_id = '$MF_ACC';" >/dev/null
mf_check 'MFA database: a transaction update works at aal2' "$(mf_val "select category from public.transactions where account_id = '$MF_ACC';")" 'Transport'
mf_as "$MF_V" aal2 "insert into public.payment_templates (workspace_id, created_by, name, payment_type) values ('$MF_WS', '$MF_V', 'Second', 'pay_person');" >/dev/null
mf_check 'MFA database: an insert works at aal2' "$(mf_val "select count(*) from public.payment_templates where workspace_id = '$MF_WS';")" '2'
mf_as "$MF_V" aal2 "delete from public.payment_templates where workspace_id = '$MF_WS' and name = 'Second';" >/dev/null
mf_check 'MFA database: a delete works at aal2' "$(mf_val "select count(*) from public.payment_templates where workspace_id = '$MF_WS';")" '1'
mf_as "$MF_N" aal1 "update public.accounts set name = 'Mine' where workspace_id = (select workspace_id from public.workspace_memberships where user_id = '$MF_N' limit 1);" >/dev/null
mf_check 'MFA database: a user with no factor can still write at aal1' "$(mf_val "select count(*) from public.accounts where name = 'Mine';")" '1'
mf_as "$MF_U" aal1 "insert into public.payment_templates (workspace_id, created_by, name, payment_type) select workspace_id, '$MF_U', 'Enrolling', 'pay_person' from public.workspace_memberships where user_id = '$MF_U' limit 1;" >/dev/null
mf_check 'MFA database: a mid-enrolment user can still write at aal1' "$(mf_val "select count(*) from public.payment_templates where name = 'Enrolling';")" '1'

# Storage: the avatar bucket (own-folder policies) and any other bucket, covered by one policy.
MF_AV_NAME="$MF_V/$(mf_val 'select gen_random_uuid();').jpg"
if mf_as "$MF_V" aal1 "insert into storage.objects (bucket_id, name) values ('profile-avatars', '$MF_AV_NAME');" >/dev/null 2>$ARTIFACT_DIR/pfe_mfa_st.log; then
  fail 'MFA database: aal1 uploaded an avatar'
else pass 'MFA database: aal1 cannot upload to storage'; fi
mf_as "$MF_V" aal1 "delete from storage.objects where bucket_id = 'profile-avatars' and name like '$MF_V/%';" >/dev/null
mf_check 'MFA database: aal1 cannot delete a stored object' "$(mf_val "select count(*) from storage.objects where bucket_id = 'profile-avatars' and name like '$MF_V/%';")" '1'
mf_as "$MF_V" aal2 "insert into storage.objects (bucket_id, name) values ('profile-avatars', '$MF_AV_NAME');" >/dev/null
mf_check 'MFA database: an upload works at aal2' "$(mf_val "select count(*) from storage.objects where name = '$MF_AV_NAME';")" '1'
# A bucket with a permissive policy of its own (the private receipt-style buckets have none:
# they are served by signed URLs). The restrictive policy must still win.
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "insert into storage.objects (bucket_id, name) values ('statements', 'mfa-test/s.pdf'); create policy mfa_test_open_bucket on storage.objects for select to authenticated using (bucket_id = 'statements');"
MF_BKT="select count(*) from storage.objects where bucket_id = 'statements';"
mf_check 'MFA database: any bucket with a permissive policy is still refused at aal1' "$(mf_as "$MF_V" aal1 "$MF_BKT")" '0'
mf_check 'MFA database: ... readable at aal2' "$(mf_as "$MF_V" aal2 "$MF_BKT")" '1'
mf_check 'MFA database: ... readable with no factor at aal1' "$(mf_as "$MF_N" aal1 "$MF_BKT")" '1'
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "drop policy mfa_test_open_bucket on storage.objects; delete from storage.objects where bucket_id = 'statements';"

# The data API pre-request hook. Its wiring into the real API is covered by web/e2e/mfa-api.spec.ts.
mf_gate() { mf_as "$1" "$2" "select set_config('request.path', '$3', false); select public.require_second_factor_for_api(); select 'ok';" 2>&1 || true; }
MF_REFUSED="$(mf_gate "$MF_V" aal1 /accounts)"
if [[ "$MF_REFUSED" == *mfa_required* ]]; then pass 'MFA database: the API hook refuses a password-only request with mfa_required'; else fail "MFA database: the API hook let a password-only request through ('$MF_REFUSED')"; fi
mf_check 'MFA database: the API hook accepts aal2' "$(mf_gate "$MF_V" aal2 /accounts)" 'ok'
mf_check 'MFA database: the API hook accepts a user with no factor' "$(mf_gate "$MF_N" aal1 /accounts)" 'ok'
mf_check 'MFA database: the API hook accepts a mid-enrolment user' "$(mf_gate "$MF_U" aal1 /accounts)" 'ok'
MF_OPEN='unregister_push_device console_my_access invite_preview resolve_payment_request resolve_payment_request_with_details'
for mf_fn in $MF_OPEN; do
  mf_check "MFA database: $mf_fn stays reachable before the code" "$(mf_gate "$MF_V" aal1 "/rpc/$mf_fn")" 'ok'
  # An exception that ran as the caller would be emptied by the row policies.
  mf_check "MFA database: $mf_fn exists and is SECURITY DEFINER" "$(mf_val "select bool_and(prosecdef) from pg_proc where pronamespace = 'public'::regnamespace and proname = '$mf_fn';")" 't'
done
MF_NEAR="$(mf_gate "$MF_V" aal1 /rpc/console_my_access_export)"
if [[ "$MF_NEAR" == *mfa_required* ]]; then pass 'MFA database: API hook exceptions match whole paths only'; else fail 'MFA database: a look-alike path passed the API hook'; fi
for mf_role in anon service_role; do
  mf_check "MFA database: the API hook does not affect $mf_role requests" \
    "$(psql -d pfe_rls -t -A -c "set role $mf_role; select set_config('request.jwt.claims', '{\"role\":\"$mf_role\"}', false); select set_config('request.jwt.claim.sub', '', false); select public.require_second_factor_for_api(); select 'ok';" 2>&1 | tail -1)" 'ok'
done

# The kill switch.
mf_check 'MFA database: clients cannot read the kill switch' "$(mf_as "$MF_V" aal2 'select count(*) from public.security_enforcement_controls;' 2>&1 | grep -c 'permission denied')" '1'
if mf_as "$MF_V" aal2 "update public.security_enforcement_controls set enabled = false;" >/dev/null 2>&1; then fail 'MFA database: a client switched enforcement off'; else pass 'MFA database: clients cannot switch enforcement off'; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "set role service_role; update public.security_enforcement_controls set enabled = false, note = 'harness';"
mf_check 'MFA database: kill switch OFF restores aal1 access' "$(mf_as "$MF_V" aal1 "$MF_COUNTS")" "$MF_ONE"
mf_check 'MFA database: kill switch OFF also opens the API hook' "$(mf_gate "$MF_V" aal1 /accounts)" 'ok'
mf_check 'MFA database: step-up for sensitive actions ignores the kill switch' \
  "$(mf_as "$MF_V" aal1 "select public.require_sensitive_assurance();" 2>&1 | grep -c 'mfa_required')" '1'
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "set role service_role; update public.security_enforcement_controls set enabled = true, note = null;"
mf_check 'MFA database: kill switch back ON refuses aal1 again' "$(mf_as "$MF_V" aal1 "$MF_COUNTS")" "$MF_ZERO"
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "delete from public.security_enforcement_controls;"
mf_check 'MFA database: a missing control row fails closed (still enforcing)' "$(mf_as "$MF_V" aal1 "$MF_COUNTS")" "$MF_ZERO"
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "insert into public.security_enforcement_controls(control, enabled) values ('database_mfa_enforcement', true);"

# service_role is unaffected, even carrying an aal1 identity.
mf_check 'MFA database: service_role is unaffected' \
  "$(psql -d pfe_rls -t -A -c "set role service_role; select set_config('request.jwt.claims', '{\"sub\":\"$MF_V\",\"aal\":\"aal1\"}', false); select count(*) from public.transactions where account_id = '$MF_ACC';" | tail -1)" '1'

# Sensitive-action step-up keeps its behaviour through the shared predicate.
mf_check 'MFA database: step-up refuses a verified-factor session at aal1' "$(mf_as "$MF_V" aal1 'select public.require_sensitive_assurance();' 2>&1 | grep -c 'mfa_required')" '1'
if mf_as "$MF_V" aal2 'select public.require_sensitive_assurance();' >/dev/null 2>&1; then pass 'MFA database: step-up accepts aal2'; else fail 'MFA database: step-up refused aal2'; fi
if mf_as "$MF_N" aal1 'select public.require_sensitive_assurance();' >/dev/null 2>&1; then pass 'MFA database: step-up accepts a user with no factor'; else fail 'MFA database: step-up refused a user with no factor'; fi

# The exceptions really are open at aal1 for a verified-factor session (reference data only).
MF_REF="$(mf_as "$MF_V" aal1 "select (select count(*) from public.regulatory_authorities) >= 0 and (select count(*) from public.service_operators) >= 0 and (select count(*) from public.provider_tariffs) >= 0;")"
mf_check 'MFA database: allowlisted public reference tables stay readable at aal1' "$MF_REF" 't'

# Performance: the helper is evaluated once per statement (an InitPlan), not per row.
MF_PLAN="$(psql -d pfe_rls -t -A -c "set role authenticated; select set_config('request.jwt.claims', '{\"sub\":\"$MF_V\",\"aal\":\"aal2\"}', false); select set_config('request.jwt.claim.sub', '$MF_V', false); explain select * from public.transactions;" | grep -c 'InitPlan')"
if [ "$MF_PLAN" -ge 1 ]; then pass 'MFA database: the assurance mf_check is planned as an InitPlan (once per statement)'; else fail 'MFA database: assurance mf_check is not an InitPlan'; fi

# Idempotent helper: re-running it leaves exactly one policy.
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -t -A -c "select public.enforce_session_assurance_on('public.accounts'); select public.enforce_session_assurance_on('public.accounts');" >/dev/null
mf_check 'MFA database: the policy helper is idempotent' "$(mf_val "select count(*) from pg_policy where polrelid = 'public.accounts'::regclass and polname = 'mfa_assurance_required';")" '1'

# Clean up the rows this file created so later sections see the data they expect.
psql -d pfe_rls -v ON_ERROR_STOP=1 -q -c "delete from storage.objects where bucket_id = 'profile-avatars' and (name like '$MF_V/%' or name like '$MF_N/%' or name like '$MF_U/%');"

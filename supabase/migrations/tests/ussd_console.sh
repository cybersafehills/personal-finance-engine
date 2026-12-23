# Sourced by run_migration_tests.sh on disposable pfe_rls only, after
# phone_numbers.sh. Covers 20270415000000_console_ussd_codes.sql.
echo '=== USSD codes in the platform console ==='

uc_q() { psql -d pfe_rls -t -A -q -v ON_ERROR_STOP=1 -c "$1"; }
uc_check() { if [ "$2" = "$3" ]; then pass "USSD console: $1"; else fail "USSD console: $1 (got '$2', expected '$3')"; fi; }
uc_user() { uc_q "insert into auth.users (email) values ('$1') returning id;" | head -1; }
uc_as() { as_user_aal "$1" aal2 "$2" 2>"$ARTIFACT_DIR/uc.err"; }
# uc_refused NAME USER SQL EXPECTED_ERROR
uc_refused() {
  local out
  out="$(uc_as "$2" "$3" 2>&1 || true)"
  if grep -qF -- "$4" "$ARTIFACT_DIR/uc.err"; then pass "USSD console: $1"; else fail "USSD console: $1 (got '$out', expected '$4')"; fi
}

UC_OWNER="$(uc_user uc-owner@example.com)"; UC_ADMIN="$(uc_user uc-admin@example.com)"
UC_AGENT="$(uc_user uc-agent@example.com)"; UC_PERSON="$(uc_user uc-person@example.com)"
uc_q "insert into public.console_staff (user_id, role, status) values ('$UC_OWNER','platform_owner','active'),('$UC_ADMIN','platform_admin','active'),('$UC_AGENT','support_agent','active');"

# --- Who may do what --------------------------------------------------------
uc_refused 'someone who is not staff cannot read the list' "$UC_PERSON" "select public.console_ussd_directory();" 'not_authorized'
if as_user_aal "$UC_OWNER" aal1 "select public.console_ussd_directory();" >/dev/null 2>&1; then fail 'USSD console: opened without two-step sign-in'; else pass 'USSD console: two-step sign-in is required'; fi
uc_check 'support can read the list' "$(uc_as "$UC_AGENT" "select jsonb_array_length(public.console_ussd_directory()->'codes') > 0;")" 't'
uc_refused 'support cannot add a provider' "$UC_AGENT" "select public.console_ussd_provider_save(null,'uc-x','UC X','bank','{}');" 'not_authorized'

UC_BANK="$(uc_as "$UC_ADMIN" "select public.console_ussd_provider_save(null,'uc-bank','UC Bank','bank','{mtn,airtel}');")"
uc_refused 'the same provider cannot be added twice' "$UC_ADMIN" "select public.console_ussd_provider_save(null,'uc-bank-2','uc bank','bank','{}');" 'provider_exists'
uc_refused 'an admin cannot rename a provider phones already show' "$UC_ADMIN" "select public.console_ussd_provider_save('$UC_BANK','uc-bank','Other','bank','{}');" 'not_authorized'

# --- Adding a code ----------------------------------------------------------
uc_save() { echo "select public.console_ussd_code_save('$1'::jsonb, ${2:-false});"; }
# uc_edit CONFIRMED FIELDS: a change to $UC_CODE (its own function because bash 3.2 mangles nested JSON quotes).
uc_edit() { local json="{\"id\":\"$UC_CODE\",$2}"; uc_save "$json" "$1"; }
uc_new() { echo "{\"provider_id\":\"$UC_BANK\",\"slug\":\"$1\",\"category\":\"banking\",\"display_name_en\":\"$1\",\"ussd_template\":\"$2\",\"supported_networks\":[\"mtn\"]${3:-}}"; }
UC_AMOUNT=',"parameters":[{"key":"amount","label_en":"Amount","kind":"amount"}]'
UC_CODE="$(uc_as "$UC_ADMIN" "$(uc_save "$(uc_new uc-balance '*777*1#')")")"
uc_check 'a new code is a draft' "$(uc_q "select state || '/' || version from public.service_codes where id = '$UC_CODE';")" 'draft/1'
uc_seen() { as_user "$UC_PERSON" "select count(*) from public.service_codes where id = '$1';"; }
uc_check 'people cannot see a draft' "$(uc_seen "$UC_CODE")" '0'
uc_refused 'the same reference cannot be used twice' "$UC_ADMIN" "$(uc_save "$(uc_new uc-balance '*777*2#')")" 'code_exists'
uc_refused 'an admin cannot publish' "$UC_ADMIN" "select public.console_ussd_codes_action('{$UC_CODE}','publish',true);" 'not_authorized'
uc_refused 'publishing needs the check confirmed' "$UC_OWNER" "select public.console_ussd_codes_action('{$UC_CODE}','publish');" 'check_required'
uc_check 'the owner publishes it' "$(uc_as "$UC_OWNER" "select public.console_ussd_codes_action('{$UC_CODE}','publish',true);")" '1'
uc_check 'people see it at once' "$(uc_seen "$UC_CODE")" '1'
uc_check 'it records who checked it' "$(uc_q "select verified_by = '$UC_OWNER' and verified_at is not null from public.service_codes where id = '$UC_CODE';")" 't'

# --- Changing a live code ---------------------------------------------------
uc_refused 'an admin cannot change a live code' "$UC_ADMIN" "$(uc_edit true '"ussd_template":"*777*9#"')" 'live_code_locked'
uc_refused 'the owner must confirm a change to a live code' "$UC_OWNER" "$(uc_edit false '"ussd_template":"*777*9#"')" 'check_required'
uc_refused 'a stale form cannot overwrite newer work' "$UC_OWNER" "$(uc_edit true '"expected_version":1,"ussd_template":"*777*9#"')" 'changed_elsewhere'
uc_refused 'a live code cannot be broken by an edit' "$UC_OWNER" "$(uc_edit true '"ussd_template":"*777*{amount}#"')" 'fields_mismatch'
uc_as "$UC_OWNER" "$(uc_edit true '"ussd_template":"*777*9#","supported_networks":[]')" >/dev/null
uc_check 'the change is live and networks can be cleared' "$(as_user "$UC_PERSON" "select ussd_template || cardinality(supported_networks) from public.service_codes where id = '$UC_CODE';")" '*777*9#0'
uc_as "$UC_OWNER" "select public.console_ussd_codes_action('{$UC_CODE}','pause');" >/dev/null
uc_check 'a paused code disappears' "$(uc_seen "$UC_CODE")" '0'
uc_as "$UC_OWNER" "select public.console_ussd_codes_action('{$UC_CODE}','publish',true);" >/dev/null
uc_check 'and comes back when published again' "$(uc_seen "$UC_CODE")" '1'
uc_check 'every step is in the history and the audit trail' "$(uc_q "select (select count(*) from public.service_code_versions where service_code_id = '$UC_CODE') || '/' || (select count(*) from public.service_directory_audit_events where service_code_id = '$UC_CODE');")" '6/6'

# --- What may never reach a phone -------------------------------------------
# uc_bad NAME SLUG TEMPLATE EXTRA ERROR
uc_bad() {
  local id; id="$(uc_as "$UC_OWNER" "$(uc_save "$(uc_new "$2" "$3" "$4")")")"
  uc_refused "$1" "$UC_OWNER" "select public.console_ussd_codes_action('{$id}','publish',true);" "$5"
}
uc_bad 'a call-forwarding code is refused' uc-forward '*21*{phone}#' ',"parameters":[{"key":"phone","label_en":"Phone","kind":"phone"}]' 'blocked_code'
uc_bad 'a phone number written into a code is refused' uc-fixed '*182*1*1*0788123456*{amount}#' "$UC_AMOUNT" 'number_in_code'
uc_bad 'a code that asks for a PIN is refused' uc-pin '*777*{code}#' ',"parameters":[{"key":"code","label_en":"Your PIN","kind":"text"}]' 'secret_field'
uc_bad 'a field the code does not use is refused' uc-extra '*777*3#' "$UC_AMOUNT" 'fields_mismatch'
uc_bad 'a second live send-money code is refused' uc-send '*777*4*{amount}#' "$UC_AMOUNT,\"intent\":\"send_money\"" 'payment_code_exists'
UC_NET=',"intent":"pay_internet_postpaid","parameters":[{"key":"account","label_en":"Internet number","kind":"account_reference"},{"key":"amount","label_en":"Amount","kind":"amount","position":1}]'
uc_bad 'a bill code must say where the customer number goes' uc-bill-0 '*777*6*{amount}#' "$UC_AMOUNT,\"intent\":\"pay_water\"" 'bill_number_required'
uc_bad 'a bill code with a field the app cannot fill in is refused' uc-bill-3 '*777*6*{account}*{month}#' ',"intent":"pay_water","parameters":[{"key":"account","label_en":"Number","kind":"account_reference"},{"key":"month","label_en":"Month","kind":"text","position":1}]' 'bill_fields_only'
uc_bad 'a bill code that uses a field twice is refused' uc-bill-4 '*777*6*{account}*{account}#' ',"intent":"pay_water","parameters":[{"key":"account","label_en":"Number","kind":"account_reference"}]' 'bill_fields_only'
uc_as "$UC_OWNER" "$(uc_save "$(uc_new uc-tv '*777*6*{account}#' ',"intent":"pay_tv","parameters":[{"key":"account","label_en":"Number","kind":"account_reference"}]')")" >/dev/null
uc_q "update public.service_codes set provider_id = (select id from public.service_providers where slug = 'mtn-rwanda') where slug = 'uc-tv';" >/dev/null
uc_refused 'a TV code filed under a mobile network is refused' "$UC_OWNER" "select public.console_ussd_codes_action(array['$(uc_q "select id from public.service_codes where slug = 'uc-tv';")']::uuid[],'publish',true);" 'biller_required'
UC_BILL="$(uc_as "$UC_OWNER" "$(uc_save "$(uc_new uc-bill-1 '*777*7*{account}*{amount}#' "$UC_NET")")")"
uc_check 'a postpaid internet code goes live' "$(uc_as "$UC_OWNER" "select public.console_ussd_codes_action(array['$UC_BILL']::uuid[],'publish',true);")" '1'
uc_check 'and people can find it by purpose, provider and network' "$(as_user "$UC_PERSON" "select ussd_template from public.service_codes where intent = 'pay_internet_postpaid' and provider_id = '$UC_BANK' and supported_networks @> '{mtn}';")" '*777*7*{account}*{amount}#'
uc_bad 'a second live code for the same bill is refused' uc-bill-2 '*777*8*{account}*{amount}#' "$UC_NET" 'payment_code_exists'
UC_HELD="$(uc_q "select id from public.service_codes where slug = 'mtn-electricity';")"
uc_refused 'the held electricity code cannot be released here' "$UC_OWNER" "select public.console_ussd_codes_action('{$UC_HELD}','publish',true);" 'held_code'
UC_GOOD="$(uc_as "$UC_OWNER" "$(uc_save "$(uc_new uc-good '*777*5#')")")"
UC_BAD="$(uc_q "select id from public.service_codes where slug = 'uc-extra';")"
uc_as "$UC_OWNER" "select public.console_ussd_codes_action(array['$UC_GOOD','$UC_BAD']::uuid[],'publish',true);" >/dev/null 2>&1 || true
uc_check 'one bad code stops the whole selection' "$(uc_q "select state from public.service_codes where id = '$UC_GOOD';")" 'draft'

# --- Many at once -----------------------------------------------------------
uc_rows() { echo "select public.console_ussd_import((select jsonb_agg(jsonb_build_object('slug','uc-bulk-'||n,'display_name_en','Bulk '||n,'ussd_template','*778*'||n||'#','category','banking','provider','UC New Bank','provider_slug','uc-new-bank','provider_kind','bank','supported_networks',jsonb_build_array('mtn'))) from generate_series(1,$1) n)${2:-});"; }
uc_check '300 codes and their new bank go in together' "$(uc_as "$UC_OWNER" "$(uc_rows 300 ', true, true')")" '{"added": 300, "changed": 0}'
uc_check 'people see all 300' "$(as_user "$UC_PERSON" "select count(*) from public.service_codes where slug like 'uc-bulk-%';")" '300'
uc_check 'importing again changes them, never doubles them' "$(uc_as "$UC_OWNER" "$(uc_rows 300 ', true, true')")" '{"added": 0, "changed": 300}'
uc_refused 'an admin import cannot touch live codes' "$UC_ADMIN" "$(uc_rows 1)" 'row 1: live_code_locked'
uc_refused 'an admin import cannot publish' "$UC_ADMIN" "$(uc_rows 1 ', true, true')" 'not_authorized'
UC_BADROW="select public.console_ussd_import('[{\"slug\":\"uc-row-1\",\"display_name_en\":\"Row 1\",\"ussd_template\":\"*779*1#\",\"category\":\"banking\",\"provider\":\"uc-bank\"},{\"slug\":\"uc-row-2\",\"display_name_en\":\"Row 2\",\"ussd_template\":\"*779*2#\",\"category\":\"banking\",\"provider\":\"Nobody\"}]'::jsonb);"
uc_refused 'a bad row is named' "$UC_ADMIN" "$UC_BADROW" 'row 2: unknown_provider'
uc_check 'and nothing from that list is kept' "$(uc_q "select count(*) from public.service_codes where slug like 'uc-row-%';")" '0'
uc_as "$UC_OWNER" "select public.console_ussd_provider_save((select id from public.service_providers where slug='uc-new-bank'),'uc-new-bank','UC New Bank','bank','{mtn}',false);" >/dev/null
uc_check 'hiding a provider hides its codes' "$(as_user "$UC_PERSON" "select count(*) from public.service_codes where slug like 'uc-bulk-%';")" '0'
uc_check 'the console shows the code with its history' "$(uc_as "$UC_AGENT" "select (public.console_ussd_code('$UC_CODE')->>'provider') || jsonb_array_length(public.console_ussd_code('$UC_CODE')->'history');")" 'uc-bank6'

# Phones download the list again only when one of these dates moves.
uc_at="$(uc_q "select updated_at from public.service_codes where id = '$UC_CODE';")"
uc_as "$UC_OWNER" "$(uc_edit true '"steps":[{"position":0,"instruction_en":"Dial it."}]')" >/dev/null
uc_check 'changing only the steps tells phones to sync' "$(uc_q "select updated_at > '$uc_at' from public.service_codes where id = '$UC_CODE';")" 't'
uc_pid="$(uc_q "select id from public.service_providers where slug = 'uc-new-bank';")"
uc_at="$(uc_q "select updated_at from public.service_providers where slug = 'uc-new-bank';")"
uc_as "$UC_OWNER" "select public.console_ussd_provider_save('$uc_pid','uc-new-bank','UC Renamed Bank','bank','{mtn}',false);" >/dev/null
uc_check 'renaming a provider tells phones to sync' "$(uc_q "select updated_at > '$uc_at' from public.service_providers where slug = 'uc-new-bank';")" 't'

# --- The shared write path is not a way round the guards ---------------------
for UC_FN in "service_code_write('{}'::jsonb)" "service_code_change_state('$UC_CODE','archived',null)" "service_code_assert_publishable('$UC_CODE')" "console_ussd_write('{}'::jsonb,true,true)" "console_ussd_apply('$UC_CODE','remove',null)" "console_ussd_can_publish('platform_owner')"; do
  uc_refused "nobody can call ${UC_FN%%(*} directly" "$UC_OWNER" "select public.$UC_FN;" 'permission denied'
done
rm -f "$ARTIFACT_DIR/uc.err"

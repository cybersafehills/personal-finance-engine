# Sourced by run_migration_tests.sh on disposable pfe_rls only, after
# ussd_console.sh. Covers 20270419000000_console_app_content.sql.
echo '=== App content in the platform console ==='

ac_q() { psql -d pfe_rls -t -A -q -v ON_ERROR_STOP=1 -c "$1"; }
ac_check() { if [ "$2" = "$3" ]; then pass "App content: $1"; else fail "App content: $1 (got '$2', expected '$3')"; fi; }
ac_user() { ac_q "insert into auth.users (email) values ('$1') returning id;" | head -1; }
ac_as() { as_user_aal "$1" aal2 "$2" 2>"$ARTIFACT_DIR/ac.err"; }
# ac_refused NAME USER SQL EXPECTED_ERROR
ac_refused() {
  local out
  out="$(ac_as "$2" "$3" 2>&1 || true)"
  if grep -qF -- "$4" "$ARTIFACT_DIR/ac.err"; then pass "App content: $1"; else fail "App content: $1 (got '$out', expected '$4')"; fi
}
AC_OWNER="$(ac_user ac-owner@example.com)"; AC_ADMIN="$(ac_user ac-admin@example.com)"
AC_AGENT="$(ac_user ac-agent@example.com)"; AC_PERSON="$(ac_user ac-person@example.com)"
ac_q "insert into public.console_staff (user_id, role, status) values ('$AC_OWNER','platform_owner','active'),('$AC_ADMIN','platform_admin','active'),('$AC_AGENT','support_agent','active');"

# What a phone of an ordinary customer gets.
ac_phone() { as_user "$AC_PERSON" "select $1 from (select public.app_content() c) x;"; }
ac_seen() { as_user "$AC_PERSON" "select coalesce((select s->>'$2' from jsonb_array_elements(public.app_content()->'services') s where s->>'id' = '$1'), 'none');"; }
ac_check 'a customer gets the 35 services and the settings' "$(ac_phone "jsonb_array_length(c->'services') || '/' || (c->'settings'->>'irembo_bill_mtn')")" '35/*182*3*7*{bill}#'
AC_STAMP="$(ac_phone "c->>'stamp'")"
ac_check 'nothing is sent again when nothing changed' "$(as_user "$AC_PERSON" "select public.app_content('$AC_STAMP') - 'stamp';")" '{"unchanged": true}'
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role anon; select public.app_content();" >/dev/null 2>&1; then fail 'App content: readable without signing in'; else pass 'App content: signing in is required'; fi
if as_user "$AC_PERSON" "select count(*) from public.app_services;" >/dev/null 2>&1; then fail 'App content: customers can read drafts from the table'; else pass 'App content: the tables are closed to customers'; fi

# --- Who may do what --------------------------------------------------------
ac_refused 'a customer cannot open the console list' "$AC_PERSON" "select public.console_app_content();" 'not_authorized'
if as_user_aal "$AC_OWNER" aal1 "select public.console_app_content();" >/dev/null 2>&1; then fail 'App content: opened without two-step sign-in'; else pass 'App content: two-step sign-in is required'; fi
ac_check 'support can read' "$(ac_as "$AC_AGENT" "select jsonb_array_length(public.console_app_content()->'services');")" '35'

# ac_form FIELDS: a full, valid form with FIELDS (a JSON object) on top.
ac_form() { echo "('{\"name_en\":\"Test permit\",\"name_fr\":\"Permis test\",\"hint_en\":\"Have your ID.\",\"hint_fr\":\"Avec votre carte.\",\"provider\":\"RDB\",\"group_id\":\"land\",\"url\":\"https://rdb.rw/permit\"}'::jsonb || '$1'::jsonb)"; }
ac_save() { echo "select public.console_app_service_save($(ac_form "$1"), $2);"; }
# ac_edit VERSION FLAGS [FIELDS]: the form of $AC_ID (its own function because bash 3.2 mangles nested JSON quotes).
ac_edit() { local json="{\"id\":\"$AC_ID\",\"expected_version\":$1${3:+,$3}}"; ac_save "$json" "$2"; }
ac_refused 'support cannot add a service' "$AC_AGENT" "$(ac_save '{}' false)" 'not_authorized'
AC_ID="$(ac_as "$AC_ADMIN" "$(ac_save '{"fee":"2500"}' false)")"
ac_check 'an admin adds a draft, and phones do not see it' "$(ac_seen test_permit fee)" 'none'
ac_refused 'an admin cannot publish' "$AC_ADMIN" "$(ac_edit 1 'true, true')" 'not_authorized'
ac_refused 'publishing needs the check confirmed' "$AC_OWNER" "$(ac_edit 1 'true')" 'content_unchecked'
ac_as "$AC_OWNER" "$(ac_edit 1 'true, true' '"fee":"2500"')" >/dev/null
ac_check 'the owner publishes it and phones get it' "$(ac_seen test_permit fee)" '2500'
ac_check 'a new stamp tells phones to download' "$([ "$(ac_phone "c->>'stamp'")" != "$AC_STAMP" ] && echo t)" 't'
ac_check 'it shows the day it was checked' "$(ac_seen test_permit checked_on)" "$(ac_q "select (now() at time zone 'Africa/Kigali')::date;")"
ac_check 'the same name again gets its own reference' "$(ac_as "$AC_ADMIN" "$(ac_save '{}' false)" >/dev/null; ac_q "select count(*) from public.app_services where slug = 'test_permit_2';")" '1'

# --- Changing a live service ------------------------------------------------
ac_refused 'an admin cannot change a live service' "$AC_ADMIN" "$(ac_edit 2 'false, true')" 'content_locked'
ac_refused 'a stale form cannot overwrite newer work' "$AC_OWNER" "$(ac_edit 1 'true, true')" 'content_stale'
ac_as "$AC_OWNER" "$(ac_edit 2 'true, true' '"fee":"3000","menu_code":"*909#"')" >/dev/null
ac_check 'a new fee and code reach phones' "$(ac_seen test_permit fee)$(ac_seen test_permit menu)" '3000*909#'
ac_as "$AC_OWNER" "$(ac_edit 3 'true, true' '"fee":""')" >/dev/null
ac_check 'an empty fee means it varies' "$(ac_seen test_permit by)/$(ac_seen test_permit fee)" 'RDB/none'

# --- What may never reach a phone -------------------------------------------
ac_bad() { ac_refused "$1" "$AC_OWNER" "$(ac_save "$2" 'true, true')" "$3"; }
ac_bad 'a call-forwarding code is refused' '{"menu_code":"*21*123#"}' 'content_bad_code'
ac_bad 'a phone number inside a code is refused' '{"menu_code":"*182*1*0788123456#"}' 'content_bad_code'
ac_bad 'a service code that asks for something is refused' '{"menu_code":"*182*{pin}#"}' 'content_bad_code'
ac_bad 'a link that is not https is refused' '{"url":"http://irembo.gov.rw"}' 'content_bad_link'
ac_bad 'a script link is refused' '{"url":"javascript:alert(1)"}' 'content_bad_link'
ac_bad 'a disguised address is refused' '{"url":"https://irembo.gov.rw@evil.example/"}' 'content_bad_link'
ac_bad 'a missing French text is refused' '{"hint_fr":""}' 'content_missing'
ac_bad 'an unknown category is refused' '{"group_id":"nope"}' 'content_bad_category'
ac_bad 'a fee that is not a number is refused' '{"fee":"5 000"}' 'content_bad_fee'
ac_check 'and nothing from a refused form is kept' "$(ac_q "select count(*) from public.app_services where slug like 'test_permit%';")" '2'

# --- Hiding -----------------------------------------------------------------
ac_refused 'an admin cannot hide a service' "$AC_ADMIN" "select public.console_app_service_hide('$AC_ID','pause');" 'not_authorized'
ac_as "$AC_OWNER" "select public.console_app_service_hide('$AC_ID','pause');" >/dev/null
ac_check 'a paused service leaves phones' "$(ac_seen test_permit by)" 'none'
ac_as "$AC_OWNER" "$(ac_edit 5 'true, true')" >/dev/null
ac_check 'and comes back when published' "$(ac_seen test_permit by)" 'RDB'
ac_as "$AC_OWNER" "select public.console_app_service_hide('$AC_ID','remove','Closed');" >/dev/null
ac_refused 'a removed service cannot be changed' "$AC_OWNER" "$(ac_edit 7 'true, true')" 'content_removed'
ac_check 'every step is in the history' "$(ac_as "$AC_AGENT" "select jsonb_array_length(public.console_app_content('$AC_ID')->'history');")" '7'

# --- Codes, amounts and categories ------------------------------------------
ac_set() { echo "select public.console_app_settings_save((select public.console_app_content()->'settings'->'content') || '$1'::jsonb, $2, true);"; }
ac_refused 'an admin cannot change the payment codes' "$AC_ADMIN" "$(ac_set '{}' 1)" 'not_authorized'
ac_refused 'settings need the check confirmed' "$AC_OWNER" "select public.console_app_settings_save('{}'::jsonb, 1);" 'content_unchecked'
ac_as "$AC_OWNER" "$(ac_set '{"amounts":[1000,3000],"irembo_bill_mtn":"*182*9*{bill}#"}' 1)" >/dev/null
ac_check 'new amounts and a new bill code reach phones' "$(ac_phone "(c->'settings'->>'amounts') || (c->'settings'->>'irembo_bill_mtn')")" '[1000, 3000]*182*9*{bill}#'
ac_refused 'a stale settings form is refused' "$AC_OWNER" "$(ac_set '{}' 1)" 'content_stale'
ac_refused 'a bill code without the bill number is refused' "$AC_OWNER" "$(ac_set '{"irembo_bill_mtn":"*182*3*7#"}' 2)" 'content_bad_setting: irembo_bill_mtn'
ac_refused 'a code that uses the bill number twice is refused' "$AC_OWNER" "$(ac_set '{"irembo_bill_airtel":"*182*{bill}*{bill}#"}' 2)" 'content_bad_setting: irembo_bill_airtel'
ac_refused 'an eKash code that lost its amount is refused' "$AC_OWNER" "$(ac_set '{"ekash_code":"*182*1*2*{receiver}#"}' 2)" 'content_bad_setting: ekash_code'
ac_refused 'a missing value is refused' "$AC_OWNER" "$(ac_set '{"amounts":null}' 2)" 'content_bad_setting: amounts'
ac_refused 'a category in use cannot be dropped' "$AC_OWNER" "$(ac_set '{"groups":[{"id":"land","en":"Land","fr":"Terrain"}]}' 2)" 'content_category_used'

for AC_FN in "app_code_ok('*1#')" "app_service_assert_publishable('$AC_ID')" "app_settings_assert('{}'::jsonb)" "app_content_can_publish('platform_owner')" "app_service_keep_version('$AC_ID','x')"; do
  ac_refused "nobody can call ${AC_FN%%(*} directly" "$AC_OWNER" "select public.$AC_FN;" 'permission denied'
done
rm -f "$ARTIFACT_DIR/ac.err"

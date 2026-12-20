# Sourced by the disposable PG harness; never run against a linked project.
# Verified phone numbers, the main meter and the utility codes
# (20270328000000_phone_numbers_and_utility_codes.sql).
echo '=== Phone numbers and utility codes ==='

pn_user() { psql -d pfe_rls -t -A -q -c "insert into auth.users (email) values ('$1') returning id;" | head -1; }
PN_A="$(pn_user pn-a@example.com)"; PN_B="$(pn_user pn-b@example.com)"
pn_q() { psql -d pfe_rls -t -A -q -c "$1"; }
pn_as() { psql -d pfe_rls -v ON_ERROR_STOP=1 -t -A -q -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false); select set_config('request.jwt.claims', '{\"sub\":\"$1\",\"aal\":\"aal1\"}', false);" -c "$2" 2>/dev/null | tail -1; }
pn_check() { if [ "$2" = "$3" ]; then pass "Phone numbers: $1"; else fail "Phone numbers: $1 (got '$2', expected '$3')"; fi; }
pn_refused() { if pn_as "$2" "$3" >/dev/null; then fail "Phone numbers: $1 was allowed"; else pass "Phone numbers: $1 is refused"; fi; }
pn_start() { pn_q "select public.start_phone_verification('$1', '$2', '$3')->>'$4';"; }
pn_verify() { pn_q "select public.check_phone_verification('$1', '$2', '$3')->>'status';"; }
pn_age() { pn_q "update public.phone_verification_codes set created_at = created_at - interval '2 minutes' where user_id = '$1';" >/dev/null; }

PN_ID="$(pn_start "$PN_A" 250781234567 h1 id)"
pn_check 'a wrong code is counted' "$(pn_verify "$PN_A" "$PN_ID" nope)" 'wrong'
pn_check "another person cannot use the challenge" "$(pn_verify "$PN_B" "$PN_ID" h1)" 'expired'
pn_check 'the right code verifies' "$(pn_verify "$PN_A" "$PN_ID" h1)" 'verified'
pn_check 'the first number is primary' "$(pn_q "select is_primary from public.user_phone_numbers where user_id = '$PN_A' and msisdn = '250781234567';")" 't'
pn_check 'a code works once' "$(pn_verify "$PN_A" "$PN_ID" h1)" 'expired'
pn_check 'a verified number is not texted again' "$(pn_start "$PN_A" 250781234567 h status)" 'already_verified'
pn_check 'another number can be texted straight after verifying one' "$(pn_start "$PN_A" 250791112222 h status)" 'send'
pn_check 'sending again within a minute waits' "$(pn_start "$PN_A" 250791112222 h status)" 'wait'

pn_age "$PN_A"
PN_ID="$(pn_start "$PN_A" 250791112222 h2 id)"
for _ in 1 2 3 4 5; do pn_verify "$PN_A" "$PN_ID" nope >/dev/null; done
pn_check 'five wrong tries spend the code' "$(pn_verify "$PN_A" "$PN_ID" h2)" 'locked'

pn_age "$PN_A"
PN_ID="$(pn_start "$PN_A" 250791112222 h3 id)"
pn_check 'a second number verifies' "$(pn_verify "$PN_A" "$PN_ID" h3)" 'verified'
pn_check 'and is not primary' "$(pn_q "select count(*) from public.user_phone_numbers where user_id = '$PN_A' and is_primary and msisdn = '250781234567';")" '1'

pn_age "$PN_A"
pn_start "$PN_A" 250782223333 h status >/dev/null; pn_age "$PN_A"
pn_check 'a sixth code within the hour is refused' "$(pn_start "$PN_A" 250782223333 h status)" 'limit'

PN_SECOND="$(pn_q "select id from public.user_phone_numbers where user_id = '$PN_A' and msisdn = '250791112222';")"
pn_check 'a person reads their own numbers' "$(pn_as "$PN_A" "select count(*) from public.user_phone_numbers;")" '2'
pn_check "and nobody else's" "$(pn_as "$PN_B" "select count(*) from public.user_phone_numbers;")" '0'
pn_refused 'marking a number verified directly' "$PN_B" "insert into public.user_phone_numbers (user_id, msisdn) values ('$PN_B', '250780000000');"
pn_refused 'calling the code check from the data API' "$PN_B" "select public.check_phone_verification('$PN_B', gen_random_uuid(), 'x');"
pn_refused 'starting a code from the data API' "$PN_B" "select public.start_phone_verification('$PN_B', '250780000000', 'x');"
pn_refused 'reading the code table' "$PN_A" "select * from public.phone_verification_codes;"
pn_refused "taking another person's number as primary" "$PN_B" "select public.set_primary_phone_number('$PN_SECOND');"

pn_as "$PN_A" "select public.set_primary_phone_number('$PN_SECOND');" >/dev/null
pn_check 'the primary number can be switched' "$(pn_q "select msisdn from public.user_phone_numbers where user_id = '$PN_A' and is_primary;")" '250791112222'
pn_as "$PN_A" "select public.remove_phone_number('$PN_SECOND');" >/dev/null
pn_check 'removing it hands primary to the other' "$(pn_q "select msisdn from public.user_phone_numbers where user_id = '$PN_A' and is_primary;")" '250781234567'

pn_q "insert into public.account_deletion_requests (user_id, scheduled_for) values ('$PN_A', now());" >/dev/null
pn_q "select public.execute_account_deletion('$PN_A');" >/dev/null
pn_check 'erasing the account removes numbers and codes' "$(pn_q "select (select count(*) from public.user_phone_numbers where user_id = '$PN_A') + (select count(*) from public.phone_verification_codes where user_id = '$PN_A');")" '0'

PN_WS="$(pn_q "select workspace_id from public.workspace_memberships where user_id = '$PN_B' limit 1;")"
pn_meter() { pn_as "$PN_B" "select public.save_meter('$PN_WS', '$1', '$2', $3);"; }
pn_main() { pn_q "select coalesce(string_agg(account_reference, ','), 'none') from public.trusted_recipients where workspace_id = '$PN_WS' and kind = 'meter' and is_default;"; }
pn_meter 04111111111 Home false >/dev/null
pn_check 'the first meter becomes the main one' "$(pn_main)" '04111111111'
pn_meter 04222222222 Shop false >/dev/null
pn_check 'a second meter leaves it' "$(pn_main)" '04111111111'
pn_meter 04222222222 '' true >/dev/null
pn_check 'the main meter can be moved' "$(pn_main)" '04222222222'
pn_refused 'a meter number with a star' "$PN_B" "select public.save_meter('$PN_WS', '12345*1', null, false);"
PN_C="$(pn_user pn-c@example.com)"
pn_refused "saving a meter into another person's Space" "$PN_C" "select public.save_meter('$PN_WS', '04333333333', null, true);"

pn_code() { pn_q "select ussd_template from public.service_codes where slug = '$1' and state = 'published';"; }
pn_check 'airtime for yourself' "$(pn_code mtn-airtime-self)" '*182*2*1*1*1*{amount}#'
pn_check 'airtime for someone else' "$(pn_code mtn-airtime-other)" '*182*2*1*1*2*{amount}*{phone}#'
pn_check 'electricity' "$(pn_code mtn-electricity)" '*720*1*{meter}*{amount}#'

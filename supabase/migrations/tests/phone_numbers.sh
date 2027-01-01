# Sourced by the disposable PG harness; never run against a linked project.
echo '=== Phone numbers, SMS readiness, and utility codes ==='
pn_user() { psql -d pfe_rls -t -A -q -c "insert into auth.users (email) values ('$1') returning id;" | head -1; }
PN_A="$(pn_user pn-a@example.com)"; PN_B="$(pn_user pn-b@example.com)"
pn_q() { psql -d pfe_rls -v ON_ERROR_STOP=1 -t -A -q -c "$1"; }
pn_service() { psql -d pfe_rls -v ON_ERROR_STOP=1 -t -A -q -c "set role service_role;" -c "$1"; }
pn_as() { psql -d pfe_rls -v ON_ERROR_STOP=1 -t -A -q -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false); select set_config('request.jwt.claims', '{\"sub\":\"$1\",\"aal\":\"aal1\"}', false);" -c "$2" 2>/dev/null | tail -1; }
pn_check() { if [ "$2" = "$3" ]; then pass "Phone numbers: $1"; else fail "Phone numbers: $1 (got '$2', expected '$3')"; fi; }
pn_refused() { if pn_as "$2" "$3" >/dev/null; then fail "Phone numbers: $1 was allowed"; else pass "Phone numbers: $1 is refused"; fi; }
pn_reserve() { pn_service "select public.reserve_phone_sms('$1','$2','$3',repeat('a',64),'$2','$3','test-network')->>'status';"; }
pn_ready() { pn_service "select public.claim_phone_sms('$1'); select public.finish_phone_sms('$1','accepted','sms-$1',10);" >/dev/null; }
pn_confirm() { pn_service "select public.confirm_phone_sms('$1','$2',$3,$4,'$1','$5','test-network')->>'status';"; }
pn_age() { pn_q "update public.phone_sms_operations set created_at=created_at-interval '61 seconds', dispatched_at=dispatched_at-interval '61 seconds';" >/dev/null; }
pn_id() { pn_q 'select gen_random_uuid();'; }
PN_ID="$(pn_id)"
pn_check 'default control is off' "$(pn_reserve "$PN_ID" "$PN_A" 250781234567)" disabled
pn_q "update public.phone_sms_control set enabled=true,max_charge_minor=10,daily_cap_minor=1000;" >/dev/null
pn_check 'reserve a code' "$(pn_reserve "$PN_ID" "$PN_A" 250781234567)" reserved_new
pn_check 'same operation is recovered' "$(pn_reserve "$PN_ID" "$PN_A" 250781234567)" reserved
pn_check 'claim exactly once' "$(pn_service "select public.claim_phone_sms('$PN_ID');")" t
pn_check 'cannot claim a second time' "$(pn_service "select public.claim_phone_sms('$PN_ID');")" f
pn_q "select public.finish_phone_sms('$PN_ID','accepted','sms-first',10);" >/dev/null
pn_check 'wrong code' "$(pn_confirm "$PN_A" "$PN_ID" false true 250781234567)" wrong
pn_check 'other account cannot confirm' "$(pn_confirm "$PN_B" "$PN_ID" true true 250781234567)" expired
pn_check 'stale sign-in cannot assign first primary' "$(pn_confirm "$PN_A" "$PN_ID" true false 250781234567)" reauth
pn_check 'correct code verifies' "$(pn_confirm "$PN_A" "$PN_ID" true true 250781234567)" verified
pn_check 'code works once' "$(pn_confirm "$PN_A" "$PN_ID" true true 250781234567)" expired
pn_check 'another request during cooldown waits' "$(pn_reserve "$(pn_id)" "$PN_A" 250791112222)" wait
pn_age
PN_OLD="$(pn_id)"; pn_reserve "$PN_OLD" "$PN_A" 250791112222 >/dev/null; pn_ready "$PN_OLD"; pn_age
PN_NEW="$(pn_id)"; pn_reserve "$PN_NEW" "$PN_A" 250791112222 >/dev/null; pn_ready "$PN_NEW"
pn_check 'resend invalidates old challenge' "$(pn_confirm "$PN_A" "$PN_OLD" true true 250791112222)" expired
for _ in 1 2 3 4 5; do pn_confirm "$PN_A" "$PN_NEW" false true 250791112222 >/dev/null; done
pn_check 'five attempts lock the challenge' "$(pn_confirm "$PN_A" "$PN_NEW" true true 250791112222)" locked
pn_age
PN_SECOND="$(pn_id)"; pn_reserve "$PN_SECOND" "$PN_A" 250791112222 >/dev/null; pn_ready "$PN_SECOND"
pn_check 'second number verifies' "$(pn_confirm "$PN_A" "$PN_SECOND" true true 250791112222)" verified
PN_SECOND_ROW="$(pn_q "select id from public.user_phone_numbers where user_id='$PN_A' and msisdn='250791112222';")"
pn_check 'own rows only' "$(pn_as "$PN_B" "select count(*) from public.user_phone_numbers;")" 0
pn_refused 'direct authenticated insert' "$PN_B" "insert into public.user_phone_numbers(user_id,msisdn) values('$PN_B','250781111111');"
pn_refused 'direct reserve RPC' "$PN_B" "select public.reserve_phone_sms(gen_random_uuid(),'$PN_B','250781111111',repeat('a',64),'u','n','ip');"
pn_refused 'direct confirm RPC' "$PN_B" "select public.confirm_phone_sms('$PN_B',gen_random_uuid(),true,true,'u','n','ip');"
pn_refused 'read challenges' "$PN_A" 'select * from public.phone_verification_codes;'
pn_refused 'legacy primary RPC' "$PN_A" "select public.set_primary_phone_number('$PN_SECOND_ROW');"
pn_check 'stale sign-in cannot change primary' "$(pn_service "select public.change_verified_phone('$PN_A','$PN_SECOND_ROW','primary',false);")" reauth
pn_check 'fresh sign-in changes primary' "$(pn_service "select public.change_verified_phone('$PN_A','$PN_SECOND_ROW','primary',true);")" ok
pn_age
PN_RECYCLE="$(pn_id)"; pn_reserve "$PN_RECYCLE" "$PN_B" 250791112222 >/dev/null; pn_ready "$PN_RECYCLE"
pn_check 'recycled number verifies without conflict' "$(pn_confirm "$PN_B" "$PN_RECYCLE" true true 250791112222)" verified
pn_check 'previous owner has no primary' "$(pn_q "select count(*) from public.user_phone_numbers where user_id='$PN_A' and is_primary;")" 0
pn_check 'only current association remains' "$(pn_q "select count(*) from public.user_phone_numbers where msisdn='250791112222';")" 1
pn_check 'security notice queued' "$(pn_q "select count(*) from public.mfa_security_notices where user_id='$PN_A' and kind='phone_association_changed';")" 1
pn_age
PN_FAIL="$(pn_id)"; pn_reserve "$PN_FAIL" "$PN_A" 250782223333 >/dev/null
pn_q "select public.claim_phone_sms('$PN_FAIL'); select public.finish_phone_sms('$PN_FAIL','not_sent',null,null);" >/dev/null
pn_check 'definite refusal releases spend' "$(pn_q "select actual_charge from public.phone_sms_operations where id='$PN_FAIL';")" 0
pn_check 'failed code cannot confirm' "$(pn_confirm "$PN_A" "$PN_FAIL" true true 250782223333)" expired
pn_q "select public.record_phone_sms_receipt('sms-first','DELIVRD',now());" >/dev/null
pn_check 'delivery correlates to operation' "$(pn_q "select delivery from public.phone_sms_operations where provider_id='sms-first';")" DELIVRD
# Real independent database connections race the last budget slot.
PN_RACE_A="$(pn_user pn-race-a@example.com)"; PN_RACE_B="$(pn_user pn-race-b@example.com)"
PN_RACE_ID_A="$(pn_id)"; PN_RACE_ID_B="$(pn_id)"
# Count only what reserve_phone_sms counts: today in Kigali, plus unsettled sends.
# pn_age moves rows into the past, so just after Kigali midnight some are yesterday's.
pn_q "update public.phone_sms_control set daily_cap_minor=(select coalesce(sum(coalesce(actual_charge,maximum_charge)),0)+10 from public.phone_sms_operations where created_at >= date_trunc('day', now() at time zone 'Africa/Kigali') at time zone 'Africa/Kigali' or state in ('reserved','dispatching','unknown') or (state='accepted' and actual_charge is null));" >/dev/null
PN_RACE_DIR="$(mktemp -d)"
pn_reserve "$PN_RACE_ID_A" "$PN_RACE_A" 250783333333 > "$PN_RACE_DIR/a" & PN_PID_A=$!
pn_reserve "$PN_RACE_ID_B" "$PN_RACE_B" 250784444444 > "$PN_RACE_DIR/b" & PN_PID_B=$!
wait "$PN_PID_A"; wait "$PN_PID_B"
pn_check 'only one concurrent reservation wins the last budget slot' "$(cat "$PN_RACE_DIR/a" "$PN_RACE_DIR/b" | sort | paste -sd ',' -)" 'limit,reserved_new'
rm -r "$PN_RACE_DIR"
pn_q "update public.phone_sms_control set daily_cap_minor=1;" >/dev/null
pn_age
pn_check 'budget blocks another send' "$(pn_reserve "$(pn_id)" "$PN_B" 250783333333)" limit
pn_q "update public.phone_sms_control set enabled=false;" >/dev/null
pn_check 'runtime off blocks new work' "$(pn_reserve "$(pn_id)" "$PN_B" 250783333333)" disabled
pn_q "insert into public.account_deletion_requests(user_id,scheduled_for) values('$PN_A',now()); select public.execute_account_deletion('$PN_A');" >/dev/null
pn_check 'account deletion erases numbers and challenges' "$(pn_q "select (select count(*) from public.user_phone_numbers where user_id='$PN_A')+(select count(*) from public.phone_verification_codes where user_id='$PN_A');")" 0
pn_check 'quota survives account deletion' "$(pn_q "select (count(*)>0)::text from public.phone_sms_operations where user_key='$PN_A';")" true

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

# Utility ID numbers live beside the meters (20270416000000).
pn_bill_sql() { printf '%s' "insert into public.trusted_recipients (workspace_id, created_by, display_name, kind, account_reference, bill_service, bill_provider) values ('$PN_WS', '$1', 'Home', 'biller', '$2', '$3', '$4') returning account_reference;"; }
pn_bill() { pn_as "$1" "$(pn_bill_sql "$@")"; }
pn_check 'a water number is saved' "$(pn_bill "$PN_B" 1234567 pay_water wasac)" 1234567
pn_check 'the same number at another company is separate' "$(pn_bill "$PN_B" 1234567 pay_tv startimes-rwanda)" 1234567
pn_refused 'the same number twice at one company' "$PN_B" "$(pn_bill_sql "$PN_B" 1234567 pay_water wasac)"
pn_refused "saving a utility number into another person's Space" "$PN_C" "$(pn_bill_sql "$PN_C" 7654321 pay_water wasac)"
pn_check 'another person cannot read the numbers' "$(pn_as "$PN_C" "select count(*) from public.trusted_recipients where workspace_id = '$PN_WS';")" 0
pn_check 'a meter remembers its usual amount' "$(pn_as "$PN_B" "update public.trusted_recipients set usual_amount = 5000 where workspace_id = '$PN_WS' and account_reference = '04111111111' returning usual_amount;")" 5000
pn_check 'another person cannot change it' "$(pn_as "$PN_C" "with changed as (update public.trusted_recipients set usual_amount = 1 where workspace_id = '$PN_WS' returning 1) select count(*) from changed;")" 0
pn_check 'saving a meter again still finds the same row' "$(pn_meter 04111111111 House false >/dev/null; pn_q "select count(*) || ':' || max(usual_amount) from public.trusted_recipients where workspace_id = '$PN_WS' and account_reference = '04111111111';")" '1:5000'
pn_refused 'a meter filed as a bill' "$PN_B" "insert into public.trusted_recipients (workspace_id, created_by, display_name, kind, account_reference, bill_service, bill_provider) values ('$PN_WS', '$PN_B', 'x', 'meter', '0499', 'pay_water', 'wasac');"
PN_COMPANIES="$(sed -n '/^insert into public.service_providers/,$p' "$SCRIPT_DIR/../20270416000000_utility_service_ids.sql")"
pn_check 'a company staff already added by name is not added twice' "$(pn_q "begin; delete from public.service_providers where slug in ('canalbox-rwanda', 'dstv-rwanda'); insert into public.service_providers (slug, display_name, kind) values ('canalbox', 'Canalbox', 'telecom'); $PN_COMPANIES select 'got ' || string_agg(slug, ',' order by slug collate \"C\") from public.service_providers where display_name ilike 'canalbox%' or display_name ilike 'dstv%'; rollback;" | grep '^got')" 'got canalbox,dstv-rwanda'
pn_check 'no utility code was published with the companies' "$(pn_q "select count(*) from public.service_codes c join public.service_providers p on p.id = c.provider_id where p.slug in ('reg','wasac','canalbox-rwanda','liquid-home-rwanda','canal-plus-rwanda','startimes-rwanda','dstv-rwanda');")" 0

pn_code() { pn_q "select ussd_template from public.service_codes where slug = '$1' and state = 'published';"; }
pn_check 'legacy airtime menu retained while fixed utility codes are held' "$(pn_code mtn-airtime-self)" '*182*2*1#'
pn_check 'other airtime held before carrier approval' "$(pn_code mtn-airtime-other)" ''
pn_service 'select public.set_phone_utility_release(true);' >/dev/null
pn_check 'airtime for yourself' "$(pn_code mtn-airtime-self)" '*182*2*1*1*1*{amount}#'
pn_check 'airtime for someone else' "$(pn_code mtn-airtime-other)" '*182*2*1*1*2*{amount}*{phone}#'
pn_check 'electricity' "$(pn_code mtn-electricity)" '*720*1*{meter}*{amount}#'

pn_service 'select public.set_phone_utility_release(false);' >/dev/null

# Dispatch-day accounting and controlled recovery under the real service role.
pn_q "update public.phone_sms_control set enabled=true,daily_cap_minor=1000,consecutive_failures=0 where singleton;" >/dev/null
PN_RESUME_USER="$(pn_user pn-resume@example.com)"; PN_RESUME_ID="$(pn_id)"; PN_ALIAS_ID="$(pn_id)"
pn_service "select public.reserve_phone_sms('$PN_RESUME_ID','$PN_RESUME_USER','250785555555',repeat('a',64),'resume-user','resume-number','resume-network');" >/dev/null
# Artificially age the reservation into yesterday; claim must account for today.
pn_q "update public.phone_sms_operations set created_at=now()-interval '24 hours' where id='$PN_RESUME_ID';" >/dev/null
pn_check 'dispatch claims an outstanding yesterday reservation' "$(pn_service "select public.claim_phone_sms('$PN_RESUME_ID');")" t
pn_check 'dispatch moves daily accounting to submission day' "$(pn_q "select (created_at>=date_trunc('day',now() at time zone 'Africa/Kigali') at time zone 'Africa/Kigali' and dispatched_at is not null)::text from public.phone_sms_operations where id='$PN_RESUME_ID';")" true
pn_check 'a lost response recovers its live challenge' "$(pn_service "select public.resume_phone_sms('$PN_RESUME_USER','250785555555','$PN_RESUME_ID','resume-user','resume-number')->>'id';")" "$PN_RESUME_ID"
pn_check 'a fresh key can recover and bind to the live challenge' "$(pn_service "select public.resume_phone_sms('$PN_RESUME_USER','250785555555','$PN_ALIAS_ID','resume-user','resume-number')->>'id';")" "$PN_RESUME_ID"
pn_check 'reusing a recovery key for a different payload is refused' "$(pn_service "select public.resume_phone_sms('$PN_RESUME_USER','250785555556','$PN_ALIAS_ID','resume-user','another-number')->>'status';")" invalid
pn_check 'a recovery key cannot reserve a different payload' "$(pn_service "select public.reserve_phone_sms('$PN_ALIAS_ID','$PN_RESUME_USER','250785555556',repeat('a',64),'resume-user','another-number','resume-network')->>'status';")" invalid
pn_check 'active dispatch cannot be manually released prematurely' "$(pn_service "select public.reconcile_phone_sms('$PN_RESUME_ID','execution_ended',null,null);")" f
pn_q "update public.phone_sms_operations set dispatched_at=now()-interval '31 seconds' where id='$PN_RESUME_ID';" >/dev/null
pn_check 'terminated dispatch becomes unknown after audited reconciliation' "$(pn_service "select public.reconcile_phone_sms('$PN_RESUME_ID','execution_ended',null,null);")" t
pn_check 'terminated dispatch increments circuit breaker' "$(pn_q "select consecutive_failures from public.phone_sms_control where singleton;")" 1
pn_check 'unknown retains maximum exposure' "$(pn_q "select state||':'||coalesce(actual_charge,maximum_charge) from public.phone_sms_operations where id='$PN_RESUME_ID';")" unknown:10
pn_check 'provider noncharge reconciliation releases exposure' "$(pn_service "select public.reconcile_phone_sms('$PN_RESUME_ID','provider_noncharge',null,0);")" t
pn_check 'released unknown challenge is unusable' "$(pn_service "select public.resume_phone_sms('$PN_RESUME_USER','250785555555','$PN_RESUME_ID','resume-user','resume-number')->>'id';")" ''
pn_service "select public.record_phone_sms_receipt('sms-first','UNDELIV',now()+interval '1 minute'); select public.record_phone_sms_receipt('sms-first','ACCEPTED',now()+interval '2 minutes');" >/dev/null
pn_check 'terminal delivered receipt cannot regress' "$(pn_q "select delivery from public.phone_sms_operations where provider_id='sms-first';")" DELIVRD
pn_q "update public.phone_sms_control set enabled=false where singleton;" >/dev/null

pn_check 'operator health exposes aggregated delivery only' "$(pn_service "select (public.phone_sms_health() ? 'delivered') and not (public.phone_sms_health() ? 'provider_id');")" t
pn_refused 'phone health unavailable to direct authenticated clients' "$PN_B" 'select public.phone_sms_health();'
pn_q "update public.phone_sms_control set consecutive_failures=3;" >/dev/null
pn_check 'circuit breaker state raises operator critical health' "$(pn_service "select public.phone_sms_health()->>'severity';")" critical

# Two outstanding reservations, created over a minute apart, must not dispatch
# seconds apart even when the second reservation succeeded before the first claim.
pn_q "update public.phone_sms_control set enabled=true,daily_cap_minor=1000,consecutive_failures=0 where singleton;" >/dev/null
PN_DELAY_USER="$(pn_user pn-delay@example.com)"; PN_DELAY_A="$(pn_id)"; PN_DELAY_B="$(pn_id)"
pn_service "select public.reserve_phone_sms('$PN_DELAY_A','$PN_DELAY_USER','250786666666',repeat('a',64),'delay-user','delay-number-a','delay-network');" >/dev/null
pn_q "update public.phone_sms_operations set created_at=now()-interval '61 seconds' where id='$PN_DELAY_A';" >/dev/null
pn_check 'a later reservation is initially allowed' "$(pn_service "select public.reserve_phone_sms('$PN_DELAY_B','$PN_DELAY_USER','250787777777',repeat('a',64),'delay-user','delay-number-b','delay-network')->>'status';")" reserved_new
pn_check 'delayed first claim succeeds' "$(pn_service "select public.claim_phone_sms('$PN_DELAY_A');")" t
pn_check 'second delayed claim rechecks cooldown' "$(pn_service "select public.claim_phone_sms('$PN_DELAY_B');")" f
pn_check 'blocked dispatch releases its reserved charge' "$(pn_q "select coalesce(actual_charge,-1) from public.phone_sms_operations where id='$PN_DELAY_B';")" 0
pn_q "update public.phone_sms_control set enabled=false;" >/dev/null

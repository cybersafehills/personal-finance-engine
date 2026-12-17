# Sourced by run_migration_tests.sh on disposable pfe_rls only.
echo "=== Financial experience: concurrency, referrals, privacy ==="
REF_USER="00000000-0000-4000-8000-000000007001"
REF_INVITEE="00000000-0000-4000-8000-000000007002"
REF_OTHER="00000000-0000-4000-8000-000000007003"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into auth.users(id,email,email_confirmed_at) values
 ('$REF_USER','referrer@example.test',now()), ('$REF_INVITEE','invitee@example.test',now()), ('$REF_OTHER','ref-other@example.test',now());" >/dev/null
check_console "referrals: non-staff cannot view operations" "$(console_call "$REF_USER" aal2 "select public.console_referrals();")" "not_authorized"
check_console "referrals: staff require MFA" "$(console_call "$CON_OWNER" aal1 "select public.console_referrals();")" "mfa_required"
check_console "referrals: support cannot manage campaigns" "$(console_call "$CON_SUPPORT" aal2 "select public.console_referral_campaign_save(null,'{\"name\":\"Test\"}');")" "not_authorized"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.referral_campaigns(id,name,enabled,max_referrals) values('00000000-0000-4000-8000-000000007010','Test campaign',true,10);" >/dev/null
REF_CODE="$(as_user "$REF_USER" "select public.my_referral_summary()->>'code';")"
REF_ID="$(as_user "$REF_INVITEE" "select public.claim_referral('$REF_CODE');")"
if [ "$REF_ID" = "$(as_user "$REF_INVITEE" "select public.claim_referral('$REF_CODE');")" ]; then pass "referrals: repeated claim returns the same attribution"; else fail "referrals: replay not idempotent"; fi
check_console "referrals: self-referral refused" "$(console_call "$REF_USER" aal1 "select public.claim_referral('$REF_CODE');")" "referral_unavailable"
check_console "referrals: cannot directly change a reward" "$(console_call "$REF_USER" aal1 "update public.referral_attributions set reward_status='available';")" "permission denied"
if [ "$(as_user "$REF_USER" "select count(*) from public.referral_attributions;")" = "0" ]; then pass "referrals: referrer cannot discover invitee identity"; else fail "referrals: referrer sees private attribution"; fi
if [ "$(as_user "$REF_INVITEE" "select count(*) from public.referral_codes where user_id='$REF_USER';")" = "0" ]; then pass "referrals: another account cannot read share codes"; else fail "referrals: share code leaked"; fi
check_console_ok "referrals: authorized review qualifies without issuing benefits" "$(console_call "$CON_OWNER" aal2 "select public.console_review_referral('$REF_ID','qualified');")"
check_console_ok "referrals: repeated qualification is idempotent" "$(console_call "$CON_OWNER" aal2 "select public.console_review_referral('$REF_ID','qualified');")"
REF_EVENTS="$(psql -d pfe_rls -t -A -c "select count(*) from public.referral_events where attribution_id='$REF_ID' and event_type='qualified';")"
if [ "$REF_EVENTS" = "1" ]; then pass "referrals: one qualification event under replay"; else fail "referrals: duplicate event"; fi
REF_NOTICE_COUNT="$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where user_id='$REF_INVITEE' and event_key='referral.activity' and channel='in_app';")"
if [ "$REF_NOTICE_COUNT" = "1" ]; then pass "notifications: repeated qualification creates one invitee update"; else fail "notifications: repeated qualification duplicated or lost update"; fi
if [ "$(as_user "$REF_OTHER" "select count(*) from public.notifications where event_key='referral.activity';")" = "0" ]; then pass "notifications: unrelated account cannot read referral updates"; else fail "notifications: referral update leaked"; fi
check_console "referrals: no available reward transition" "$(console_call "$CON_OWNER" aal2 "select public.console_review_referral('$REF_ID','available');")" "invalid_transition"
check_console_ok "referrals: qualification can be revoked" "$(console_call "$CON_OWNER" aal2 "select public.console_review_referral('$REF_ID','revoked');")"
check_console "referrals: revoked referral cannot requalify" "$(console_call "$CON_OWNER" aal2 "select public.console_review_referral('$REF_ID','qualified');")" "invalid_transition"
# Two devices claim at once. Both succeed; exactly one row and event survive.
as_user "$REF_OTHER" "select public.claim_referral('$REF_CODE');" >"$ARTIFACT_DIR/referral-race-a.log" 2>&1 &
REF_PID_A=$!
as_user "$REF_OTHER" "select public.claim_referral('$REF_CODE');" >"$ARTIFACT_DIR/referral-race-b.log" 2>&1 &
REF_PID_B=$!
REF_RACE_OK=0
if wait "$REF_PID_A"; then REF_RACE_OK=$((REF_RACE_OK+1)); fi
if wait "$REF_PID_B"; then REF_RACE_OK=$((REF_RACE_OK+1)); fi
if [ "$REF_RACE_OK" = "2" ] && [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.referral_attributions where invitee_id='$REF_OTHER';")" = "1" ]; then pass "referrals: concurrent claims create exactly one attribution"; else fail "referrals: concurrent claim failed"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.referral_campaigns set enabled=false where id='00000000-0000-4000-8000-000000007010';" >/dev/null
check_console "referrals: paused campaign refuses claims" "$(console_call "$REF_OTHER" aal1 "select public.claim_referral('$REF_CODE');")" "referral_unavailable"
# Erasure must remove codes, attribution, and events, even in another person's history.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "delete from public.workspaces where created_by='$REF_USER'; delete from auth.users where id='$REF_USER';" >/dev/null
if [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.referral_attributions where referrer_id='$REF_USER';")" = "0" ] && [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.referral_events where attribution_id='$REF_ID';")" = "0" ]; then pass "referrals: erasure cascades through referral history"; else fail "referrals: erasure left personal data"; fi
# Payment request creation race: one id, token digest and created event.
FX_WORKSPACE="$(psql -d pfe_rls -t -A -c "select id from public.workspaces where created_by='$REF_INVITEE' and kind='personal' limit 1;")"
FX_CREATE="select public.create_payment_request('$FX_WORKSPACE',123,'RWF','momo_phone','250788123456','Race test',null,now()+interval '1 day',repeat('c',64),'fx-request-race');"
as_user "$REF_INVITEE" "$FX_CREATE" >"$ARTIFACT_DIR/request-race-a.log" 2>&1 &
FX_PID_A=$!
as_user "$REF_INVITEE" "$FX_CREATE" >"$ARTIFACT_DIR/request-race-b.log" 2>&1 &
FX_PID_B=$!
FX_RACE_OK=0
if wait "$FX_PID_A"; then FX_RACE_OK=$((FX_RACE_OK+1)); fi
if wait "$FX_PID_B"; then FX_RACE_OK=$((FX_RACE_OK+1)); fi
if [ "$FX_RACE_OK" = "2" ] && [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_requests where idempotency_key='fx-request-race';")" = "1" ]; then pass "requests: concurrent creation returns one request"; else cat "$ARTIFACT_DIR/request-race-a.log" "$ARTIFACT_DIR/request-race-b.log"; fail "requests: concurrent idempotency failure"; fi
# Service requests reuse the existing five/hour, private admin triage queue.
check_console_ok "services: request a missing service without an invented dial code" "$(console_call "$REF_INVITEE" aal1 "insert into public.directory_suggestions(suggester_user_id,suggestion_type,body) values('$REF_INVITEE','new_service','Please add the verified water bill service');")"
check_console "services: cannot submit on behalf of another user" "$(console_call "$REF_OTHER" aal1 "insert into public.directory_suggestions(suggester_user_id,suggestion_type,body) values('$REF_INVITEE','new_service','Forged service request');")" "row-level security"
check_console "services: blank requests are refused" "$(console_call "$REF_INVITEE" aal1 "insert into public.directory_suggestions(suggester_user_id,suggestion_type,body) values('$REF_INVITEE','new_service','');")" "check constraint"
check_console "services: unrelated users cannot read requests" "$(console_call "$REF_OTHER" aal1 "select count(*) from public.directory_suggestions where suggester_user_id='$REF_INVITEE';")" "0"
check_console "services: favourite ordering rejects unknown favourites" "$(console_call "$REF_INVITEE" aal1 "select public.reorder_service_favourites(array['00000000-0000-4000-8000-000000007099']::uuid[]);")" "invalid_favourites"
check_console "services: favourite ordering rejects duplicate IDs" "$(console_call "$REF_INVITEE" aal1 "select public.reorder_service_favourites(array['00000000-0000-4000-8000-000000007099','00000000-0000-4000-8000-000000007099']::uuid[]);")" "invalid_favourites"
FX_CODES="$(psql -d pfe_rls -t -A -c "select id from public.service_codes order by id limit 2;")"
FX_FIRST="$(echo "$FX_CODES" | head -1)"
FX_SECOND="$(echo "$FX_CODES" | tail -1)"
as_user "$REF_INVITEE" "insert into public.service_favourites(user_id,service_code_id) values('$REF_INVITEE','$FX_FIRST'),('$REF_INVITEE','$FX_SECOND');" >/dev/null
check_console_ok "services: owned favourites can be reordered" "$(console_call "$REF_INVITEE" aal1 "select public.reorder_service_favourites(array['$FX_SECOND','$FX_FIRST']::uuid[]);")"
if [ "$(as_user "$REF_INVITEE" "select service_code_id from public.service_favourites where user_id='$REF_INVITEE' order by sort_position limit 1;")" = "$FX_SECOND" ]; then pass "services: custom order persists across sessions"; else fail "services: custom order lost"; fi
check_console "services: another user cannot reorder these favourites" "$(console_call "$REF_OTHER" aal1 "select public.reorder_service_favourites(array['$FX_FIRST','$FX_SECOND']::uuid[]);")" "invalid_favourites"
check_console_ok "referrals: console can create a paused campaign" "$(console_call "$CON_OWNER" aal2 "select public.console_referral_campaign_save(null,'{\"name\":\"Paused from console\",\"enabled\":true}');")"
if [ "$(psql -d pfe_rls -t -A -c "select enabled from public.referral_campaigns where name='Paused from console';")" = "f" ]; then pass "referrals: new campaign cannot start active"; else fail "referrals: campaign unexpectedly activated"; fi

# Open amounts remain one-time, non-custodial requests, never a zero-value payment.
FX_OPEN_ID="$(as_user "$REF_INVITEE" "select public.create_payment_request('$FX_WORKSPACE',null,'RWF','momo_phone','250788123456','Payer choice',null,now()+interval '1 day',repeat('d',64),'fx-open-amount');" | tail -1)"
if [ -n "$FX_OPEN_ID" ] && [ "$(psql -d pfe_rls -t -A -c "select amount_minor is null from public.payment_requests where id='$FX_OPEN_ID';")" = "t" ]; then pass "requests: explicit open amount persists as null"; else fail "requests: open amount lost"; fi
check_console "requests: public open amount is not converted to zero" "$(console_call "$REF_OTHER" aal1 "select amount_minor is null from public.resolve_payment_request(repeat('d',64));")" "t"
check_console "requests: another user cannot cancel open-amount request" "$(console_call "$REF_OTHER" aal1 "select public.cancel_payment_request('$FX_OPEN_ID');")" "payment_request_not_found"
check_console "requests: null currency remains invalid with open amount" "$(console_call "$REF_INVITEE" aal1 "select public.create_payment_request('$FX_WORKSPACE',null,null,'momo_phone','250788123456','Bad currency',null,now()+interval '1 day',repeat('e',64),'fx-open-null-currency');")" "invalid_payment_request"
check_console_ok "requests: open amount can be cancelled by creator" "$(console_call "$REF_INVITEE" aal1 "select public.cancel_payment_request('$FX_OPEN_ID');")"
check_console "requests: cancelled open amount withholds payment destination" "$(console_call "$REF_OTHER" aal1 "select destination_value is null from public.resolve_payment_request(repeat('d',64));")" "t"

if [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where resource_id='$FX_OPEN_ID' and user_id='$REF_INVITEE' and event_key='payment_request.activity' and channel='in_app';")" = "1" ]; then pass "notifications: request cancellation creates one private update"; else fail "notifications: request cancellation missing or duplicated"; fi
FX_QUIET_ID="$(as_user "$REF_INVITEE" "select public.create_payment_request('$FX_WORKSPACE',100,'RWF','momo_phone','250788123456','Quiet request',null,now()+interval '1 day',repeat('e',64),'fx-quiet-request');" | tail -1)"
as_user "$REF_INVITEE" "insert into public.space_member_notification_prefs(workspace_id,user_id,event_key,channel,enabled) values('$FX_WORKSPACE','$REF_INVITEE','payment_request.activity','in_app',false) on conflict(workspace_id,user_id,event_key,channel) do update set enabled=false; select public.cancel_payment_request('$FX_QUIET_ID');" >/dev/null
if [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where resource_id='$FX_QUIET_ID';")" = "0" ]; then pass "notifications: request updates respect per-Space preferences"; else fail "notifications: request update ignored preferences"; fi
if [ "$(as_user "$REF_OTHER" "select count(*) from public.notifications where resource_id='$FX_OPEN_ID';")" = "0" ]; then pass "notifications: another user cannot read payment-request update"; else fail "notifications: request update leaked"; fi

# A payer-chosen amount still links exactly one existing eligible ledger row.
FX_MATCH_WORKSPACE="$(psql -d pfe_rls -t -A -c "select id from public.workspaces where created_by='$REF_OTHER' and kind='personal' limit 1;")"
FX_MATCH_ACCOUNT="$(as_user "$REF_OTHER" "select public.create_supported_wallet('$FX_MATCH_WORKSPACE','Open request test','mtn_momo','RWF');" | tail -1)"
s5_tx 98 "$FX_MATCH_WORKSPACE" "$FX_MATCH_ACCOUNT" money_received in 4321
FX_MATCH_REQUEST="$(as_user "$REF_OTHER" "select public.create_payment_request('$FX_MATCH_WORKSPACE',null,'RWF','momo_phone','250788123456','Choose amount',null,now()+interval '1 day',repeat('f',64),'fx-open-match');" | tail -1)"
check_console_ok "requests: open amount links an existing positive settled payment" "$(console_call "$REF_OTHER" aal1 "select public.link_payment_request_transaction('$FX_MATCH_REQUEST','$(S5_TX 98)');")"
check_console "requests: linking again cannot repeat reconciliation" "$(console_call "$REF_OTHER" aal1 "select public.link_payment_request_transaction('$FX_MATCH_REQUEST','$(S5_TX 98)');")" "invalid_state_transition"
FX_SECOND_REQUEST="$(as_user "$REF_OTHER" "select public.create_payment_request('$FX_MATCH_WORKSPACE',null,'RWF','momo_phone','250788123456','Second open request',null,now()+interval '1 day',repeat('a',63)||'b','fx-open-match-second');" | tail -1)"
check_console "requests: one incoming transaction cannot settle two open-amount requests" "$(console_call "$REF_OTHER" aal1 "select public.link_payment_request_transaction('$FX_SECOND_REQUEST','$(S5_TX 98)');")" "transaction_already_linked"
if [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where id='$(S5_TX 98)';")" = "1" ]; then pass "requests: manual match never duplicates the financial transaction"; else fail "requests: matching changed the ledger unexpectedly"; fi

FX_DESCRIPTION_ID="$(as_user "$REF_OTHER" "select public.create_payment_request_with_details('$FX_MATCH_WORKSPACE',100,'RWF','momo_phone','250788123456','Described request','REF-42',now()+interval '1 day',repeat('b',64),'fx-description','Shared dinner');" | tail -1)"
check_console "requests: public description is separate from reference" "$(console_call "$REF_INVITEE" aal1 "select description || '|' || reference from public.resolve_payment_request_with_details(repeat('b',64));")" "Shared dinner|REF-42"
check_console "requests: description replay does not edit the original" "$(console_call "$REF_OTHER" aal1 "select public.create_payment_request_with_details('$FX_MATCH_WORKSPACE',100,'RWF','momo_phone','250788123456','Described request','REF-42',now()+interval '1 day',repeat('c',63)||'d','fx-description','Changed'); select description from public.payment_requests where id='$FX_DESCRIPTION_ID';")" "Shared dinner"
check_console "requests: oversized description is refused before creation" "$(console_call "$REF_OTHER" aal1 "select public.create_payment_request_with_details('$FX_MATCH_WORKSPACE',100,'RWF','momo_phone','250788123456','Bad',null,now()+interval '1 day',repeat('c',63)||'e','fx-description-long',repeat('x',281));")" "invalid_payment_request"
check_console "requests: control characters in description are refused" "$(console_call "$REF_OTHER" aal1 "select public.create_payment_request_with_details('$FX_MATCH_WORKSPACE',100,'RWF','momo_phone','250788123456','Bad',null,now()+interval '1 day',repeat('c',63)||'f','fx-description-control','hello'||chr(7));")" "invalid_payment_request"
check_console "requests: non-member cannot create described request" "$(console_call "$REF_INVITEE" aal1 "select public.create_payment_request_with_details('$FX_MATCH_WORKSPACE',100,'RWF','momo_phone','250788123456','Bad',null,now()+interval '1 day',repeat('d',63)||'e','fx-description-foreign','Foreign');")" "workspace_not_found"
check_console "requests: described request resolver rejects malformed digests" "$(console_call "$REF_INVITEE" aal1 "select count(*) from public.resolve_payment_request_with_details('invalid');")" "0"

# Notices are bounded, preference-gated, one per request/event and service-only.
FX_NOTICE_ID="$(as_user "$REF_OTHER" "select public.create_payment_request('$FX_MATCH_WORKSPACE',100,'RWF','momo_phone','250788123456','Notice test',null,now()+interval '1 day',repeat('e',63)||'f','fx-notice-test');" | tail -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.payment_requests set created_at=now()-interval '2 hours',expires_at=now()+interval '2 hours' where id='$FX_NOTICE_ID';" >/dev/null
check_console "notices: authenticated clients cannot run the global sweeper" "$(console_call "$REF_OTHER" aal1 "select public.sweep_payment_request_notices(100,null);")" "permission denied"
FX_SWEEP="set role service_role; select public.sweep_payment_request_notices(100,array['$FX_MATCH_WORKSPACE']::uuid[]);"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "$FX_SWEEP" >"$ARTIFACT_DIR/request-notice-a.log" 2>&1 &
FX_NOTICE_PID_A=$!
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "$FX_SWEEP" >"$ARTIFACT_DIR/request-notice-b.log" 2>&1 &
FX_NOTICE_PID_B=$!
FX_NOTICE_RUNS=0
if wait "$FX_NOTICE_PID_A"; then FX_NOTICE_RUNS=$((FX_NOTICE_RUNS+1)); fi
if wait "$FX_NOTICE_PID_B"; then FX_NOTICE_RUNS=$((FX_NOTICE_RUNS+1)); fi
if [ "$FX_NOTICE_RUNS" = "2" ] && [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_request_events where payment_request_id='$FX_NOTICE_ID' and event_type='reminder_due';")" = "1" ]; then pass "notices: concurrent ticks create one reminder"; else fail "notices: concurrent reminder failure"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.payment_requests set expires_at=now()-interval '1 minute' where id='$FX_NOTICE_ID'; $FX_SWEEP $FX_SWEEP" >/dev/null
if [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.payment_request_events where payment_request_id='$FX_NOTICE_ID' and event_type='expired_notice';")" = "1" ]; then pass "notices: repeated expiry ticks create one expiry event"; else fail "notices: duplicate expiry event"; fi
if [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.notifications where resource_id='$FX_NOTICE_ID' and user_id='$REF_OTHER' and channel='in_app';")" = "2" ]; then pass "notices: creator receives reminder and expiry without financial data"; else fail "notices: reminder/expiry notification missing or duplicated"; fi
check_console "notices: expiry keeps derived status and withholds the destination" "$(console_call "$REF_INVITEE" aal1 "select status || '|' || coalesce(destination_value,'withheld') from public.resolve_payment_request_with_details(repeat('e',63)||'f');")" "expired|withheld"

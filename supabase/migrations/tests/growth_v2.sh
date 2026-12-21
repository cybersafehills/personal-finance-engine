# Sourced by the disposable PG17 harness; never run against a linked project.
echo '=== Growth V2 continuity, consent and verified subscription boundary ==='
GV_A="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('growth-a@example.test') returning id;" | head -1)"
GV_B="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('growth-b@example.test') returning id;" | head -1)"
GV_WS="$(psql -d pfe_rls -t -A -c "select id from public.workspaces where created_by='$GV_A' and kind='personal' limit 1;")"
gv_save() { as_user "$GV_A" "select public.save_onboarding_growth(1,'{\"intent\":\"household\",\"goals\":[\"save_more\"]}','{\"source\":\"launch\"}','{\"plan\":\"personal\",\"interval\":\"weekly\"}','explicit','$GV_A',$1);" >/dev/null; }
gv_save true
GV_ROW="$(psql -d pfe_rls -t -A -c "select selection->>'plan'||'|'||(selection->>'interval')||'|'||selection_source from public.onboarding_personalization where user_id='$GV_A';")"
if [ "$GV_ROW" = 'personal|weekly|explicit' ]; then pass 'Growth: explicit product and provenance persist through auth'; else fail "Growth: saved selection '$GV_ROW'"; fi
if as_user "$GV_B" "select public.save_onboarding_growth(1,'{}','{}',null,'recommended','$GV_A',false);" >/dev/null 2>&1; then fail 'Growth: another account supplied expected identity'; else pass 'Growth: expected identity rejects account-switch writes'; fi
if as_user "$GV_A" "select public.save_onboarding_growth(1,'{\"goals\":[null]}','{}',null,'recommended','$GV_A',false);" >/dev/null 2>&1; then fail 'Growth: null answer accepted'; else pass 'Growth: exact vocabulary rejects null answers'; fi
if as_user "$GV_A" "select public.save_onboarding_growth(1,'{\"intent\":\"invented\"}','{}',null,'recommended','$GV_A',false);" >/dev/null 2>&1; then fail 'Growth: unknown intent accepted'; else pass 'Growth: unknown vocabulary rejected'; fi
if as_user "$GV_A" "select public.save_onboarding_growth(1,'{}','{}','{\"plan\":\"business\",\"interval\":\"weekly\"}','explicit','$GV_A',false);" >/dev/null 2>&1; then fail 'Growth: weekly Business accepted'; else pass 'Growth: unsupported product rejected server-side'; fi
GV_EVENTS='[{"event":"paywall_viewed","eventId":"audit-view","flow":1,"props":{"context":"onboarding"}}]'
as_user "$GV_A" "select public.record_growth_events('$GV_EVENTS','$GV_A'); select public.record_growth_events('$GV_EVENTS','$GV_A');" >/dev/null
if [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.growth_events where user_id='$GV_A';")" = 1 ]; then pass 'Growth: event retries are idempotent'; else fail 'Growth: duplicate measurement'; fi
if as_user "$GV_A" "select public.record_growth_events('[{\"event\":\"paywall_viewed\",\"eventId\":\"bad\",\"flow\":1,\"props\":{\"email\":\"private\"}}]','$GV_A');" >/dev/null 2>&1; then fail 'Growth: sensitive event property accepted'; else pass 'Growth: server event schema rejects unapproved fields'; fi
gv_save false
as_user "$GV_A" "select public.record_growth_events('$GV_EVENTS','$GV_A');" >/dev/null
if [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.growth_events where user_id='$GV_A';")" = 0 ]; then pass 'Growth: consent withdrawal removes and suppresses events'; else fail 'Growth: measurement continued after withdrawal'; fi
as_user "$GV_A" "select public.complete_growth_paywall('$GV_A'); select public.complete_growth_paywall('$GV_A');" >/dev/null
if [ "$(psql -d pfe_rls -t -A -c "select paywall_seen_at is not null from public.onboarding_personalization where user_id='$GV_A';")" = t ]; then pass 'Growth: paywall completion persists without any paid grant'; else fail 'Growth: paywall completion missing'; fi
if as_user "$GV_B" "select public.get_space_subscription('$GV_WS');" >/dev/null 2>&1; then fail 'Billing: cross-tenant status read accepted'; else pass 'Billing: subscription status is tenant-isolated'; fi
if as_user "$GV_A" "select public.create_subscription_intent('$GV_WS','personal_weekly','apple');" >/dev/null 2>&1; then fail 'Billing: dark provider created intent'; else pass 'Billing: all providers unavailable by default'; fi
if as_user "$GV_A" "select public.apply_verified_subscription_event(null,'apple','forged','forged','personal_weekly','active',now()+interval '7 days',now());" >/dev/null 2>&1; then fail 'Billing: client granted itself a subscription'; else pass 'Billing: authenticated cannot invoke verification boundary'; fi

# LOCAL test controls only. The full harness destroys this cluster on exit.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.subscription_provider_controls set enabled=true,reconcile_entitlements=true where provider='apple';" >/dev/null
GV_INTENT="$(as_user "$GV_A" "select public.create_subscription_intent('$GV_WS','personal_weekly','apple');" | tail -1)"
GV_AT="$(psql -d pfe_rls -t -A -c 'select now();')"
GV_APPLY="$(psql -d pfe_rls -t -A -v ON_ERROR_STOP=1 -c "set role service_role; select public.apply_verified_subscription_event('$GV_INTENT','apple','verified-1','store-ref-1','personal_weekly','trialing',now()+interval '7 days','$GV_AT');" | tail -1)"
if [ "$GV_APPLY" = applied ]; then pass 'Billing: service-verified trial applies to intended Space'; else fail "Billing: verified event '$GV_APPLY'"; fi
GV_DUP="$(psql -d pfe_rls -t -A -v ON_ERROR_STOP=1 -c "set role service_role; select public.apply_verified_subscription_event('$GV_INTENT','apple','verified-1','store-ref-1','personal_weekly','trialing',now()+interval '7 days','$GV_AT');" | tail -1)"
if [ "$GV_DUP" = duplicate ]; then pass 'Billing: provider event replay cannot duplicate a grant'; else fail "Billing: replay '$GV_DUP'"; fi
GV_STALE="$(psql -d pfe_rls -t -A -v ON_ERROR_STOP=1 -c "set role service_role; select public.apply_verified_subscription_event('$GV_INTENT','apple','stale-1','store-ref-1','personal_weekly','expired',now()-interval '1 day',('$GV_AT'::timestamptz)-interval '1 hour');" | tail -1)"
if [ "$GV_STALE" = stale ]; then pass 'Billing: out-of-order event does not revoke newer state'; else fail "Billing: stale event '$GV_STALE'"; fi
if [ "$(psql -d pfe_rls -t -A -c "select plan from public.workspace_plans where workspace_id='$GV_WS';")" = personal_plus ]; then pass 'Billing: only mapped verified product grants entitlement'; else fail 'Billing: entitlement mapping wrong'; fi
GV_WS2="$(psql -d pfe_rls -t -A -c "insert into public.workspaces(name,kind,created_by) values('Trial isolation','personal','$GV_A') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.workspace_memberships(workspace_id,user_id,role,status) values('$GV_WS2','$GV_A','owner','active');" >/dev/null
GV_INTENT2="$(as_user "$GV_A" "select public.create_subscription_intent('$GV_WS2','personal_weekly','apple');" | tail -1)"
if psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.apply_verified_subscription_event('$GV_INTENT2','apple','trial-abuse','store-ref-2','personal_weekly','trialing',now()+interval '7 days',now());" >/dev/null 2>&1; then fail 'Billing: second Space reused a customer trial'; else pass 'Billing: trial reuse across Spaces refused'; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.apply_verified_subscription_event('$GV_INTENT','apple','revoked-1','store-ref-1','personal_weekly','revoked',now(),'$GV_AT'::timestamptz+interval '1 second');" >/dev/null
if [ "$(psql -d pfe_rls -t -A -c "select plan from public.workspace_plans where workspace_id='$GV_WS';")" = free ]; then pass 'Billing: verified revocation removes paid access'; else fail 'Billing: revoked entitlement remains'; fi
# Hold the first customer's trial claim uncommitted while a different Space competes.
GV_C="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('growth-concurrent@example.test') returning id;" | head -1)"
GV_C_WS="$(psql -d pfe_rls -t -A -c "select id from public.workspaces where created_by='$GV_C' and kind='personal' limit 1;")"
GV_C_WS2="$(psql -d pfe_rls -t -A -c "insert into public.workspaces(name,kind,created_by) values('Concurrent trial','personal','$GV_C') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.workspace_memberships(workspace_id,user_id,role,status) values('$GV_C_WS2','$GV_C','owner','active');" >/dev/null
GV_C_INTENT="$(as_user "$GV_C" "select public.create_subscription_intent('$GV_C_WS','personal_weekly','apple');" | tail -1)"
GV_C_INTENT2="$(as_user "$GV_C" "select public.create_subscription_intent('$GV_C_WS2','personal_weekly','apple');" | tail -1)"
# Hold transaction A open until transaction B reaches the trial-history lock.
cat >"$ARTIFACT_DIR/growth-trial-a.sql" <<SQL
begin;
set role service_role;
select public.apply_verified_subscription_event('$GV_C_INTENT','apple','concurrent-trial-a','trial-ref-a','personal_weekly','trialing',now()+interval '7 days',now());
\! touch "$ARTIFACT_DIR/growth-trial-claimed"
\! i=0; while [ ! -f "$ARTIFACT_DIR/growth-trial-release" ] && [ "\$i" -lt 400 ]; do sleep 0.05; i=\$((i+1)); done
commit;
SQL
psql -d pfe_rls -v ON_ERROR_STOP=1 -f "$ARTIFACT_DIR/growth-trial-a.sql" >"$ARTIFACT_DIR/growth-trial-a.log" 2>&1 &
GV_TRIAL_A=$!
for _ in {1..100}; do [ -f "$ARTIFACT_DIR/growth-trial-claimed" ] && break; sleep 0.05; done
PGAPPNAME=growth_trial_competitor psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; select public.apply_verified_subscription_event('$GV_C_INTENT2','apple','concurrent-trial-b','trial-ref-b','personal_weekly','trialing',now()+interval '7 days',now());" >"$ARTIFACT_DIR/growth-trial-b.log" 2>&1 &
GV_TRIAL_B=$!
for _ in {1..100}; do
  [ "$(psql -d pfe_rls -t -A -c "select count(*) from pg_stat_activity where application_name='growth_trial_competitor' and wait_event_type='Lock';")" = 1 ] && break
  sleep 0.05
done
touch "$ARTIFACT_DIR/growth-trial-release"
GV_TRIAL_OK=0
if wait "$GV_TRIAL_A"; then GV_TRIAL_OK=$((GV_TRIAL_OK+1)); fi
if wait "$GV_TRIAL_B"; then GV_TRIAL_OK=$((GV_TRIAL_OK+1)); fi
if [ "$GV_TRIAL_OK" = 1 ] && [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.verified_subscriptions where user_id='$GV_C' and status='trialing';")" = 1 ]; then pass 'Billing: concurrent Spaces cannot claim two customer trials'; else fail "Billing: concurrent customer trial protection failed ($GV_TRIAL_OK successful requests)"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.subscription_provider_controls set enabled=false,reconcile_entitlements=false;" >/dev/null

# Capacity reservations and acceptance share the plan-row serialization boundary.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.workspace_plans set plan='business' where workspace_id='$GV_WS2'; update public.plan_enforcement_controls set enforce=true;" >/dev/null
as_user "$GV_A" "insert into public.workspace_invites(workspace_id,email,role,token_hash,token_prefix,invited_by) values
  ('$GV_WS2','one@example.test','member','growth-invite-1','ol1','$GV_A'),
  ('$GV_WS2','two@example.test','viewer','growth-invite-2','ol2','$GV_A');" >/dev/null
if as_user "$GV_A" "insert into public.workspace_invites(workspace_id,email,role,token_hash,token_prefix,invited_by) values('$GV_WS2','three@example.test','member','growth-invite-3','ol3','$GV_A');" >/dev/null 2>&1; then fail 'Limits: Business reserved more than three seats'; else pass 'Limits: owner plus two pending invitations exhausts Business capacity'; fi
as_user "$GV_B" "select public.accept_workspace_invite('growth-invite-1');" >/dev/null
if [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.workspace_memberships where workspace_id='$GV_WS2' and status='active';")" = 2 ]; then pass 'Limits: accepting a reserved invitation does not double-count the seat'; else fail 'Limits: invitation acceptance failed'; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.plan_enforcement_controls set enforce=false;" >/dev/null

# Two independent authenticated requests compete for the last Personal wallet allowance.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.workspace_plans set plan='personal_plus' where workspace_id='$GV_WS2'; delete from public.accounts where workspace_id='$GV_WS2'; insert into public.accounts(workspace_id,name,provider,currency) select '$GV_WS2','Seed '||i,'other','RWF' from generate_series(1,4) i; update public.plan_enforcement_controls set enforce=true;" >/dev/null
as_user "$GV_A" "insert into public.accounts(workspace_id,name,provider,currency) values('$GV_WS2','Concurrent A','other','RWF');" >"$ARTIFACT_DIR/growth-concurrent-a.log" 2>&1 &
GV_PID_A=$!
as_user "$GV_A" "insert into public.accounts(workspace_id,name,provider,currency) values('$GV_WS2','Concurrent B','other','RWF');" >"$ARTIFACT_DIR/growth-concurrent-b.log" 2>&1 &
GV_PID_B=$!
GV_OK=0
if wait "$GV_PID_A"; then GV_OK=$((GV_OK+1)); fi
if wait "$GV_PID_B"; then GV_OK=$((GV_OK+1)); fi
if [ "$GV_OK" = 1 ] && [ "$(psql -d pfe_rls -t -A -c "select count(*) from public.accounts where workspace_id='$GV_WS2';")" = 5 ]; then pass 'Limits: concurrent requests cannot exceed the wallet allowance'; else fail "Limits: concurrent capacity protection failed ($GV_OK successful requests)"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.plan_enforcement_controls set enforce=false;" >/dev/null

# Governed configuration: ordinary users have no write path, and activation is four-eyes.
check_console 'Growth config: customer cannot draft experiments' "$(console_call "$GV_A" aal2 "select public.console_create_growth_presentation('Customer draft',20);")" 'not_authorized'
check_console 'Growth config: staff need MFA' "$(console_call "$CON_OWNER" aal1 "select public.console_create_growth_presentation('Test intro',20);")" 'mfa_required'
GV_CONFIG="$(console_call "$CON_OWNER" aal2 "select public.console_create_growth_presentation('Test intro',20);")"
GV_CONFIG="$(printf '%s' "$GV_CONFIG" | sed -nE 's/.*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}).*/\1/p' | tail -1)"
if [ -z "$GV_CONFIG" ]; then fail 'Growth config: no draft id'; else
  check_console 'Growth config: authors cannot activate their own draft' "$(console_call "$CON_OWNER" aal2 "select public.console_set_growth_presentation('$GV_CONFIG','active');")" 'different_approver_required'
  console_call "$CON_ADMIN" aal2 "select public.console_set_growth_presentation('$GV_CONFIG','active');" >/dev/null
  GV_VARIANT1="$(as_user "$GV_A" 'select public.get_growth_presentation();' | tail -1)"
  GV_VARIANT2="$(as_user "$GV_A" 'select public.get_growth_presentation();' | tail -1)"
  if [ "$GV_VARIANT1" = "$GV_VARIANT2" ] && [[ "$GV_VARIANT1" == *'variant'* ]]; then pass 'Growth config: variant assignment is stable'; else fail 'Growth config: unstable assignment'; fi
  console_call "$CON_ADMIN" aal2 "select public.console_set_growth_presentation('$GV_CONFIG','stopped');" >/dev/null
  if [ -z "$(as_user "$GV_A" 'select public.get_growth_presentation();' | tail -1)" ]; then pass 'Growth config: stop rolls back to default presentation'; else fail 'Growth config: stopped experiment still assigned'; fi
fi

check_console 'Growth flow: duplicate or required steps cannot enter remote ordering' "$(console_call "$CON_OWNER" aal2 "select public.console_create_growth_flow('Invalid order',0,array['account','goals','goals','providers']);")" 'invalid_question_order'
check_console 'Growth cohorts: customer access is refused' "$(console_call "$GV_A" aal2 'select public.console_growth_cohorts();')" 'not_authorized'
gv_save true
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.growth_events(user_id,event_id,event,flow_version,occurred_at) values
 ('$GV_A','cohort-start','onboarding_started',1,now()-interval '10 days'),
 ('$GV_A','cohort-complete','onboarding_completed',1,now()-interval '9 days'),
 ('$GV_A','cohort-day1','app_opened',1,now()-interval '8.5 days'),
 ('$GV_A','cohort-day7','app_opened',1,now()-interval '2.5 days');" >/dev/null
check_console 'Growth cohorts: seven-day completion has a mature consenting denominator' "$(console_call "$CON_OWNER" aal2 "select (public.console_growth_cohorts()->>'mature_completion_users')||'|'||(public.console_growth_cohorts()->>'completed_users');")" '1|1'
check_console 'Growth cohorts: D30 excludes cohorts without a complete observation window' "$(console_call "$CON_OWNER" aal2 "select (public.console_growth_cohorts()->'retention'->2->>'eligible');")" '0'

# Answer limits and owner insights (20270327000000).
gv_answers() { as_user "$GV_A" "select public.save_onboarding_growth(1,'$1','{}',null,'recommended','$GV_A',true);" >/dev/null 2>&1; }
gv_stored() { psql -d pfe_rls -t -A -c "select coalesce(answers->'$2','null'::jsonb)::text from public.onboarding_personalization where user_id='$1';"; }
# Older app builds may still send four or more: the first three are kept, never refused.
if gv_answers '{"intent":"household","challenges":["where_money_goes","momo_tracking","multiple_accounts","stay_in_budget"]}' \
  && [ "$(gv_stored "$GV_A" challenges)" = '["where_money_goes", "momo_tracking", "multiple_accounts"]' ]; then
  pass 'Growth limits: four challenges are saved as the first three, without an error'
else fail "Growth limits: four challenges gave '$(gv_stored "$GV_A" challenges)'"; fi
if gv_answers '{"intent":"household","goals":["save_more","spend_intentionally","prepare_future","organise_accounts"]}' \
  && [ "$(gv_stored "$GV_A" goals)" = '["save_more", "spend_intentionally", "prepare_future"]' ]; then
  pass 'Growth limits: four goals are saved as the first three'
else fail "Growth limits: four goals gave '$(gv_stored "$GV_A" goals)'"; fi
if gv_answers '{"intent":"household","challenges":["where_money_goes","momo_tracking","multiple_accounts"],"habits":["bank_app","momo_messages","manual_records"],"providers":["mtn_momo","airtel_money","bank","cash","other"]}' \
  && [ "$(gv_stored "$GV_A" challenges)|$(gv_stored "$GV_A" providers)" = '["where_money_goes", "momo_tracking", "multiple_accounts"]|["mtn_momo", "airtel_money", "bank", "cash", "other"]' ]; then
  pass 'Growth limits: three challenges and habits with five providers are kept as sent'
else fail 'Growth limits: three answers or five providers changed or refused'; fi
# Providers keep the limit of twelve, refused as before (and the saved answers stay).
GV_TOO_MANY="$(as_user "$GV_A" "select public.save_onboarding_growth(1,'{\"providers\":[\"mtn_momo\",\"mtn_momo\",\"mtn_momo\",\"mtn_momo\",\"mtn_momo\",\"mtn_momo\",\"mtn_momo\",\"mtn_momo\",\"mtn_momo\",\"mtn_momo\",\"mtn_momo\",\"mtn_momo\",\"mtn_momo\"]}','{}',null,'recommended','$GV_A',true);" 2>&1 || true)"
if printf '%s' "$GV_TOO_MANY" | grep -q too_many_answers && [ "$(gv_stored "$GV_A" intent)" = '"household"' ]; then pass "Growth limits: thirteen providers are refused with too_many_answers"; else fail "Growth limits: thirteen providers gave '$GV_TOO_MANY'"; fi
# A row saved before the limit keeps its answers and can still change everything else.
GV_L="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('growth-legacy@example.test') returning id;" | head -1)"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "alter table public.onboarding_personalization disable trigger growth_answers_valid;
  insert into public.onboarding_personalization(user_id,flow_version,answers) values('$GV_L',1,'{\"challenges\":[\"where_money_goes\",\"momo_tracking\",\"multiple_accounts\",\"stay_in_budget\"]}');
  alter table public.onboarding_personalization enable trigger growth_answers_valid;" >/dev/null
if as_user "$GV_L" "select public.complete_growth_paywall('$GV_L');" >/dev/null 2>&1 \
  && psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.onboarding_personalization set analytics_consent=false, selection_source='explicit' where user_id='$GV_L';" >/dev/null 2>&1 \
  && [ "$(psql -d pfe_rls -t -A -c "select jsonb_array_length(answers->'challenges') from public.onboarding_personalization where user_id='$GV_L';")" = 4 ]; then
  pass 'Growth limits: an older row with four challenges is untouched and still updatable'
else fail 'Growth limits: older over-limit row was rewritten or blocked'; fi
# Its next save, here through the legacy three-argument writer, is trimmed.
if as_user "$GV_L" "select public.save_onboarding_personalization(1,'{\"habits\":[\"bank_app\",\"momo_messages\",\"manual_records\",\"no_tracking\",\"other_app\"]}','{}');" >/dev/null 2>&1 \
  && [ "$(gv_stored "$GV_L" habits)" = '["bank_app", "momo_messages", "manual_records"]' ]; then
  pass 'Growth limits: the legacy writer also keeps the first three'
else fail "Growth limits: legacy writer gave '$(gv_stored "$GV_L" habits)'"; fi
GV_TRIM_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated','public.trim_growth_answers(jsonb)','execute')||'|'||(public.trim_growth_answers('{\"providers\":[\"bank\",\"cash\",\"other\",\"mtn_momo\"],\"goals\":\"x\"}'::jsonb)::text);")"
if [ "$GV_TRIM_ACL" = 'false|{"goals": "x", "providers": ["bank", "cash", "other", "mtn_momo"]}' ]; then pass 'Growth limits: trimming is internal and leaves providers and malformed values for the validator'; else fail "Growth limits: trim gave '$GV_TRIM_ACL'"; fi

# Seven consenting people inside the window, one outside it and one without consent.
GV_PEOPLE=()
for i in 1 2 3 4 5 6 7 8; do GV_PEOPLE+=("$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('growth-insight-$i@example.test') returning id;" | head -1)"); done
for i in 0 1 2 3 4 5; do
  extra=''; [ "$i" -lt 2 ] && extra=',"other"'
  challenge='"recurring_expenses"'; [ "$i" -lt 2 ] && challenge='"recurring_expenses","stay_in_budget"'
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.onboarding_personalization(user_id,flow_version,answers,analytics_consent) values('${GV_PEOPLE[$i]}',1,'{\"intent\":\"business\",\"challenges\":[$challenge],\"providers\":[\"mtn_momo\",\"airtel_money\",\"bank\",\"cash\"$extra]}',true);" >/dev/null
done
# One more recurring_expenses only from a person outside the window, and one who did not consent.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.onboarding_personalization(user_id,flow_version,answers,analytics_consent,updated_at) values
  ('${GV_PEOPLE[6]}',1,'{\"intent\":\"business\",\"challenges\":[\"stay_in_budget\"]}',true,now()-interval '200 days'),
  ('${GV_PEOPLE[7]}',1,'{\"intent\":\"business\",\"challenges\":[\"stay_in_budget\"]}',false,now());" >/dev/null
check_console 'Onboarding insights: a customer is refused' "$(console_call "$GV_A" aal2 'select public.console_onboarding_answer_insights(90);')" 'not_authorized'
check_console 'Onboarding insights: staff need MFA' "$(console_call "$CON_OWNER" aal1 'select public.console_onboarding_answer_insights(90);')" 'mfa_required'
gv_pick() { console_call "$CON_OWNER" aal2 "select coalesce(o->>'people','hidden') from jsonb_array_elements(public.console_onboarding_answer_insights(90)->'questions') q, jsonb_array_elements(q->'options') o where q->>'question'='$1' and o->>'id'='$2';" | awk '{print $NF}'; }
GV_INSIGHT="$(gv_pick intent business)|$(gv_pick challenges recurring_expenses)|$(gv_pick challenges stay_in_budget)|$(gv_pick intent household)"
if [ "$GV_INSIGHT" = '6|6|hidden|hidden' ]; then pass 'Onboarding insights: counts only consenting people in the window and hides counts under three'; else fail "Onboarding insights: counts were '$GV_INSIGHT' (expected 6|6|hidden|hidden)"; fi
GV_PROVIDERS="$(gv_pick providers other)|$(gv_pick providers mtn_momo)|$(gv_pick providers bank)"
# GV_A also chose all five providers above: four options have 7, "other" has 3. Several answers
# each, so nothing adds up and every count of 3 or more shows (stay_in_budget, 2, is hidden above).
if [ "$GV_PROVIDERS" = '3|7|7' ]; then pass 'Onboarding insights: a count of exactly three shows'; else fail "Onboarding insights: providers were '$GV_PROVIDERS' (expected 3|7|7)"; fi
GV_MIN="$(console_call "$CON_OWNER" aal2 "select public.console_onboarding_answer_insights(90)->>'minimum_count';" | awk '{print $NF}')"
if [ "$GV_MIN" = 3 ]; then pass 'Onboarding insights: the minimum count reported to the console is three'; else fail "Onboarding insights: minimum_count '$GV_MIN'"; fi
# Twenty more people 100 days ago, five for each of four intents: in a 120-day window household
# (GV_A alone) is the only hidden intent, so the next-smallest (personal_finances, 5) goes too.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "with u as (insert into auth.users(email) select 'growth-intent-'||i||'@example.test' from generate_series(1,20) i returning id)
  insert into public.onboarding_personalization(user_id,flow_version,answers,analytics_consent,updated_at)
  select id,1,jsonb_build_object('intent',(array['personal_finances','understand_spending','multiple_wallets','build_habits'])[1+((row_number() over ())-1)::int%4]),true,now()-interval '100 days' from u;" >/dev/null
gv_pick120() { console_call "$CON_OWNER" aal2 "select coalesce(o->>'people','hidden') from jsonb_array_elements(public.console_onboarding_answer_insights(120)->'questions') q, jsonb_array_elements(q->'options') o where q->>'question'='intent' and o->>'id'='$1';" | awk '{print $NF}'; }
GV_COMPLEMENT="$(gv_pick120 household)|$(gv_pick120 personal_finances)|$(gv_pick120 understand_spending)|$(gv_pick120 business)"
if [ "$GV_COMPLEMENT" = 'hidden|hidden|5|6' ]; then pass 'Onboarding insights: a lone hidden intent also hides the next-smallest, so it cannot be subtracted out'; else fail "Onboarding insights: intents were '$GV_COMPLEMENT' (expected hidden|hidden|5|6)"; fi
# Someone who skipped every question but agreed to measurement answered nothing: not a respondent.
GV_S="$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('growth-skipper@example.test') returning id;" | head -1)"
as_user "$GV_S" "select public.save_onboarding_growth(1,'{}','{}','{\"plan\":\"personal\",\"interval\":\"monthly\"}','recommended','$GV_S',true);" >/dev/null
GV_EXPECTED="$(psql -d pfe_rls -t -A -c "select count(*) from public.onboarding_personalization where analytics_consent and updated_at>=now()-interval '90 days' and answers <> '{}'::jsonb;")"
GV_WITH_EMPTY="$(psql -d pfe_rls -t -A -c "select count(*) from public.onboarding_personalization where analytics_consent and updated_at>=now()-interval '90 days';")"
GV_RESPONDENTS="$(console_call "$CON_OWNER" aal2 "select public.console_onboarding_answer_insights(90)->>'respondents';" | awk '{print $NF}')"
if [ "$GV_RESPONDENTS" = "$GV_EXPECTED" ] && [ "$GV_EXPECTED" -ge 7 ] && [ "$GV_WITH_EMPTY" -gt "$GV_EXPECTED" ]; then pass 'Onboarding insights: respondents are the consenting people in the window who answered something'; else fail "Onboarding insights: respondents '$GV_RESPONDENTS', expected '$GV_EXPECTED' (of $GV_WITH_EMPTY consenting)"; fi
GV_INSIGHT_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('anon','public.console_onboarding_answer_insights(integer)','execute')||'|'||has_function_privilege('authenticated','public.console_onboarding_answer_insights(integer)','execute');")"
if [ "$GV_INSIGHT_ACL" = 'false|true' ]; then pass 'Onboarding insights: anon cannot call it; signed-in callers still meet console_assert'; else fail "Onboarding insights: grants '$GV_INSIGHT_ACL'"; fi

# Skip funnel (20270327000000): who left the questions for sign-up, and from where.
check_console 'Skip funnel: a customer is refused' "$(console_call "$GV_A" aal2 'select public.console_onboarding_skip_funnel(90);')" 'not_authorized'
check_console 'Skip funnel: staff need MFA' "$(console_call "$CON_OWNER" aal1 'select public.console_onboarding_skip_funnel(90);')" 'mfa_required'
# Four people skipped from the welcome (one of them twice), two from the example; one from goals (a
# screen that no longer offers it) and a malformed step are ignored; five answered everything; one
# welcome skip is older than the window.
GV_F=()
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14; do GV_F+=("$(psql -d pfe_rls -t -A -c "insert into auth.users(email) values('growth-funnel-$i@example.test') returning id;" | head -1)"); done
gv_ev() { printf "('%s','%s','%s',1,'{\"step\":\"%s\"}',%s)" "$1" "$2" "$3" "$4" "${5:-now()}"; }
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.growth_events(user_id,event_id,event,flow_version,props,occurred_at) values
  $(gv_ev "${GV_F[0]}" s1 onboarding_step_skipped intro_from_welcome), $(gv_ev "${GV_F[0]}" s1b onboarding_step_skipped intro_from_welcome),
  $(gv_ev "${GV_F[1]}" s2 onboarding_step_skipped intro_from_welcome), $(gv_ev "${GV_F[2]}" s3 onboarding_step_skipped intro_from_welcome),
  $(gv_ev "${GV_F[3]}" s4 onboarding_step_skipped intro_from_welcome),
  $(gv_ev "${GV_F[4]}" s5 onboarding_step_skipped intro_from_value), $(gv_ev "${GV_F[5]}" s6 onboarding_step_skipped intro_from_value),
  $(gv_ev "${GV_F[6]}" s7 onboarding_step_skipped intro_from_goals), $(gv_ev "${GV_F[7]}" s8 onboarding_step_skipped intro_from_goals),
  $(gv_ev "${GV_F[8]}" d1 onboarding_step_completed intro), $(gv_ev "${GV_F[9]}" d2 onboarding_step_completed intro),
  $(gv_ev "${GV_F[10]}" d3 onboarding_step_completed intro), $(gv_ev "${GV_F[11]}" d4 onboarding_step_completed intro),
  $(gv_ev "${GV_F[12]}" d5 onboarding_step_completed intro), $(gv_ev "${GV_F[12]}" q5 onboarding_step_completed goals),
  $(gv_ev "${GV_F[13]}" old onboarding_step_skipped intro_from_welcome "now()-interval '200 days'"),
  $(gv_ev "${GV_F[13]}" odd onboarding_step_skipped intro_from_nowhere);" >/dev/null
gv_way() { console_call "$CON_OWNER" aal2 "select coalesce((select coalesce(x->>'people','hidden') from jsonb_array_elements(public.console_onboarding_skip_funnel(90)->'skips') x where x->>'screen'='$1'),'absent');" | awk '{print $NF}'; }
GV_DONE="$(console_call "$CON_OWNER" aal2 "select coalesce(public.console_onboarding_skip_funnel(90)->>'completed','hidden');" | awk '{print $NF}')"
GV_FUNNEL="$GV_DONE|$(gv_way welcome)|$(gv_way value)|$(gv_way goals)"
# Each person leaves one way, so the counts add up: the example (2) is hidden, and so is the
# next-smallest (the welcome, 4), so it cannot be worked out from the others. goals is not listed at all.
if [ "$GV_FUNNEL" = '5|hidden|hidden|absent' ]; then pass 'Skip funnel: distinct people in the window, a lone small count hides the next-smallest too'; else fail "Skip funnel: got '$GV_FUNNEL' (expected 5|hidden|hidden|absent)"; fi
GV_SCREENS="$(console_call "$CON_OWNER" aal2 "select string_agg(x->>'screen',',') from jsonb_array_elements(public.console_onboarding_skip_funnel(90)->'skips') x;" | awk '{print $NF}')"
if [ "$GV_SCREENS" = 'welcome,value' ]; then pass 'Skip funnel: the two screens that offer the skip, in walking order, and no other'; else fail "Skip funnel: screens '$GV_SCREENS'"; fi
GV_FUNNEL_400="$(console_call "$CON_OWNER" aal2 "select x->>'people' from jsonb_array_elements(public.console_onboarding_skip_funnel(400)->'skips') x where x->>'screen'='welcome';" | awk '{print $NF}')"
if [ "$GV_FUNNEL_400" = 5 ]; then pass 'Skip funnel: the window decides which skips count'; else fail "Skip funnel: 400-day welcome '$GV_FUNNEL_400'"; fi
GV_FUNNEL_ACL="$(psql -d pfe_rls -t -A -c "select has_function_privilege('anon','public.console_onboarding_skip_funnel(integer)','execute')||'|'||has_function_privilege('authenticated','public.console_onboarding_skip_funnel(integer)','execute');")"
if [ "$GV_FUNNEL_ACL" = 'false|true' ]; then pass 'Skip funnel: anon cannot call it; signed-in callers still meet console_assert'; else fail "Skip funnel: grants '$GV_FUNNEL_ACL'"; fi

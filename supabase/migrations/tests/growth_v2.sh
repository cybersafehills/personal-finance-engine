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

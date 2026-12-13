# Sourced by run_migration_tests.sh on disposable pfe_rls only, after the
# console and financial-experience sections (needs CON_OWNER, CON_OWNER2,
# CON_ADMIN, CON_SUPPORT, console_call, check_console, check_console_ok).
echo "=== Notification engagement: policy gate, templates, push privacy, milestones ==="
NE_USER1="00000000-0000-4000-8000-000000008001"
NE_USER2="00000000-0000-4000-8000-000000008002"
NE_USER3="00000000-0000-4000-8000-000000008003"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into auth.users(id,email,email_confirmed_at) values
 ('$NE_USER1','ne1@example.test',now()), ('$NE_USER2','ne2@example.test',now()), ('$NE_USER3','ne3@example.test',now());" >/dev/null
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.profiles set timezone='Africa/Kigali', locale='en' where id in ('$NE_USER1','$NE_USER3'); update public.profiles set timezone='America/New_York', locale='en' where id='$NE_USER2';" >/dev/null
NE_WS1="$(psql -d pfe_rls -t -A -c "select id from public.workspaces where created_by='$NE_USER1' and kind='personal' limit 1;")"
if [ -n "$NE_WS1" ]; then pass "engagement: new users get a personal Space (precondition)"; else fail "engagement: no personal Space for test user"; fi
ne_q() { psql -d pfe_rls -t -A -c "$1" 2>&1 | tr -d '\n'; }
ne_send() { ne_q "select public.send_engagement_notification('$1','$2','$3','{}'::jsonb,'$4'::timestamptz);"; }
NE_NOON="2027-03-10 10:00:00+00"   # 12:00 in Kigali

# --- shipped dark ---------------------------------------------------------
if [ "$(ne_q "select count(*) from public.notification_campaigns where status <> 'draft';")" = "0" ] \
   && [ "$(ne_q "select count(*) from public.notification_templates where status <> 'draft';")" = "0" ] \
   && [ "$(ne_q "select count(*) from public.notification_controls where enabled and key in ('engagement','engagement_push') or enabled and key like 'capability.%';")" = "0" ]; then
  pass "engagement: seeded library is draft-only and every switch ships off"
else fail "engagement: something shipped active"; fi
if [ "$(ne_q "select count(*) from public.notification_templates where locale='rw' and translation_reviewed;")" = "0" ]; then pass "engagement: Kinyarwanda drafts are unreviewed"; else fail "engagement: rw marked reviewed"; fi

# --- privilege boundaries -----------------------------------------------------
check_console "engagement: clients cannot call the send function" "$(console_call "$NE_USER1" aal1 "select public.send_engagement_notification('$NE_USER1','money_moments','mm_money_story');")" "permission denied"
check_console "engagement: clients cannot read templates directly" "$(console_call "$NE_USER1" aal1 "select count(*) from public.notification_templates;")" "permission denied"
check_console "engagement: clients cannot read controls directly" "$(console_call "$NE_USER1" aal1 "select count(*) from public.notification_controls;")" "permission denied"
check_console "engagement: non-staff cannot read the console overview" "$(console_call "$NE_USER1" aal2 "select public.console_notification_overview();")" "not_authorized"
check_console "engagement: staff at aal1 need MFA for the overview" "$(console_call "$CON_OWNER" aal1 "select public.console_notification_overview();")" "mfa_required"
check_console "engagement: overview returns real counts and metric definitions" "$(console_call "$CON_OWNER" aal2 "select public.console_notification_overview();")" "NOT confirmed device delivery"
# Every console list the Notifications page loads must actually run: the page
# shows nothing at all if any one of them errors (20270209000200).
check_console "engagement: console campaigns list loads with template counts" "$(console_call "$CON_OWNER" aal2 "select public.console_notification_campaigns();")" '"templates": [{]"'
check_console "engagement: console templates list loads" "$(console_call "$CON_OWNER" aal2 "select public.console_notification_templates(null);")" '"template_key"'
check_console "engagement: console experiments list loads" "$(console_call "$CON_OWNER" aal2 "select public.console_notification_experiments();")" '\['

# --- approval workflow ----------------------------------------------------------
check_console "engagement: support cannot author templates" "$(console_call "$CON_SUPPORT" aal2 "select public.console_notification_template_save('t_support_try','en','money_moments','Hi','There','overview','informative');")" "not_authorized"
NE_TPL="$(console_call "$CON_ADMIN" aal2 "select public.console_notification_template_save('mm_custom_check','en','money_moments','A quick check','Open your overview.','overview','informative');" | uuid_of)"
if [ -n "$NE_TPL" ]; then pass "engagement: admin can draft a template"; else fail "engagement: template draft failed"; fi
check_console_ok "engagement: author submits the template" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_template_submit('$NE_TPL');")"
check_console "engagement: author cannot approve (no approve permission)" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_template_decide('$NE_TPL','approve');")" "not_authorized"
check_console "engagement: owner approves another person's template" "$(console_call "$CON_OWNER" aal2 "select public.console_notification_template_decide('$NE_TPL','approve');")" "approved"
NE_TPL_OWN="$(console_call "$CON_OWNER" aal2 "select public.console_notification_template_save('mm_owner_authored','en','money_moments','Owner draft','Open your overview.','overview','informative');" | uuid_of)"
console_call "$CON_OWNER" aal2 "select public.console_notification_template_submit('$NE_TPL_OWN');" >/dev/null
check_console "engagement: nobody approves their own template" "$(console_call "$CON_OWNER" aal2 "select public.console_notification_template_decide('$NE_TPL_OWN','approve');")" "separation_of_duties"

# --- second person on content nobody authored (20270216000000) ---------------
NE_SEED_TPL="$(ne_q "select id from public.notification_templates where campaign_key='money_moments' and status='draft' and created_by is null and locale='en' order by template_key desc limit 1;")"
console_call "$CON_OWNER" aal2 "select public.console_notification_template_submit('$NE_SEED_TPL');" >/dev/null
check_console "separation: the submitter cannot approve a seeded template" "$(console_call "$CON_OWNER" aal2 "select public.console_notification_template_decide('$NE_SEED_TPL','approve');")" "separation_of_duties"
check_console "separation: another owner approves the seeded template" "$(console_call "$CON_OWNER2" aal2 "select public.console_notification_template_decide('$NE_SEED_TPL','approve');")" "approved"
ne_q "insert into public.notification_campaigns (campaign_key, series, name) values ('ne_sep_submit','financial_awareness','Separation submit'), ('ne_sep_edit','financial_awareness','Separation edit');" >/dev/null
console_call "$CON_OWNER" aal2 "select public.console_notification_campaign_submit('ne_sep_submit');" >/dev/null
check_console "separation: the submitter cannot approve an unauthored campaign" "$(console_call "$CON_OWNER" aal2 "select public.console_notification_campaign_decide('ne_sep_submit','approve');")" "separation_of_duties"
check_console "separation: the list marks it as not theirs to decide" "$(console_call "$CON_OWNER" aal2 "select c->>'created_by_me' from jsonb_array_elements(public.console_notification_campaigns()) c where c->>'campaign_key'='ne_sep_submit';")" "true"
check_console "separation: another owner approves the unauthored campaign" "$(console_call "$CON_OWNER2" aal2 "select public.console_notification_campaign_decide('ne_sep_submit','approve');")" "approved"
console_call "$CON_OWNER" aal2 "select public.console_notification_campaign_save('ne_sep_edit','financial_awareness','Separation edit',null,0,array['en'],null,1,72,'everyone');" >/dev/null
console_call "$CON_ADMIN" aal2 "select public.console_notification_campaign_submit('ne_sep_edit');" >/dev/null
check_console "separation: an editor cannot approve what someone else submitted" "$(console_call "$CON_OWNER" aal2 "select public.console_notification_campaign_decide('ne_sep_edit','approve');")" "separation_of_duties"
check_console "separation: the database refuses a contributor as approver" "$(ne_q "update public.notification_campaigns set approved_by='$CON_OWNER' where campaign_key='ne_sep_edit';")" "approver_not_contributor"
console_call "$CON_OWNER2" aal2 "select public.console_notification_campaign_decide('ne_sep_edit','reject');" >/dev/null
check_console "engagement: approved template content is frozen" "$(ne_q "update public.notification_templates set body='changed' where id='$NE_TPL';")" "approved_template_is_immutable"
check_console "engagement: approved template cannot be deleted" "$(ne_q "delete from public.notification_templates where id='$NE_TPL';")" "approved_template_is_immutable"
NE_BAD="$(console_call "$CON_ADMIN" aal2 "select public.console_notification_template_save('mm_bad_var','en','money_moments','Hi {foo}','Body','overview','informative');" | uuid_of)" || true
check_console "engagement: unknown template variable cannot be submitted" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_template_submit('$NE_BAD');")" "unknown_variable"
NE_AMT_OUT="$(console_call "$CON_ADMIN" aal2 "select public.console_notification_template_save('mm_bad_amount','en','money_moments','You spent','Send 5,000 RWF now','overview','informative');")" || true
NE_AMT="$(printf '%s' "$NE_AMT_OUT" | uuid_of)"
check_console "engagement: embedded money amounts are refused" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_template_submit('$NE_AMT');")" "embedded_amount"
NE_DEST="$(console_call "$CON_ADMIN" aal2 "select public.console_notification_template_save('mm_bad_dest','en','money_moments','Hi','Body','https://evil.example','informative');" | uuid_of)" || true
check_console "engagement: a URL is not a valid destination" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_template_submit('$NE_DEST');")" "invalid_destination"
check_console "engagement: protective copy cannot be Fold-voiced" "$(ne_q "insert into public.notification_templates(template_key,locale,campaign_key,title,body,style,fold_voiced) values('x_prot','en','fold_says','Security','Review','protective',true);")" "violates check constraint"
check_console "engagement: non-English needs a reviewed translation to approve" "$(ne_q "update public.notification_templates set status='approved', approved_at=now() where template_key='mm_money_story' and locale='rw';")" "violates check constraint"
check_console "engagement: campaign cannot go live without an approved template" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_campaign_set_status('fold_says','active');")" "invalid_transition"
check_console_ok "engagement: author submits a campaign" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_campaign_submit('money_moments');")"
check_console "engagement: admin cannot approve a campaign" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_campaign_decide('money_moments','approve');")" "not_authorized"
check_console "engagement: owner approves the campaign" "$(console_call "$CON_OWNER" aal2 "select public.console_notification_campaign_decide('money_moments','approve');")" "approved"
# Approve the remaining English money_moments templates (superuser shortcut for fixtures).
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.notification_templates set status='approved', approved_at=now() where campaign_key='money_moments' and locale='en' and status='draft' and template_key not like 'mm\_bad%';" >/dev/null
check_console "engagement: campaign goes active once a template is approved" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_campaign_set_status('money_moments','active');")" "active"

# --- the gate -----------------------------------------------------------------
if [ "$(ne_send "$NE_USER1" money_moments mm_money_story "$NE_NOON")" = "engagement_disabled" ]; then pass "engagement: master switch off creates nothing"; else fail "engagement: master switch ignored"; fi
check_console "engagement: admin cannot flip the master switch" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_set_control('engagement', true);")" "not_authorized"
check_console "engagement: owner can enable the master switch" "$(console_call "$CON_OWNER" aal2 "select public.console_notification_set_control('engagement', true);")" "enabled"
if [ "$(ne_send "$NE_USER1" money_moments mm_money_story "2027-03-10 20:00:00+00")" = "quiet_hours" ]; then pass "engagement: 22:00 Kigali is quiet hours"; else fail "engagement: quiet hours not enforced"; fi
if [ "$(ne_send "$NE_USER1" money_moments mm_money_story "2027-03-10 07:30:00+00")" = "outside_window" ]; then pass "engagement: 09:30 Kigali is outside the 10-18 window"; else fail "engagement: send window not enforced"; fi
if [ "$(ne_send "$NE_USER1" money_moments mm_money_story "$NE_NOON")" = "sent" ]; then pass "engagement: eligible user receives one notification at noon local"; else fail "engagement: eligible send failed"; fi
if [ "$(ne_send "$NE_USER1" money_moments mm_money_story "$NE_NOON")" = "campaign_cap" ]; then pass "engagement: campaign weekly cap blocks a second send"; else fail "engagement: campaign cap missing"; fi
if [ "$(ne_q "select count(*) from public.notifications where user_id='$NE_USER1' and campaign_key='money_moments';")" = "1" ]; then pass "engagement: exactly one row exists after a retry"; else fail "engagement: duplicate row"; fi
if [ "$(ne_send "$NE_USER1" money_moments mm_money_story "2027-03-10 10:00:00+00")" != "sent" ] && [ "$(ne_q "select count(*) from public.notification_suppressions where user_id='$NE_USER1' and reason='campaign_cap';")" = "2" ]; then pass "engagement: suppression is recorded with its reason"; else fail "engagement: suppression not recorded"; fi
# Time zones and DST: same UTC instant, different local rule.
if [ "$(ne_send "$NE_USER2" money_moments mm_money_story "2027-03-13 11:30:00+00")" = "quiet_hours" ]; then pass "engagement: New York 06:30 EST is quiet hours"; else fail "engagement: tz (pre-DST) wrong"; fi
if [ "$(ne_send "$NE_USER2" money_moments mm_money_story "2027-03-15 11:30:00+00")" = "outside_window" ]; then pass "engagement: after US DST the same UTC time is 07:30 EDT (not quiet)"; else fail "engagement: DST shift not honoured"; fi
# Global weekly cap across campaigns.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.notifications(workspace_id,user_id,event_key,channel,title,engagement,campaign_key,created_at)
  select w.id,'$NE_USER3','engagement.campaign','in_app','x',true,'other_campaign', '2027-03-08 10:00:00+00'::timestamptz + (g||' hours')::interval
  from public.workspaces w, generate_series(0,2) g where w.created_by='$NE_USER3' and w.kind='personal';" >/dev/null
if [ "$(ne_send "$NE_USER3" money_moments mm_money_story "$NE_NOON")" = "weekly_cap" ]; then pass "engagement: global weekly cap (3) holds across campaigns"; else fail "engagement: global cap missing"; fi
# Opt-out.
check_console_ok "engagement: user can opt out of engagement" "$(console_call "$NE_USER3" aal1 "select public.set_my_notification_settings(false);")"
if [ "$(ne_send "$NE_USER3" money_moments mm_money_story "$NE_NOON")" = "user_opted_out" ]; then pass "engagement: opted-out user gets nothing"; else fail "engagement: opt-out ignored"; fi
check_console "engagement: invalid push privacy mode is refused" "$(console_call "$NE_USER3" aal1 "select public.set_my_notification_settings(null,null,null,'everything');")" "invalid_push_privacy"
NE_LEAK="$(console_call "$NE_USER2" aal1 "select count(*) from public.user_notification_settings where user_id='$NE_USER1';")"
if printf '%s' "$NE_LEAK" | grep -q "permission denied" || [ "$(printf '%s' "$NE_LEAK" | awk '{print $NF}')" = "0" ]; then pass "engagement: another user's settings are invisible"; else fail "engagement: settings leaked (got: $NE_LEAK)"; fi
# Simplified USSD wording: the draft passes the lint, and the seeded campaign no longer needs the capability.
if [ "$(ne_q "select count(*) from public.notification_templates where template_key='l182_still_dialing' and locale='en' and title='No more long USSD process' and cardinality(public.notification_template_problems(title, body, destination)) = 0")" = "1" ]; then pass "engagement: the simple USSD wording is in and passes the lint"; else fail "engagement: simple USSD wording missing or fails lint"; fi
if [ "$(ne_q "select count(*) from public.notification_campaigns where campaign_key='life_after_182' and requires_capability is null")" = "1" ]; then pass "engagement: Life After *182# no longer needs the Mobile Money capability by default"; else fail "engagement: Life After *182# still requires the capability"; fi
# Capability gate mechanism: a campaign that requires a capability cannot send while it is off.
# (Life After *182# no longer requires it by default; the gate is re-applied here to prove it works.)
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.notification_templates set status='approved', approved_at=now() where template_key='l182_less_dialing' and locale='en'; update public.notification_campaigns set status='active', approved_at=now(), requires_capability='capability.mobile_money_pay' where campaign_key='life_after_182';" >/dev/null
if [ "$(ne_send "$NE_USER1" life_after_182 l182_less_dialing "2027-03-20 10:00:00+00")" = "capability_unavailable" ]; then pass "engagement: Life After *182# is blocked until Mobile Money is verified"; else fail "engagement: capability gate missing"; fi
# Campaign pause revalidation.
console_call "$CON_ADMIN" aal2 "select public.console_notification_campaign_set_status('money_moments','paused');" >/dev/null
if [ "$(ne_send "$NE_USER1" money_moments mm_money_story "2027-03-25 10:00:00+00")" = "campaign_inactive" ]; then pass "engagement: paused campaign creates nothing"; else fail "engagement: pause ignored"; fi
console_call "$CON_ADMIN" aal2 "select public.console_notification_campaign_set_status('money_moments','active');" >/dev/null

# --- bounded campaign run ---------------------------------------------------------
NE_RUN="$(ne_q "select public.run_engagement_campaign('money_moments', 50, null, '2027-04-01 10:00:00+00')::jsonb ->> 'sent';")"
if [ "$NE_RUN" -ge 1 ] 2>/dev/null; then pass "engagement: campaign run creates notifications for eligible users"; else fail "engagement: campaign run sent nothing ($NE_RUN)"; fi
NE_RUN2="$(ne_q "select public.run_engagement_campaign('money_moments', 50, null, '2027-04-01 10:00:00+00')::jsonb ->> 'sent';")"
if [ "$NE_RUN2" = "0" ]; then pass "engagement: re-running the same instant sends nothing new"; else fail "engagement: campaign run not idempotent ($NE_RUN2)"; fi
if [ "$(ne_q "select count(*) from public.notifications where campaign_key='money_moments' and user_id='$NE_USER3' and created_at='2027-04-01 10:00:00+00';")" = "0" ]; then pass "engagement: campaign run skips opted-out users"; else fail "engagement: run messaged an opted-out user"; fi

NE_TICK="$(ne_q "select public.run_active_engagement_campaigns(2, 50, '2027-04-08 10:00:00+00')::text;")"
if printf '%s' "$NE_TICK" | grep -q "money_moments" && ! printf '%s' "$NE_TICK" | grep -Eq "life_after_182\": [1-9]"; then pass "engagement: the scheduler tick runs active campaigns and never the capability-blocked one"; else fail "engagement: scheduler tick wrong ($NE_TICK)"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.notification_controls set enabled=false where key='engagement';" >/dev/null
if printf '%s' "$(ne_q "select public.run_active_engagement_campaigns(2, 50, '2027-04-15 10:00:00+00')::text;")" | grep -q "engagement_disabled"; then pass "engagement: the kill switch stops the scheduler tick"; else fail "engagement: kill switch ignored by tick"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.notification_controls set enabled=true where key='engagement';" >/dev/null

# --- experiments ----------------------------------------------------------------------
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.notification_experiments(experiment_key,campaign_key,hypothesis,primary_metric,control_pct,variants,status)
  values('mm_wording','money_moments','Shorter wording gets more reviews of the overview','overview_visit_within_24h',50,'[{\"template_key\":\"mm_a_moment\",\"weight\":1},{\"template_key\":\"mm_know_where\",\"weight\":1}]','running');" >/dev/null
NE_V1="$(ne_q "select public.notification_assign_variant('mm_wording','$NE_USER1');")"
NE_V1B="$(ne_q "select public.notification_assign_variant('mm_wording','$NE_USER1');")"
if [ -n "$NE_V1" ] && [ "$NE_V1" = "$NE_V1B" ] && [ "$(ne_q "select count(*) from public.notification_experiment_assignments where experiment_key='mm_wording' and user_id='$NE_USER1';")" = "1" ]; then pass "experiments: a user keeps the variant they were first given"; else fail "experiments: unstable assignment"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.notification_experiments set status='stopped' where experiment_key='mm_wording';" >/dev/null

# --- push: dispatch-time revalidation and lock-screen privacy -------------------------------
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.push_devices(user_id,expo_push_token,platform,created_at) values('$NE_USER1','ExponentPushToken[ne-test-token-1]','android', now()-interval '30 days');
  delete from public.notifications where user_id='$NE_USER1';
  insert into public.notifications(workspace_id,user_id,event_key,channel,title,body,engagement,campaign_key,push_safe)
    values('$NE_WS1','$NE_USER1','engagement.campaign','in_app','A moment for your money.','Your financial overview is waiting for you.',true,'money_moments',true);
  insert into public.notifications(workspace_id,user_id,event_key,channel,title,body)
    values('$NE_WS1','$NE_USER1','transaction.large','in_app','Large payment of 250,000 RWF','From Jane Doe');" >/dev/null
NE_CLAIM() { ne_q "select string_agg(title || '|' || coalesce(body,''), ' ## ' order by title) from public.claim_notification_pushes(gen_random_uuid(), 50, 300);"; }
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.user_notification_settings set quiet_hours_enabled=false where user_id='$NE_USER1'; insert into public.user_notification_settings(user_id,quiet_hours_enabled) values('$NE_USER1',false) on conflict(user_id) do update set quiet_hours_enabled=false;" >/dev/null
NE_C1="$(NE_CLAIM)"
if printf '%s' "$NE_C1" | grep -q "OneLedger|You have a new notification" && ! printf '%s' "$NE_C1" | grep -q "250,000\|Jane"; then pass "push: amounts and names never reach the lock screen by default"; else fail "push: sensitive text in default payload ($NE_C1)"; fi
if printf '%s' "$NE_C1" | grep -q "A moment for your money"; then fail "push: engagement pushed while push is not enabled"; else pass "push: engagement is not pushed until switch and user both opt in"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.notifications set push_claim_token=null, push_claimed_at=null, push_attempts=0 where user_id='$NE_USER1'; update public.notification_controls set enabled=true where key='engagement_push'; update public.user_notification_settings set engagement_push_enabled=true where user_id='$NE_USER1';" >/dev/null
NE_C2="$(NE_CLAIM)"
if printf '%s' "$NE_C2" | grep -q "A moment for your money.|Your financial overview"; then pass "push: opted-in engagement push is claimed with its authored copy"; else fail "push: opted-in engagement push missing ($NE_C2)"; fi
# Scenario B: opt out after the row exists; nothing is dispatched.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.notifications set push_claim_token=null, push_claimed_at=null, push_attempts=0 where user_id='$NE_USER1';" >/dev/null
console_call "$NE_USER1" aal1 "select public.set_my_notification_settings(false);" >/dev/null
NE_C3="$(NE_CLAIM)"
if printf '%s' "$NE_C3" | grep -q "A moment for your money"; then fail "push: opt-out after creation still pushed"; else pass "push: opting out after creation stops the push"; fi
console_call "$NE_USER1" aal1 "select public.set_my_notification_settings(true, true, null, 'detailed');" >/dev/null
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.notifications set push_claim_token=null, push_claimed_at=null, push_attempts=0 where user_id='$NE_USER1';" >/dev/null
NE_C4="$(NE_CLAIM)"
if printf '%s' "$NE_C4" | grep -q "Large payment of 250,000 RWF"; then pass "push: detailed mode is an explicit opt-in to full text"; else fail "push: detailed mode not honoured ($NE_C4)"; fi
# Quiet hours at dispatch: non-essential waits, security/transactional does not.
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.user_notification_settings(user_id,quiet_hours_enabled,quiet_start,quiet_end) values('$NE_USER1',true,'00:00','23:59') on conflict(user_id) do update set quiet_hours_enabled=true, quiet_start='00:00', quiet_end='23:59';
  update public.notifications set push_claim_token=null, push_claimed_at=null, push_attempts=0 where user_id='$NE_USER1';
  insert into public.notifications(workspace_id,user_id,event_key,channel,title) values('$NE_WS1','$NE_USER1','insight.forecast_update','in_app','Forecast changed');" >/dev/null
NE_C5="$(NE_CLAIM)"
if printf '%s' "$NE_C5" | grep -q "Large payment"; then pass "push: transactional alerts ignore quiet hours"; else fail "push: transactional blocked by quiet hours"; fi
if [ "$(ne_q "select count(*) from public.claim_notification_pushes(gen_random_uuid(),50,300) where event_key='insight.forecast_update';")" = "0" ]; then pass "push: optional insights wait for quiet hours to end"; else fail "push: insight ignored quiet hours"; fi

# --- dedupe + savings milestones --------------------------------------------------------------
if [ "$(ne_q "select public.enqueue_notification_once('$NE_WS1', array['$NE_USER1']::uuid[], 'goal.milestone', 'T', 'B', null, null, 'dedupe-test-1') + public.enqueue_notification_once('$NE_WS1', array['$NE_USER1']::uuid[], 'goal.milestone', 'T', 'B', null, null, 'dedupe-test-1');")" = "1" ]; then pass "notifications: the same dedupe key creates one row"; else fail "notifications: dedupe broken"; fi
NE_GOAL="$(ne_q "insert into public.financial_goals(workspace_id,goal_type,name,currency,target_amount_minor,created_by) values('$NE_WS1','general_savings','Rainy day','RWF',100000,'$NE_USER1') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
ne_contrib() { psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.goal_contributions(goal_id,workspace_id,amount_minor,source) values('$NE_GOAL','$NE_WS1',$1,'manual');" >/dev/null; }
ne_ms() { ne_q "select count(*) from public.notifications where user_id='$NE_USER1' and event_key='goal.milestone' and resource_id='$NE_GOAL' and channel='in_app';"; }
ne_contrib 10000
if [ "$(ne_ms)" = "0" ]; then pass "goals: 10% creates no milestone"; else fail "goals: premature milestone"; fi
ne_contrib 20000
if [ "$(ne_ms)" = "1" ]; then pass "goals: crossing 25% creates one milestone"; else fail "goals: 25% milestone missing"; fi
ne_contrib 5000
if [ "$(ne_ms)" = "1" ]; then pass "goals: staying inside a band creates none"; else fail "goals: repeated milestone"; fi
ne_contrib 45000
if [ "$(ne_ms)" = "2" ] && [ "$(ne_q "select count(*) from public.notifications where resource_id='$NE_GOAL' and dedupe_key like '%:milestone:75';")" -ge "1" ]; then pass "goals: jumping past 50% and 75% celebrates only the highest (75%)"; else fail "goals: burst of milestones"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "delete from public.goal_contributions where goal_id='$NE_GOAL' and amount_minor=45000;" >/dev/null
ne_contrib 45000
if [ "$(ne_ms)" = "2" ]; then pass "goals: dropping below then re-crossing 75% does not repeat the milestone"; else fail "goals: milestone repeated after fluctuation ($(ne_ms))"; fi
ne_contrib 30000
if [ "$(ne_q "select count(*) from public.notifications where resource_id='$NE_GOAL' and title='Goal reached';")" = "1" ]; then pass "goals: completion creates one 'Goal reached'"; else fail "goals: completion notification missing"; fi

# --- console experiments (governed create/start/stop/results) ------------------------------
NE_EXP_SAVE="select public.console_notification_experiment_save('mm_console_exp','money_moments','Shorter wording gets more reads','read_rate',null,20,'[{\"template_key\":\"mm_a_moment\",\"weight\":1},{\"template_key\":\"mm_know_where\",\"weight\":1}]'::jsonb);"
check_console "experiments: support cannot create an experiment" "$(console_call "$CON_SUPPORT" aal2 "$NE_EXP_SAVE")" "not_authorized"
check_console "experiments: admin saves a draft experiment" "$(console_call "$CON_ADMIN" aal2 "$NE_EXP_SAVE")" "mm_console_exp"
check_console "experiments: variants must be templates of the campaign" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_experiment_save('mm_bad_exp','money_moments','Some hypothesis here','read_rate',null,10,'[{\"template_key\":\"fs_connect\",\"weight\":1}]'::jsonb);")" "invalid_variants"
check_console "experiments: control group is capped at 90%" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_experiment_save('mm_bad_ctl','money_moments','Some hypothesis here','read_rate',null,95,'[{\"template_key\":\"mm_a_moment\",\"weight\":1}]'::jsonb);")" "violates check constraint"
check_console "experiments: a draft experiment starts when every variant is approved" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_experiment_set_status('mm_console_exp','running');")" "running"
check_console "experiments: only one experiment runs per campaign" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_experiment_save('mm_second_exp','money_moments','Another hypothesis here','read_rate',null,10,'[{\"template_key\":\"mm_a_moment\",\"weight\":1}]'::jsonb); select public.console_notification_experiment_set_status('mm_second_exp','running');")" "experiment_already_running"
check_console "experiments: a running experiment cannot be edited" "$(console_call "$CON_ADMIN" aal2 "$NE_EXP_SAVE")" "invalid_transition"
check_console "experiments: results are readable" "$(console_call "$CON_OWNER" aal2 "select jsonb_array_length(public.console_notification_experiments());")" " [1-9][0-9]* "
check_console "experiments: a running experiment can be stopped" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_experiment_set_status('mm_console_exp','stopped');")" "stopped"
check_console "experiments: draft with an unapproved variant cannot start" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_experiment_save('mm_unapproved','first_steps','Another hypothesis here','read_rate',null,10,'[{\"template_key\":\"fs_connect\",\"weight\":1}]'::jsonb); select public.console_notification_experiment_set_status('mm_unapproved','running');")" "template_not_approved"
check_console "experiments: lifecycle is audited" "$(ne_q "select string_agg(distinct action, ',' order by action) from public.console_audit_events where action like 'notification.experiment.%';")" "notification.experiment.running"

# --- audiences + report-ready (phase 2) -------------------------------------------------------
if [ "$(ne_q "select count(*) from public.notification_campaigns where campaign_key in ('first_steps','we_miss_you') and status='draft';")" = "2" ]; then pass "audiences: activation and re-engagement campaigns ship as drafts"; else fail "audiences: seeded campaigns not draft"; fi
if [ "$(ne_q "select public.notification_user_in_audience('$NE_USER1','everyone');")" = "t" ]; then pass "audiences: everyone includes the user"; else fail "audiences: everyone"; fi
if [ "$(ne_q "select public.notification_user_in_audience('$NE_USER1','not_activated');")" = "t" ]; then pass "audiences: a user with no transactions is not activated"; else fail "audiences: not_activated (empty)"; fi
if [ "$(ne_q "select public.notification_user_in_audience('$NE_USER1','bogus');")" = "f" ]; then pass "audiences: an unknown audience matches nobody"; else fail "audiences: unknown audience matched"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update auth.users set last_sign_in_at='2027-03-01 00:00:00+00' where id='$NE_USER1';" >/dev/null
if [ "$(ne_q "select public.notification_user_in_audience('$NE_USER1','inactive_14d','2027-03-20 00:00:00+00') and not public.notification_user_in_audience('$NE_USER1','inactive_30d','2027-03-20 00:00:00+00') and not public.notification_user_in_audience('$NE_USER1','inactive_14d','2027-03-10 00:00:00+00');")" = "t" ]; then pass "audiences: inactivity windows (14d / 30d) are honoured"; else fail "audiences: inactivity windows wrong"; fi
if [ "$(ne_q "select count(*) from public.notification_templates where campaign_key in ('first_steps','we_miss_you') and (fold_voiced or style in ('playful') );")" = "0" ]; then pass "audiences: activation/re-engagement copy is calm (no Fold, not playful)"; else fail "audiences: tone guard"; fi
# Statement ready: only the generating -> ready transition notifies, once.
NE_ST="$(ne_q "insert into public.statements(statement_id,workspace_id,created_by,period_start,period_end,timezone,status) values('OL-ST-20270310-ABCDEF','$NE_WS1','$NE_USER1','2027-02-01','2027-03-01','Africa/Kigali','generating') returning id;" | grep -Eo '[0-9a-f-]{36}' | head -1)"
if [ -n "$NE_ST" ]; then
  if [ "$(ne_q "select count(*) from public.notifications where resource_id='$NE_ST';")" = "0" ]; then pass "report.ready: creating a statement does not notify"; else fail "report.ready: notified on insert"; fi
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.statements set status='ready', generated_at=now() where id='$NE_ST';" >/dev/null 2>&1 || true
  if [ "$(ne_q "select count(*) from public.notifications where resource_id='$NE_ST' and event_key='report.ready' and channel='in_app';")" = "1" ]; then pass "report.ready: finishing generation notifies the requester once"; else fail "report.ready: notification missing"; fi
else
  fail "report.ready: could not create a statement fixture"
fi

# --- phase 3: subscription/trial, spending-up audience, wording lint, editable audience ---------
# Wording lint: copy may invite, never claim to observe USSD use.
check_console "wording: 'still dialing' is refused as an observation claim" \
  "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_template_submit(public.console_notification_template_save('l182_bad_claim','en','life_after_182','Still dialing *182#?','See a simpler way.','pay','playful'));")" "implies_observation"
if [ "$(ne_q "select count(*) from public.notification_templates where template_key not like 'mm\_bad%' and template_key <> 'l182_bad_claim' and cardinality(public.notification_template_problems(title, body, destination)) > 0;")" = "0" ]; then pass "wording: every seeded template passes the content rules"; else fail "wording: a seeded template has problems ($(ne_q "select string_agg(template_key, ',') from public.notification_templates where template_key not like 'mm\_bad%' and template_key <> 'l182_bad_claim' and cardinality(public.notification_template_problems(title, body, destination)) > 0;"))"; fi
# Editable audience (drafts only).
check_console "audience: admin can create a draft campaign with an audience" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_campaign_save('ne_aud_test','financial_awareness','Audience test',null,0,array['en'],null,1,72,'inactive_30d');")" "draft"
check_console "audience: an unknown audience is refused" "$(console_call "$CON_ADMIN" aal2 "select public.console_notification_campaign_save('ne_aud_bad','financial_awareness','Audience bad',null,0,array['en'],null,1,72,'everyone_and_more');")" "violates check constraint"
if [ "$(ne_q "select audience from public.notification_campaigns where campaign_key='ne_aud_test';")" = "inactive_30d" ]; then pass "audience: the chosen audience is stored"; else fail "audience: not stored"; fi
# Spending-up audience: a real rise over a settled baseline, not thin data.
psql -d pfe_rls -v ON_ERROR_STOP=1 >/dev/null <<SQL
do \$\$
declare
  v_ws uuid := '$NE_WS1';
  d integer;
  i integer;
  m uuid;
  v_acct uuid;
  v_base timestamptz := '2027-04-01 12:00:00+00';
begin
  insert into public.accounts (name, provider, workspace_id) values ('NE spend account', 'mtn_momo', v_ws) returning id into v_acct;
  foreach d in array array[10, 17, 24, 31] loop
    for i in 1..3 loop
      insert into public.momo_messages (raw_message, message_fingerprint, parser_version)
      values ('ne spend', 'ne-spend-prior-' || d || '-' || i, 'test-v1') returning id into m;
      insert into public.transactions (momo_message_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, workspace_id, account_id)
      values (m, 'merchant_payment', 'out', 'success', 10000, 0, v_base - make_interval(days => d), 'test-v1', v_ws, v_acct);
    end loop;
  end loop;
  foreach d in array array[1, 2, 3] loop
    insert into public.momo_messages (raw_message, message_fingerprint, parser_version)
    values ('ne spend', 'ne-spend-recent-' || d, 'test-v1') returning id into m;
    insert into public.transactions (momo_message_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, workspace_id, account_id)
    values (m, 'merchant_payment', 'out', 'success', 20000, 0, v_base - make_interval(days => d), 'test-v1', v_ws, v_acct);
  end loop;
end \$\$;
SQL
if [ "$(ne_q "select public.notification_user_in_audience('$NE_USER1','spending_up','2027-04-01 12:00:00+00');")" = "t" ]; then pass "spending: a clear rise over a settled baseline qualifies"; else fail "spending: rise not detected"; fi
if [ "$(ne_q "select public.notification_user_in_audience('$NE_USER1','spending_up','2027-04-15 12:00:00+00');")" = "f" ]; then pass "spending: a quiet recent week does not qualify"; else fail "spending: false positive on a quiet week"; fi
if [ "$(ne_q "select public.notification_user_in_audience('$NE_USER3','spending_up','2027-04-01 12:00:00+00');")" = "f" ]; then pass "spending: thin data never qualifies"; else fail "spending: thin-data alert"; fi

# --- test_users audience (20270208000000) -----------------------------------
if [ "$(ne_q "select public.notification_user_in_audience('$NE_USER1','test_users');")" = "f" ]; then pass "test audience: nobody is in it until listed"; else fail "test audience: open by default"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into public.notification_test_recipients(user_id, note) values ('$NE_USER1','harness');" >/dev/null
if [ "$(ne_q "select public.notification_user_in_audience('$NE_USER1','test_users');")" = "t" ] \
   && [ "$(ne_q "select public.notification_user_in_audience('$NE_USER2','test_users');")" = "f" ]; then
  pass "test audience: only listed accounts resolve"
else fail "test audience: wrong membership"; fi
check_console "test audience: clients cannot read or edit the list" "$(console_call "$NE_USER1" aal1 "select count(*) from public.notification_test_recipients;")" "permission denied"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "delete from public.notification_test_recipients;" >/dev/null
if [ "$(ne_q "select count(*) from public.notification_templates where campaign_key='spending_changes' and (fold_voiced or body ~ '[0-9]');")" = "0" ]; then pass "spending: copy has no amounts, figures or Fold voice"; else fail "spending: copy rule broken"; fi
# Subscription + trial notices (fact-driven; dark until the control is on).
if [ "$(ne_q "select public.notify_subscription_event('$NE_WS1','payment_failed','inv-1','{\"plan_label\":\"VIP\"}'::jsonb);")" = "0" ]; then pass "subscription: nothing is created while the control is off"; else fail "subscription: created while off"; fi
check_console "subscription: owner enables the control" "$(console_call "$CON_OWNER" aal2 "select public.console_notification_set_control('subscription_notifications', true);")" "enabled"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.workspace_plans set trial_ends_at='2027-04-03 12:00:00+00', assigned_by='trial' where workspace_id='$NE_WS1';" >/dev/null
NE_T1="$(ne_q "select public.run_trial_notifications('2027-04-01 00:00:00+00');")"
if printf '%s' "$NE_T1" | grep -Eq '"ending": [1-9]'; then pass "trial: a trial ending in under 3 days notifies the owner"; else fail "trial: ending not notified ($NE_T1)"; fi
ne_q "select public.run_trial_notifications('2027-04-01 06:00:00+00');" >/dev/null
if [ "$(ne_q "select count(*) from public.notifications where workspace_id='$NE_WS1' and user_id='$NE_USER1' and event_key='subscription.trial' and channel='in_app' and metadata->>'kind'='trial_ending_3';")" = "1" ]; then pass "trial: the same stage is sent once"; else fail "trial: duplicate or missing stage notice"; fi
if [ "$(ne_q "select count(*) from public.notifications where workspace_id='$NE_WS1' and event_key='subscription.trial' and body like '%not affected%';")" -ge "1" ]; then pass "trial: copy says data, exports and security are unaffected"; else fail "trial: reassurance missing"; fi
ne_q "select public.run_trial_notifications('2027-04-04 00:00:00+00');" >/dev/null
if [ "$(ne_q "select count(*) from public.notifications where workspace_id='$NE_WS1' and user_id='$NE_USER1' and event_key='subscription.trial' and title='Your trial has ended';")" -ge "1" ]; then pass "trial: an ended trial is announced once, calmly"; else fail "trial: ended notice missing"; fi
if [ "$(ne_q "select count(*) from public.notifications where event_key like 'subscription.%' and engagement;")" = "0" ]; then pass "subscription: notices are transactional, never engagement"; else fail "subscription: flagged as engagement"; fi
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.workspace_plans set plan='personal_plus', assigned_by='admin' where workspace_id='$NE_WS1';" >/dev/null
if [ "$(ne_q "select count(*) from public.notifications where workspace_id='$NE_WS1' and event_key='subscription.billing' and title='Your plan changed' and channel='in_app';")" -ge "1" ]; then pass "subscription: a plan change tells the owner"; else fail "subscription: plan change not notified"; fi
if [ "$(ne_q "select public.notify_subscription_event('$NE_WS1','payment_failed','inv-1','{\"plan_label\":\"Personal Plus\"}'::jsonb) >= 1;")" = "t" ]; then pass "subscription: a billing integration can report a payment failure"; else fail "subscription: payment_failed not created"; fi
if [ "$(ne_q "select count(*) from public.notifications where workspace_id='$NE_WS1' and title like 'We couldn%t process%' and (body ~ '[0-9]' or body ~* 'fold' );")" = "0" ]; then pass "subscription: payment-failure copy has no amounts, Fold or playfulness"; else fail "subscription: payment-failure copy rule broken"; fi
check_console "subscription: an unknown event kind is refused" "$(ne_q "select public.notify_subscription_event('$NE_WS1','upsell_now','x');")" "unknown_subscription_event"
check_console "subscription: an invalid date is refused" "$(ne_q "select public.notify_subscription_event('$NE_WS1','renewal_upcoming','r1','{\"date\":\"tomorrow\"}'::jsonb);")" "invalid_date"
if [ "$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated','public.notify_subscription_event(uuid,text,text,jsonb)','execute') or has_function_privilege('authenticated','public.run_trial_notifications(timestamptz)','execute');")" = "f" ]; then pass "subscription: producers are not callable by signed-in users"; else fail "subscription: producer exposed to authenticated"; fi

# --- erasure -------------------------------------------------------------------------------------
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "delete from public.workspaces where created_by='$NE_USER2'; delete from auth.users where id='$NE_USER2';" >/dev/null
if [ "$(ne_q "select (select count(*) from public.user_notification_settings where user_id='$NE_USER2') + (select count(*) from public.notification_suppressions where user_id='$NE_USER2') + (select count(*) from public.notification_experiment_assignments where user_id='$NE_USER2');")" = "0" ]; then pass "engagement: account erasure removes settings, suppressions and assignments"; else fail "engagement: erasure left rows"; fi

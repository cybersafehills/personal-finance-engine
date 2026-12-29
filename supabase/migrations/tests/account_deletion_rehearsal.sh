# shellcheck shell=bash
# Sourced by run_migration_tests.sh last: uses pass/fail and pfe_rls (disposable database only).
# Rehearses deleting one throwaway account that has used billing, credits, plans, phone numbers, support and
# shared features, with the same script the owner runs (supabase/ops/rehearse_account_deletion.sql).
echo "=== Rehearsal: deleting one throwaway account ==="
DR_OPS="$SCRIPT_DIR/../../ops/rehearse_account_deletion.sql"
DR_EMAIL='dr+throwaway1@example.test'
dr_q() { psql -d pfe_rls -q -t -A -c "$1" 2>&1 || true; }
dr_run() { psql -d pfe_rls -q -t -A -v throwaway_email="$1" -f "$DR_OPS" 2>&1 || true; }
dr_expect() { if printf '%s' "$2" | grep -q -- "$3"; then pass "Deletion rehearsal: $1"; else fail "Deletion rehearsal: $1 (got: $(printf '%s' "$2" | tail -12))"; fi; }

DR_U="$(dr_q "insert into auth.users (email, email_confirmed_at) values ('$DR_EMAIL', now()) returning id;" | head -1)"
DR_FRIEND="$(dr_q "insert into auth.users (email, email_confirmed_at) values ('dr-friend@example.test', now()) returning id;" | head -1)"
DR_WS="$(dr_q "select workspace_id from public.workspace_memberships where user_id = '$DR_U' and role = 'owner' limit 1;")"

if psql -d pfe_rls -v ON_ERROR_STOP=1 > "$ARTIFACT_DIR/deletion_rehearsal.log" 2>&1 <<SQL
do \$dr\$
declare u uuid := '$DR_U'; f uuid := '$DR_FRIEND'; ws uuid := '$DR_WS'; intent uuid; src uuid; acc uuid; goal uuid; b uuid; tx uuid; camp uuid; tick uuid;
begin
  -- Money: a wallet, a payment, a budget and a goal with a contribution.
  insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency) values (u, 'mtn_momo', 'mobile_money', 'DR MoMo', 'RWF') returning id into src;
  insert into public.accounts (workspace_id, financial_source_id, name, provider, currency) values (ws, src, 'DR wallet', 'mtn_momo', 'RWF') returning id into acc;
  insert into public.transactions (account_id, workspace_id, financial_source_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, source)
    values (acc, ws, src, 'send_money', 'out', 'success', 1000, 0, now(), 'test', 'manual') returning id into tx;

  -- Billing: a subscription with a trial, its ledger and audit rows, and a payload that could not be applied.
  update public.subscription_provider_controls set enabled = true, reconcile_entitlements = true where provider = 'apple';
  update public.plan_enforcement_controls set four_plan_enabled = true;
  update public.credit_controls set enabled = true;
  perform set_config('request.jwt.claim.sub', u::text, true);
  intent := public.create_subscription_intent(ws, 'vip_monthly', 'apple');
  perform set_config('request.jwt.claim.sub', '', true);
  perform public.apply_verified_subscription_event(intent, 'apple', 'dr-1', 'dr-orig', 'vip_monthly', 'trialing', now() + interval '7 days', now() + interval '1 second', 'production');
  perform public.billing_record_transaction('apple', 'dr-tx', 'dr-orig', 'vip_monthly', 'purchase', 'production', now(), now() + interval '7 days');
  perform public.billing_record_audit('apple', 'dr-orig', 'event:purchase', '{"event_id":"dr-1"}');
  perform public.billing_park_event('apple', 'dr-parked', 'dr-orig-2', 'no_account_token', 'notification', 'signed');

  insert into public.budgets (workspace_id, name, currency, period_start, period_end, income_amount_minor, normalized_monthly_income_minor, normalized_annual_income_minor, income_frequency, created_by)
    values (ws, 'DR budget', 'RWF', current_date, current_date + 30, 100, 100, 1200, 'monthly', u) returning id into b;
  insert into public.financial_goals (workspace_id, goal_type, name, currency, target_amount_minor, created_by) values (ws, 'general_savings', 'DR goal', 'RWF', 100, u) returning id into goal;
  insert into public.goal_contributions (goal_id, workspace_id, transaction_id, amount_minor, created_by) values (goal, ws, tx, 10, u);
  insert into public.recurring_payments (workspace_id, name, amount_minor, cadence, anchor_date, next_due_date, created_by) values (ws, 'DR rent', 100, 'monthly', current_date, current_date + 30, u);

  -- Credits: bought ones, one charge, one still held, and a store purchase.
  perform public.credit_grant_internal(u, 'purchased', 300, null, 'dr:buy:1');
  insert into public.credit_purchases (provider, transaction_ref, user_id, product_id, environment, credits, lot_id, status)
    select 'apple', 'dr-pack', u, product_id, 'production', 300, (select id from public.credit_lots where user_id = u limit 1), 'granted' from public.credit_packs limit 1;
  perform public.pricing_reserve_credit(ws, 'reports', 'dr-fill-' || g, 1, true, u) from generate_series(1, 130) g;
  perform public.pricing_finish_credit(ws, 'reports', 'dr-fill-130', true);

  -- Around the account.
  insert into public.user_phone_numbers (user_id, msisdn, is_primary, verified_at) values (u, '250780009901', true, now());
  insert into public.push_devices (user_id, expo_push_token, platform) values (u, 'ExponentPushToken[dr-throwaway-1]', 'ios');
  insert into public.notifications (workspace_id, user_id, event_key, channel, title, body) values (ws, u, 'dr', 'in_app', 'DR', 'DR');
  insert into public.platform_access_grants (workspace_id, plan, reason) values (ws, 'business', 'rehearsal grant');
  select id into camp from public.referral_campaigns limit 1;
  if camp is null then insert into public.referral_campaigns (name) values ('DR') returning id into camp; end if;
  insert into public.referral_codes (campaign_id, user_id, code) values (camp, u, repeat('a1', 16));
  insert into public.referral_attributions (campaign_id, referrer_id, invitee_id) values (camp, u, f);

  -- Rows that name the person only by email: sign-ins, the launch list, and an invite to a friend's Space.
  perform public.record_login_attempt(initcap('$DR_EMAIL'), true);
  insert into public.waitlist_signups (email, heard_from, main_goal, phone) values ('$DR_EMAIL', 'website', 'spending', 'iphone');
  update public.workspace_plans set plan = 'household', assigned_by = 'admin' where workspace_id in (select workspace_id from public.workspace_memberships where user_id = f);
  insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by, expires_at)
    select workspace_id, '$DR_EMAIL', 'member', 'dr-hash', 'dr-pre', f, now() + interval '7 days' from public.workspace_memberships where user_id = f limit 1;
  insert into public.console_support_tickets (subject, category, source, customer_id) select 'DR help', c, 'in_app', u from (select 'other'::text c) x returning id into tick;

  -- The plan ended, so its budget and goal are on the lapse record (20270412000000).
  update public.platform_access_grants set status = 'revoked', ended_at = now(), end_reason = 'rehearsal' where workspace_id = ws;
  update public.verified_subscriptions set period_end = now() - interval '1 minute' where workspace_id = ws;
  perform public.expire_verified_subscriptions();
end \$dr\$;
SQL
then pass 'Deletion rehearsal: the throwaway account has billing, credits, plan, phone and referral history'
else fail "Deletion rehearsal: fixture: $(tail -8 "$ARTIFACT_DIR/deletion_rehearsal.log")"; fi
dr_expect "the fixture is real: held and spent credits, a lapse on record, a subscription" \
  "$(dr_q "select (select count(*) > 0 from public.pricing_credit_operations where workspace_id = '$DR_WS' and status = 'reserved' and bought > 0) || ':' || (select count(*) from public.plan_lapse_archives where workspace_id = '$DR_WS') || ':' || (select count(*) from public.subscription_trial_history where user_id = '$DR_U');")" "^true:2:1$"

DR_OUT="$(dr_run "$DR_EMAIL")"
dr_expect "the account can be deleted and nothing of it is left" "$DR_OUT" "REHEARSAL PASSED"
dr_expect "the rehearsal deleted nothing" "$(dr_q "select count(*) from auth.users where id in ('$DR_U','$DR_FRIEND');")" "^2$"

# It must notice something left behind.
dr_q "create table public.dr_probe (note jsonb); insert into public.dr_probe values (jsonb_build_object('who', '$DR_U'));" >/dev/null
dr_expect "a leftover in an unknown table is found" "$(dr_run "$DR_EMAIL")" "left behind: public.dr_probe.note (1)"
dr_q "drop table public.dr_probe;" >/dev/null

# Refusals.
dr_expect "an ordinary account is refused" "$(dr_run dr-friend@example.test)" "REFUSED: the part before the @"
dr_expect "an unknown email is refused" "$(dr_run nobody+throwaway@example.test)" "REFUSED: 0 accounts"
dr_q "insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$DR_WS', '$DR_FRIEND', 'member', 'active', now());" >/dev/null
dr_q "update public.workspace_plans set plan = 'household', assigned_by = 'admin' where workspace_id = '$DR_WS';" >/dev/null
dr_q "insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$DR_WS', '$DR_FRIEND', 'member', 'active', now()) on conflict do nothing;" >/dev/null
dr_expect "an account whose Space has another person is refused" "$(dr_run "$DR_EMAIL")" "REFUSED: another person"
dr_q "delete from public.workspace_memberships where workspace_id = '$DR_WS' and user_id = '$DR_FRIEND';" >/dev/null
dr_q "insert into public.console_staff (user_id, role) values ('$DR_U', (select role from public.console_role_permissions limit 1));" >/dev/null
dr_expect "a staff account is refused" "$(dr_run "$DR_EMAIL")" "REFUSED: this is a staff account"
dr_q "delete from public.console_staff where user_id = '$DR_U';" >/dev/null

# "Delete now" in the Platform Console erases the same full account, as the signed-in owner. Rolled back.
DR_NOW="$(psql -d pfe_rls -q -t -A 2>&1 <<SQL || true
begin;
insert into public.console_staff (user_id, role) values ('$DR_FRIEND', 'platform_owner');
insert into storage.objects (bucket_id, name) values ('profile-avatars', '$DR_U/dr.jpg');
select set_config('request.jwt.claim.sub', '$DR_FRIEND', true), set_config('request.jwt.claims',
  jsonb_build_object('sub', '$DR_FRIEND', 'aal', 'aal2', 'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true) \\g /dev/null
set local role authenticated;
select public.console_customer_action('$DR_U', 'suspend', 'Rehearsing delete now');
select public.console_customer_action('$DR_U', 'delete_now', 'Rehearsing delete now');
reset role;
select 'left:' || (select count(*) from auth.users where id = '$DR_U') || ':' || (select count(*) from public.workspaces where id = '$DR_WS')
  || ':' || (select count(*) from public.transactions where workspace_id = '$DR_WS') || ':' || (select count(*) from public.storage_purge_queue where object_path = '$DR_U/dr.jpg');
rollback;
SQL
)"
dr_expect "delete now in the console erases a full account and queues its files" "$DR_NOW" "left:0:0:0:1"

# The real thing, through the daily job's own queue: asked for, not due, due, erased.
as_user "$DR_U" "select public.request_account_deletion();" >/dev/null
dr_expect "a new request is not due during the 30 days" "$(dr_q "select count(*) from public.pending_account_deletions(50) x where x::text = '$DR_U';")" "^0$"
dr_q "update public.account_deletion_requests set scheduled_for = now() - interval '1 minute' where user_id = '$DR_U';" >/dev/null
dr_expect "it is due once they have passed" "$(dr_q "select count(*) from public.pending_account_deletions(50) x where x::text = '$DR_U';")" "^1$"
dr_q "set role service_role; select public.erase_account('$DR_U');" >/dev/null
dr_expect "it is then deleted, logged once, and the friend stays" \
  "$(dr_q "select (select count(*) from auth.users where id = '$DR_U') || ':' || (select count(*) from public.workspaces where id = '$DR_WS') || ':' || (select count(*) from public.account_deletion_log where deleted_user_id = '$DR_U') || ':' || (select count(*) from auth.users where id = '$DR_FRIEND');")" "^0:0:1:1$"
dr_expect "the payment records that name no person are kept" "$(dr_q "select (select count(*) from public.billing_transactions where transaction_id = 'dr-tx') || ':' || (select count(*) from public.credit_purchases where transaction_ref = 'dr-pack' and user_id is null);")" "^1:1$"

# Leave shared state as found.
dr_q "update public.credit_controls set enabled = false; update public.plan_enforcement_controls set four_plan_enabled = false; update public.subscription_provider_controls set enabled = false, reconcile_entitlements = false where provider = 'apple';" >/dev/null

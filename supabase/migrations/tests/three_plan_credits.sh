# shellcheck shell=bash
# Sourced by run_migration_tests.sh after referral_rewards.sh. Reuses pass, fail, as_user,
# as_user_aal, USER_A and USER_B. Covers 20270325000000: three-plan limits (no transaction limit),
# retired products, and the OneLedger Credits ledger.
echo "=== Three plans and OneLedger Credits ==="
tpc_expect() { if printf '%s' "$2" | grep -q "$3"; then pass "Credits: $1"; else fail "Credits: $1 (got: $2)"; fi; }
tpc_q() { psql -d pfe_rls -q -t -A -c "$1" 2>&1 || true; }
TPC_STAFF="dddddddd-1325-4000-8000-000000000001"
TPC_U1="dddddddd-1325-4000-8000-000000000002"
TPC_U2="dddddddd-1325-4000-8000-000000000003"
psql -d pfe_rls >/dev/null <<SQL
insert into auth.users (id, email, email_confirmed_at) values
  ('$TPC_STAFF','tpc-owner@example.test', now()),('$TPC_U1','tpc-one@example.test', now()),('$TPC_U2','tpc-two@example.test', null);
insert into public.console_staff (user_id, role, status) values ('$TPC_STAFF','platform_owner','active');
SQL
TPC_WS="$(tpc_q "select workspace_id from public.workspace_memberships where user_id = '$TPC_U1' and role = 'owner' limit 1;")"
TPC_WS2="$(tpc_q "select workspace_id from public.workspace_memberships where user_id = '$TPC_U2' and role = 'owner' limit 1;")"
u1() { as_user "$TPC_U1" "$1" 2>&1 || true; }

# --- Plan rules ---------------------------------------------------------------------------
tpc_expect "Free allows 1 wallet, 0 budgets, 1 goal, 1 person" \
  "$(tpc_q "select string_agg(kind || ':' || max_count, ',' order by kind collate \"C\") from public.plan_limit_rules where plan = 'free';")" \
  "^budgets:0,goals:1,members:1,wallets:1$"
tpc_expect "Personal has no wallet, budget or goal cap, and stays one person" \
  "$(tpc_q "select string_agg(kind || ':' || max_count, ',' order by kind collate \"C\") from public.plan_limit_rules where plan = 'personal_plus';")" \
  "^members:1$"
tpc_expect "there is no transaction limit of any kind" \
  "$(tpc_q "select count(*) from pg_constraint where conrelid = 'public.plan_limit_rules'::regclass and pg_get_constraintdef(oid) like '%transaction%';")" "^0$"

tpc_q "update public.plan_enforcement_controls set enforce = true;" >/dev/null
tpc_q "delete from public.accounts where workspace_id = '$TPC_WS';" >/dev/null
tpc_wallet() { u1 "insert into public.accounts (workspace_id, name, provider, currency) values ('$TPC_WS','TPC $1','other','RWF') returning 'made';"; }
tpc_expect "a Free Space can create its one wallet" "$(tpc_wallet 1)" "made"
tpc_expect "a Free Space cannot create a second wallet" "$(tpc_wallet 2)" "plan_limit_reached:wallets"
# Wallets the platform creates are never refused: connector discovery (service role) finding two
# accounts on a Free Space that already has its one wallet creates both, so no transactions are lost.
TPC_INSTALL="dddddddd-1325-4000-8000-0000000000a1"
TPC_DISC="[{\"source_ref_hash\":\"$(printf 'a%.0s' {1..64})\",\"provider_key\":\"example_bank_rw\",\"provider\":\"bank\",\"source_type\":\"bank_account\",\"display_name\":\"TPC bank\",\"masked_identifier\":\"1001\",\"currency\":\"RWF\",\"accounts\":[{\"account_ref_hash\":\"$(printf 'b%.0s' {1..64})\",\"display_name\":\"Current\",\"provider\":\"bank\",\"currency\":\"RWF\"},{\"account_ref_hash\":\"$(printf 'c%.0s' {1..64})\",\"display_name\":\"Savings\",\"provider\":\"bank\",\"currency\":\"RWF\"}]}]"
tpc_q "set role service_role; insert into public.connector_installations (id, owner_user_id, home_workspace_id, connector_key, display_name, status, auth_mode) values ('$TPC_INSTALL','$TPC_U1','$TPC_WS','bank_open_api_v1','TPC bank','healthy','device_secret');" >/dev/null
TPC_WALLETS0="$(tpc_q "select count(*) from public.accounts where workspace_id = '$TPC_WS' and is_active and archived_at is null;")"
TPC_DISC_OUT="$(tpc_q "set role service_role; select count(*) from public.apply_connector_discovery('$TPC_INSTALL', '$TPC_DISC'::jsonb);")"
tpc_expect "connector discovery on a full Free Space does not fail" "$TPC_DISC_OUT" "^[0-9][0-9]*$"
tpc_expect "connector discovery creates every discovered wallet on Free" \
  "$(tpc_q "select count(*) from public.accounts where workspace_id = '$TPC_WS' and is_active and archived_at is null;")" "^$((TPC_WALLETS0 + 2))$"
tpc_expect "the customer still cannot add one past the limit" "$(tpc_wallet 3)" "plan_limit_reached:wallets"
tpc_expect "the customer cannot add one through the app's wallet function either" \
  "$(u1 "select public.create_supported_wallet('$TPC_WS','TPC app','mtn_momo','RWF');")" "plan_limit_reached:wallets"
tpc_q "update public.accounts set is_active = false, archived_at = now() where workspace_id = '$TPC_WS' and name <> 'TPC 1';" >/dev/null
TPC_ACC="$(tpc_q "select id from public.accounts where workspace_id = '$TPC_WS' and name = 'TPC 1';")"
# 105 transactions in one month on a Free Space, with plan enforcement on: all are kept. Rows go in
# the way the ingest pipeline writes them (service side), so the plan/limit triggers all run.
TPC_TX_ERR="$(psql -d pfe_rls -q -v ON_ERROR_STOP=1 -c "insert into public.transactions (workspace_id, account_id, source, external_transaction_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
  select '$TPC_WS','$TPC_ACC','manual','tpc-'||i,'other','out','success',100,0, date_trunc('month', now()) + make_interval(mins => i),'tpc-test' from generate_series(1,105) i;" 2>&1 || true)"
TPC_TX_OK="$(tpc_q "select count(*) from public.transactions where workspace_id = '$TPC_WS' and parser_version = 'tpc-test';")"
if [ "$TPC_TX_OK" = "105" ]; then pass "Credits: a Free Space records more than 100 transactions in a month (unlimited)"; else
  fail "Credits: only $TPC_TX_OK of 105 Free transactions were accepted ($TPC_TX_ERR)"; fi
tpc_expect "a Free Space cannot create a budget" \
  "$(u1 "insert into public.budgets (workspace_id, name, currency, status, period_start, period_end) values ('$TPC_WS','TPC','RWF','active', current_date, current_date + 30) returning 'made';")" \
  "plan_limit_reached:budgets"
tpc_q "update public.workspace_plans set plan = 'personal_plus' where workspace_id = '$TPC_WS';" >/dev/null
tpc_expect "Personal can create more wallets" "$(tpc_wallet 3)" "made"
tpc_expect "Personal can create a sixth wallet (no cap)" "$(for n in 4 5 6 7; do tpc_wallet $n; done | tail -1)" "made"
tpc_q "update public.workspace_plans set plan = 'free' where workspace_id = '$TPC_WS';" >/dev/null
tpc_expect "a downgrade keeps every wallet" "$(tpc_q "select count(*) from public.accounts where workspace_id = '$TPC_WS' and is_active;")" "^6$"
tpc_expect "wallets stay editable after a downgrade" "$(u1 "update public.accounts set name = 'Renamed' where id = '$TPC_ACC' returning 'edited';")" "edited"
tpc_q "update public.plan_enforcement_controls set enforce = false;" >/dev/null

# --- Catalogue ------------------------------------------------------------------------------
tpc_expect "the migration sells Personal and Business monthly and yearly, at \$0.99/\$11.99 and \$5.99/\$70" "$TPC_SALE_SEED" \
  "^business_monthly=for_sale=599,business_yearly=for_sale=7000,personal_monthly=for_sale=99,personal_weekly=retired=-,personal_yearly=for_sale=1199,vip_monthly=retired=-,vip_weekly=retired=-,vip_yearly=retired=-$"
# Restore the real seed for the checks below (run_migration_tests.sh put everything on sale as a fixture).
tpc_q "update public.subscription_product_sale set sale_status = 'retired', list_price_usd_cents = null where product_id not in ('personal_monthly','personal_yearly','business_monthly','business_yearly'); update public.subscription_product_sale set sale_status = 'for_sale', list_price_usd_cents = case product_id when 'personal_monthly' then 99 when 'personal_yearly' then 1199 when 'business_monthly' then 599 else 7000 end where product_id in ('personal_monthly','personal_yearly','business_monthly','business_yearly');" >/dev/null
tpc_q "update public.subscription_provider_controls set enabled = true where provider = 'apple';" >/dev/null
tpc_expect "a retired VIP product cannot be bought" \
  "$(u1 "select public.create_subscription_intent('$TPC_WS','vip_monthly','apple');")" "product_retired"
tpc_expect "a retired weekly product cannot be bought" \
  "$(u1 "select public.create_subscription_intent('$TPC_WS','personal_weekly','apple');")" "product_retired"
tpc_expect "Personal monthly can start a purchase" \
  "$(u1 "select public.create_subscription_intent('$TPC_WS','personal_monthly','apple');")" "^[0-9a-f-]\{36\}$"
tpc_q "delete from public.subscription_purchase_intents where workspace_id = '$TPC_WS';" >/dev/null
# Business gets the free first week (owner, 18 December 2026); a customer still gets one trial only.
TPC_U3="dddddddd-1325-4000-8000-000000000004"
tpc_q "insert into auth.users (id, email, email_confirmed_at) values ('$TPC_U3','tpc-three@example.test', now());" >/dev/null
TPC_WS3="$(tpc_q "select workspace_id from public.workspace_memberships where user_id = '$TPC_U3' and role = 'owner' limit 1;")"
TPC_RECONCILE="$(tpc_q "select reconcile_entitlements from public.subscription_provider_controls where provider = 'apple';")"
tpc_q "update public.subscription_provider_controls set reconcile_entitlements = true where provider = 'apple';" >/dev/null
TPC_BI="$(as_user "$TPC_U3" "select public.create_subscription_intent('$TPC_WS3','business_monthly','apple');" 2>&1 | tail -1)"
tpc_expect "a Business free week is accepted" \
  "$(tpc_q "set role service_role; select public.apply_verified_subscription_event('$TPC_BI','apple','tpc-bt-1','tpc-bt-ref','business_monthly','trialing',now()+interval '7 days',now(),'production');")" "^applied$"
tpc_expect "the Business trial gives the Space Business with a trial end" \
  "$(tpc_q "select plan || ':' || (trial_ends_at is not null) from public.workspace_plans where workspace_id = '$TPC_WS3';")" "^business:true$"
tpc_q "update public.verified_subscriptions set status = 'expired', period_end = now() - interval '1 minute' where provider_subscription_id = 'tpc-bt-ref';" >/dev/null
TPC_BI2="$(as_user "$TPC_U3" "select public.create_subscription_intent('$TPC_WS3','business_yearly','apple');" 2>&1 | tail -1)"
tpc_expect "a second trial for the same customer is still refused" \
  "$(tpc_q "set role service_role; select public.apply_verified_subscription_event('$TPC_BI2','apple','tpc-bt-2','tpc-bt-ref-2','business_yearly','trialing',now()+interval '7 days',now(),'production');")" "trial_already_used"
tpc_q "update public.subscription_provider_controls set reconcile_entitlements = coalesce(nullif('$TPC_RECONCILE','')::boolean, false) where provider = 'apple';" >/dev/null

# --- Credits: dark by default ---------------------------------------------------------------
tpc_expect "the approved prices are stored, every service disabled" \
  "$(tpc_q "select string_agg(service || '=' || credit_cost || ':' || enabled, ',' order by service collate \"C\") from public.credit_services;")" \
  "^ai_assessment=20:false,pdf_statement=5:false,specialized_report=15:false$"
tpc_expect "the approved allowances are stored" \
  "$(tpc_q "select string_agg(plan || '/' || service || '=' || coalesce(monthly_included::text, 'included'), ',' order by plan collate \"C\", service collate \"C\") from public.plan_service_allowances;")" \
  "^business/ai_assessment=3,business/pdf_statement=included,business/specialized_report=5,personal_plus/pdf_statement=2$"
tpc_expect "the approved rewards are stored, every reward disabled" \
  "$(tpc_q "select string_agg(event || '=' || coalesce(credits::text, '-') || '/' || coalesce(expires_days::text, '-') || ':' || enabled, ',' order by event collate \"C\") from public.credit_reward_rules;")" \
  "^campaign=-/-:false,feedback_participation=5/90:false,onboarding_complete=10/90:false,referral_qualified=25/180:false,welcome=10/90:false$"
tpc_expect "a Personal Space gets no statement while credits are off" \
  "$(tpc_q "update public.workspace_plans set plan = 'personal_plus' where workspace_id = '$TPC_WS';"; u1 "select public.credit_quote('$TPC_WS','pdf_statement') ->> 'funding';"; tpc_q "update public.workspace_plans set plan = 'free' where workspace_id = '$TPC_WS';")" "unavailable"
tpc_expect "credits are off by default" "$(u1 "select public.my_credit_summary() ->> 'enabled';")" "^false$"
tpc_expect "a reservation is refused while off" "$(u1 "select public.credit_reserve('$TPC_WS','pdf_statement','key-dark-0001');")" "service_unavailable"
tpc_expect "welcome credits are not offered while off" "$(u1 "select public.claim_welcome_credits() ->> 'reason';")" "not_offered"
tpc_expect "customers cannot write lots" \
  "$(u1 "insert into public.credit_lots (user_id, origin, granted, remaining, source_key) values ('$TPC_U1','purchased',1000,1000,'fake');")" "permission denied"
tpc_expect "customers cannot grant themselves credits" \
  "$(u1 "select public.credit_grant_internal('$TPC_U1','purchased',1000,null,'fake-key');")" "permission denied"
tpc_expect "customers cannot award rewards" "$(u1 "select public.credit_award_event('$TPC_U1','welcome');")" "permission denied"

# --- Turn on with test prices --------------------------------------------------------------
psql -d pfe_rls >/dev/null <<SQL
update public.credit_controls set enabled = true;
update public.credit_services set enabled = true, credit_cost = 10 where service in ('pdf_statement','ai_assessment');
update public.credit_reward_rules set enabled = true, credits = 15, expires_days = 30 where event in ('welcome','referral_qualified');
SQL
tpc_expect "purchased credits cannot be given an expiry" \
  "$(tpc_q "select public.credit_grant_internal('$TPC_U1','purchased',20,now() + interval '1 day','buy-1');")" "purchased_credits_never_expire"
tpc_q "select public.credit_grant_internal('$TPC_U1','purchased',20,null,'apple:txn:1');" >/dev/null
tpc_q "select public.credit_grant_internal('$TPC_U1','purchased',20,null,'apple:txn:1');" >/dev/null
tpc_expect "a replayed purchase grants once" "$(u1 "select public.my_credit_summary() ->> 'balance';")" "^20$"
tpc_expect "welcome credits are granted to a verified person" "$(u1 "select public.claim_welcome_credits() ->> 'granted';")" "^true$"
u1 "select public.claim_welcome_credits();" >/dev/null
tpc_expect "welcome credits are granted once" "$(u1 "select public.my_credit_summary() ->> 'balance';")" "^35$"
tpc_expect "an unverified person gets no welcome credits" "$(as_user "$TPC_U2" "select public.claim_welcome_credits() ->> 'reason';" 2>&1 || true)" "unverified"
tpc_expect "origins are kept apart" "$(u1 "select public.my_credit_summary() -> 'by_origin';")" '"purchased": 20'

# Quote, reserve, commit
tpc_expect "a Free Space pays a PDF statement with credits" "$(u1 "select public.credit_quote('$TPC_WS','pdf_statement') ->> 'funding';")" "^credits$"
R1="$(u1 "select public.credit_reserve('$TPC_WS','pdf_statement','key-stmt-0001') ->> 'reservation_id';")"
tpc_expect "a reservation holds the cost" "$(u1 "select public.my_credit_summary() ->> 'balance';")" "^25$"
tpc_expect "promotional credits are spent before purchased ones" \
  "$(tpc_q "select string_agg(l.origin || ':' || rl.amount, ',') from public.credit_reservation_lots rl join public.credit_lots l on l.id = rl.lot_id where rl.reservation_id = '$R1';")" "^promotional:10$"
tpc_expect "a retried request returns the same hold" "$(u1 "select public.credit_reserve('$TPC_WS','pdf_statement','key-stmt-0001') ->> 'reservation_id';")" "^$R1$"
tpc_expect "a retry does not charge again" "$(u1 "select public.my_credit_summary() ->> 'balance';")" "^25$"
tpc_expect "a key cannot be reused for another service" "$(u1 "select public.credit_reserve('$TPC_WS','ai_assessment','key-stmt-0001');")" "idempotency_key_reused"
tpc_expect "another person cannot commit this hold" "$(as_user "$TPC_U2" "select public.credit_commit('$R1');" 2>&1 || true)" "reservation_not_found"
tpc_expect "delivery commits the charge" "$(u1 "select public.credit_commit('$R1');")" "^committed$"
tpc_expect "commit is safe to repeat" "$(u1 "select public.credit_commit('$R1');")" "^committed$"
tpc_expect "a committed charge cannot be released by the customer" "$(u1 "select public.credit_release('$R1','oops');")" "reservation_not_open"

# Failure gives everything back
R2="$(u1 "select public.credit_reserve('$TPC_WS','ai_assessment','key-ai-0001') ->> 'reservation_id';")"
u1 "select public.credit_release('$R2','generation_failed');" >/dev/null
tpc_expect "a failed service costs nothing" "$(u1 "select public.my_credit_summary() ->> 'balance';")" "^25$"
tpc_expect "a non-member cannot charge someone's Space" "$(as_user "$TPC_U2" "select public.credit_reserve('$TPC_WS','pdf_statement','key-other-001');" 2>&1 || true)" "not_authorized"

# Concurrency: 8 parallel reservations of 10 credits against a balance of 25 -> exactly 2 succeed.
for i in 1 2 3 4 5 6 7 8; do (u1 "select public.credit_reserve('$TPC_WS','pdf_statement','key-par-000$i') ->> 'funding';" > "${TMPDIR:-/tmp}/tpc_par_$i" 2>&1) & done; wait
TPC_PAR_OK="$(cat "${TMPDIR:-/tmp}"/tpc_par_* | grep -c '^credits$')"
rm -f "${TMPDIR:-/tmp}"/tpc_par_*
tpc_expect "parallel redemptions cannot overspend (2 of 8 succeed)" "$TPC_PAR_OK" "^2$"
tpc_expect "the balance never goes negative" "$(u1 "select public.my_credit_summary() ->> 'balance';")" "^5$"
tpc_q "update public.credit_reservations set created_at = now() - interval '2 hours' where status = 'reserved';" >/dev/null
tpc_expect "abandoned holds are released by the sweep" "$(tpc_q "select public.credit_release_stale();")" "^2$"
tpc_expect "released holds come back" "$(u1 "select public.my_credit_summary() ->> 'balance';")" "^25$"

# Business includes PDF statements; allowance is per Space
tpc_q "update public.workspace_plans set plan = 'business' where workspace_id = '$TPC_WS';" >/dev/null
tpc_expect "Business includes standard PDF statements" "$(u1 "select public.credit_quote('$TPC_WS','pdf_statement') ->> 'funding';")" "^included$"
R3="$(u1 "select public.credit_reserve('$TPC_WS','pdf_statement','key-biz-0001') ->> 'reservation_id';")"
tpc_expect "an included statement costs no credits" "$(u1 "select public.my_credit_summary() ->> 'balance';")" "^25$"
tpc_expect "included use is counted for the month" \
  "$(tpc_q "select used from public.service_allowance_usage where workspace_id = '$TPC_WS' and service = 'pdf_statement';")" "^1$"
u1 "select public.credit_release('$R3','failed');" >/dev/null
tpc_expect "a failed included statement frees its count" \
  "$(tpc_q "select used from public.service_allowance_usage where workspace_id = '$TPC_WS' and service = 'pdf_statement';")" "^0$"
tpc_q "update public.plan_service_allowances set monthly_included = 1 where plan = 'personal_plus' and service = 'pdf_statement';" >/dev/null
tpc_q "update public.workspace_plans set plan = 'personal_plus' where workspace_id = '$TPC_WS';" >/dev/null
tpc_expect "a Personal allowance is used first" "$(u1 "select public.credit_reserve('$TPC_WS','pdf_statement','key-per-0001') ->> 'funding';")" "^allowance$"
tpc_expect "then credits once the allowance is used" "$(u1 "select public.credit_reserve('$TPC_WS','pdf_statement','key-per-0002') ->> 'funding';")" "^credits$"
tpc_q "update public.plan_service_allowances set monthly_included = 2 where plan = 'personal_plus' and service = 'pdf_statement'; update public.workspace_plans set plan = 'free' where workspace_id = '$TPC_WS';" >/dev/null

# A settled hold stays settled: no release after commit, no commit after release.
tpc_q "select public.credit_grant_internal('$TPC_U1','administrative',20,null,'tpc-order-grant');" >/dev/null
TPC_R1="$(u1 "select public.credit_reserve('$TPC_WS','pdf_statement','key-order-0001') ->> 'reservation_id';")"
u1 "select public.credit_commit('$TPC_R1');" >/dev/null
tpc_expect "a committed charge cannot be released" "$(u1 "select public.credit_release('$TPC_R1','late');")" "reservation_not_open"
TPC_R2="$(u1 "select public.credit_reserve('$TPC_WS','pdf_statement','key-order-0002') ->> 'reservation_id';")"
u1 "select public.credit_release('$TPC_R2','gave up');" >/dev/null
tpc_expect "a released hold cannot be committed" "$(u1 "select public.credit_commit('$TPC_R2');")" "reservation_not_open"
tpc_expect "a replayed key reports the hold's state" "$(u1 "select public.credit_reserve('$TPC_WS','pdf_statement','key-order-0002') ->> 'status';")" "released"

# A queued service is charged on delivery: the hold waits for the worker, which settles it.
tpc_q "select public.credit_grant_internal('$TPC_U1','administrative',40,null,'tpc-queue-grant');" >/dev/null
TPC_BAL0="$(tpc_q "select public.credit_available('$TPC_U1');")"
TPC_Q1="$(u1 "select public.credit_reserve('$TPC_WS','pdf_statement','pdf_statement:queue-0001') ->> 'reservation_id';")"
tpc_expect "a queued hold is marked as awaiting delivery" "$(u1 "select public.credit_await_delivery('$TPC_Q1');")" "^awaiting_delivery$"
tpc_expect "the customer cannot give back a hold awaiting delivery" "$(u1 "select public.credit_release('$TPC_Q1','cancel');")" "awaiting_delivery"
tpc_expect "the customer cannot settle a delivery" "$(u1 "select public.credit_settle_delivery('$TPC_U1','pdf_statement:queue-0001',false,'x');")" "permission denied"
tpc_q "update public.credit_reservations set created_at = now() - interval '2 hours' where id = '$TPC_Q1';" >/dev/null
tpc_q "select public.credit_release_stale();" >/dev/null
tpc_expect "the hourly sweep leaves a hold awaiting delivery alone" "$(tpc_q "select status from public.credit_reservations where id = '$TPC_Q1';")" "^reserved$"
tpc_expect "a failed delivery is given back by the worker" "$(tpc_q "select public.credit_settle_delivery('$TPC_U1','pdf_statement:queue-0001',false,'statement_not_delivered');")" "^released$"
tpc_expect "the credits are back after a failed delivery" "$(tpc_q "select public.credit_available('$TPC_U1');")" "^$TPC_BAL0$"
TPC_Q2="$(u1 "select public.credit_reserve('$TPC_WS','pdf_statement','pdf_statement:queue-0002') ->> 'reservation_id';")"
u1 "select public.credit_await_delivery('$TPC_Q2');" >/dev/null
tpc_expect "a delivered statement is charged by the worker" "$(tpc_q "select public.credit_settle_delivery('$TPC_U1','pdf_statement:queue-0002',true);")" "^committed$"
tpc_expect "settling twice changes nothing" "$(tpc_q "select public.credit_settle_delivery('$TPC_U1','pdf_statement:queue-0002',false);")" "^committed$"
tpc_expect "a delivery charged once costs the price once" "$(tpc_q "select public.credit_available('$TPC_U1');")" "^$((TPC_BAL0 - 10))$"
tpc_expect "a statement asked for while credits were off has nothing to settle" "$(tpc_q "select public.credit_settle_delivery('$TPC_U1','pdf_statement:never-held',true);")" "^none$"
TPC_Q3="$(u1 "select public.credit_reserve('$TPC_WS','pdf_statement','pdf_statement:queue-0003') ->> 'reservation_id';")"
u1 "select public.credit_await_delivery('$TPC_Q3');" >/dev/null
tpc_q "update public.credit_reservations set created_at = now() - interval '8 days' where id = '$TPC_Q3';" >/dev/null
tpc_q "select public.credit_release_stale();" >/dev/null
tpc_expect "a delivery that never comes is given back after 7 days" "$(tpc_q "select status from public.credit_reservations where id = '$TPC_Q3';")" "^released$"

# Expiry
tpc_q "update public.credit_lots set expires_at = now() - interval '1 second' where user_id = '$TPC_U1' and origin = 'promotional';" >/dev/null
tpc_expect "expired promotional credits are not spendable" "$(u1 "select coalesce(public.my_credit_summary() -> 'by_origin' ->> 'promotional', 'none');")" "^\(none\|0\)$"
tpc_q "select public.credit_expire_lots();" >/dev/null
tpc_expect "purchased credits survive expiry" "$(u1 "select public.my_credit_summary() -> 'by_origin' ->> 'purchased';")" "^[0-9]"

# Ledger
tpc_expect "the ledger refuses updates" "$(tpc_q "update public.credit_ledger set amount = 999;")" "credit_ledger_is_append_only"
tpc_expect "the ledger refuses deletes" "$(tpc_q "delete from public.credit_ledger;")" "credit_ledger_is_append_only"
tpc_expect "every lot reconciles with its ledger" \
  "$(tpc_q "select count(*) from public.credit_lots l where l.remaining <> (select coalesce(sum(amount),0) from public.credit_ledger g where g.lot_id = l.id);")" "^0$"
tpc_expect "another person cannot read this ledger" "$(as_user "$TPC_U2" "select count(*) from public.credit_ledger where user_id = '$TPC_U1';" 2>&1 || true)" "^0$"

# Referral rewards: once per qualified friend
TPC_CAMP="$(tpc_q "select id from public.referral_campaigns order by created_at limit 1;")"
if [ -n "$TPC_CAMP" ]; then
  TPC_ATT="$(tpc_q "insert into public.referral_attributions (campaign_id, referrer_id, invitee_id) values ('$TPC_CAMP','$TPC_U2','$TPC_STAFF') returning id;")"
  tpc_q "update public.referral_attributions set status = 'qualified' where id = '$TPC_ATT';" >/dev/null
  tpc_q "update public.referral_attributions set status = 'attributed' where id = '$TPC_ATT'; update public.referral_attributions set status = 'qualified' where id = '$TPC_ATT';" >/dev/null
  tpc_expect "a qualified referral rewards the referrer once" \
    "$(tpc_q "select count(*) || ':' || sum(granted) from public.credit_lots where user_id = '$TPC_U2' and origin = 'referral';")" "^1:15$"
else
  fail "Credits: no referral campaign row to test the referral reward with"
fi

# Console
tpc_expect "a customer cannot use the console" "$(as_user_aal "$TPC_U1" aal2 "select public.console_credit_adjust('$TPC_U2',50,'Goodwill for an outage','2030-01-01','req-cust-01');" 2>&1 || true)" "not_authorized"
tpc_expect "staff need two-step sign-in" "$(as_user_aal "$TPC_STAFF" aal1 "select public.console_credit_overview();" 2>&1 || true)" "mfa_required"
tpc_expect "an adjustment needs a reason" "$(as_user_aal "$TPC_STAFF" aal2 "select public.console_credit_adjust('$TPC_U2',50,'short',null,'req-adj-0001');" 2>&1 || true)" "reason_required"
as_user_aal "$TPC_STAFF" aal2 "select public.console_credit_adjust('$TPC_U2',50,'Goodwill for an outage',null,'req-adj-0002');" >/dev/null 2>&1
as_user_aal "$TPC_STAFF" aal2 "select public.console_credit_adjust('$TPC_U2',50,'Goodwill for an outage',null,'req-adj-0002');" >/dev/null 2>&1
tpc_expect "a repeated adjustment request grants once" "$(tpc_q "select public.credit_available('$TPC_U2');")" "^65$"
tpc_expect "staff cannot adjust their own credits" "$(as_user_aal "$TPC_STAFF" aal2 "select public.console_credit_adjust('$TPC_STAFF',50,'Goodwill for an outage',null,'req-adj-0003');" 2>&1 || true)" "cannot_adjust_own_credits"
tpc_expect "adjustments are audited" "$(tpc_q "select count(*) from public.console_audit_events where action = 'credits.adjusted';")" "^1$"
tpc_expect "the overview reports no discrepancies" "$(as_user_aal "$TPC_STAFF" aal2 "select public.console_credit_overview() ->> 'discrepancies';" 2>&1 || true)" "^0$"
tpc_expect "enabling a service needs a price" "$(as_user_aal "$TPC_STAFF" aal2 "select public.console_credit_service_save('specialized_report',null,true);" 2>&1 || true)" "price_required"
tpc_expect "enabling a reward needs an amount" "$(as_user_aal "$TPC_STAFF" aal2 "select public.console_credit_reward_save('campaign',null,null,true);" 2>&1 || true)" "credits_needed_to_enable"
tpc_expect "a configuration change is audited" "$(as_user_aal "$TPC_STAFF" aal2 "select public.console_credit_service_save('specialized_report',20,false);" >/dev/null 2>&1; tpc_q "select count(*) from public.console_audit_events where action = 'credits.service_saved' and target_id = 'specialized_report';")" "^1$"

# --- Lender summaries and AI assessments (20270325000100): members read, only the service writes ----
tpc_q "set role service_role; insert into public.lender_summaries (workspace_id, created_by, client_token, months, period_start, period_end, timezone, currency, figures) values ('$TPC_WS','$TPC_U1','11111111-1325-4000-8000-000000000001',3,current_date - 90,current_date,'Africa/Kigali','RWF','{}'); insert into public.ai_assessments (workspace_id, created_by, client_token, period_start, period_end, assessment, provider, model) values ('$TPC_WS','$TPC_U1','11111111-1325-4000-8000-000000000002',current_date - 30,current_date,'{}','anthropic','test-model');" >/dev/null
for t in lender_summaries ai_assessments; do
  tpc_expect "a member can read the Space's $t" "$(u1 "select count(*) from public.$t;")" "^1$"
  tpc_expect "a non-member cannot read $t" "$(as_user "$TPC_U2" "select count(*) from public.$t where workspace_id = '$TPC_WS';" 2>&1 || true)" "^0$"
  tpc_expect "a customer cannot write $t" "$(u1 "insert into public.$t (workspace_id) values ('$TPC_WS');")" "permission denied"
  tpc_expect "a customer cannot change $t" "$(u1 "update public.$t set created_at = now();")" "permission denied"
done
tpc_expect "a request key is stored once per Space" \
  "$(tpc_q "set role service_role; insert into public.ai_assessments (workspace_id, created_by, client_token, period_start, period_end, assessment, provider, model) values ('$TPC_WS','$TPC_U1','11111111-1325-4000-8000-000000000002',current_date - 30,current_date,'{}','anthropic','test-model');")" "ai_assessments_request_key"
tpc_expect "a member can delete a lender summary" "$(u1 "delete from public.lender_summaries where workspace_id = '$TPC_WS' returning 'deleted';")" "deleted"
tpc_q "delete from public.ai_assessments where workspace_id = '$TPC_WS';" >/dev/null

# Leave shared state as found.
psql -d pfe_rls >/dev/null <<SQL
update public.credit_controls set enabled = false;
update public.credit_services set enabled = false, credit_cost = case service when 'pdf_statement' then 5 when 'specialized_report' then 15 else 20 end;
update public.credit_reward_rules set enabled = false, credits = case event when 'welcome' then 10 when 'onboarding_complete' then 10 when 'referral_qualified' then 25 when 'feedback_participation' then 5 end,
  expires_days = case event when 'referral_qualified' then 180 when 'campaign' then null else 90 end;
update public.subscription_provider_controls set enabled = false where provider = 'apple';
SQL
# Later suites (growth_v2.sh) exercise the engine with retired products again.
tpc_all_on_sale

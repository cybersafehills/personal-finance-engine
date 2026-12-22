# shellcheck shell=bash
# Sourced by run_migration_tests.sh after referral_rewards.sh. Reuses pass, fail, as_user,
# USER_A and USER_B. Covers 20270325000000: plan credits per Space, own (bought and reward)
# credits per person, costs in credit_costs, and the monthly AI limit.
echo "=== OneLedger Credits ==="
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
u1() { as_user "$TPC_U1" "$1" 2>&1 || true; }
u2() { as_user "$TPC_U2" "$1" 2>&1 || true; }
svc() { tpc_q "set role service_role; $1"; }
# res KIND KEY [UNITS] [BOUGHT_OK] [USER]
res() { local who=null; if [ -n "${5:-}" ]; then who="'$5'"; fi
  svc "select public.pricing_reserve_credit('$TPC_WS','$1','$2',${3:-1},${4:-true},$who);" | tail -1; }
bal() { u1 "select public.pricing_credit_status('$TPC_WS') -> 'balance' ->> '$1';"; }
split() { tpc_q "select cost || ':' || bought from public.pricing_credit_operations where operation_key = '$1';"; }

# --- Dark by default ------------------------------------------------------------------------
tpc_expect "the approved rewards are stored, every reward disabled" \
  "$(tpc_q "select string_agg(event || '=' || coalesce(credits::text, '-') || '/' || coalesce(expires_days::text, '-') || ':' || enabled, ',' order by event collate \"C\") from public.credit_reward_rules;")" \
  "^campaign=-/-:false,feedback_participation=10/90:false,onboarding_complete=20/90:false,referral_qualified=50/180:false,welcome=20/90:false$"
tpc_expect "the approved costs are stored in one table" \
  "$(tpc_q "select string_agg(item || '=' || credits || coalesce('/' || plan_monthly_limit, ''), ',' order by item collate \"C\") from public.credit_costs;")" \
  "^accountant=50,ai=80/12,extractions=20,lender_summary=10,packs=30,reports=10,statements=10,statements_detailed=20$"
tpc_expect "the approved monthly plan credits and trials are stored" \
  "$(tpc_q "select string_agg(plan || '=' || plan_credits || '/' || coalesce(trial_plan_credits::text, '-'), ',' order by plan collate \"C\") from public.pricing_plan_policy;")" \
  "^business=2500/500,free=50/-,household=1200/250,personal_plus=250/60$"
tpc_expect "a Business trial is recorded as a trial, with the trial's 500 credits (20270402000000)" \
  "$(tpc_q "begin;
    update public.subscription_provider_controls set enabled = true, reconcile_entitlements = true where provider = 'apple';
    with i as (insert into public.subscription_purchase_intents (user_id, workspace_id, product_id, provider) values ('$TPC_U1','$TPC_WS','business_monthly','apple') returning id)
      select 'r=' || public.apply_verified_subscription_event(i.id,'apple','tpc-biz-1','tpc-biz','business_monthly','trialing',now() + interval '7 days',now(),'production') from i;
    select 'p=' || w.plan || '/' || (w.trial_ends_at is not null) || '/' || c.trial || '/' || p.total from public.workspace_plans w, public.pricing_credit_cycle(w.workspace_id) c, public.pricing_credit_pool(w.workspace_id, c.cycle_start, c.trial) p where w.workspace_id = '$TPC_WS';
    rollback;" | tr '\n' ' ')" "r=applied p=business/true/true/500"
tpc_expect "nothing is charged while the four plans are off" "$(res reports dark-1)" "^disabled$"
tpc_expect "a hold is refused while off" "$(u1 "select public.credit_reserve('$TPC_WS','ai_assessment','ai_assessment:dark');")" "service_unavailable"
tpc_expect "welcome credits are not offered while off" "$(u1 "select public.claim_welcome_credits() ->> 'reason';")" "not_offered"
tpc_expect "customers cannot write lots" \
  "$(u1 "insert into public.credit_lots (user_id, origin, granted, remaining, source_key) values ('$TPC_U1','purchased',1000,1000,'fake');")" "permission denied"
tpc_expect "customers cannot read or change costs" "$(u1 "update public.credit_costs set credits = 1;")" "permission denied"
tpc_expect "customers cannot grant themselves credits" "$(u1 "select public.credit_grant_internal('$TPC_U1','purchased',1000,null,'fake-key');")" "permission denied"
tpc_expect "customers cannot use the meter directly" "$(u1 "select public.pricing_reserve_credit('$TPC_WS','reports','x');")" "permission denied"

# --- Plan credits: one total per Space ------------------------------------------------------
tpc_q "update public.plan_enforcement_controls set four_plan_enabled = true;" >/dev/null
tpc_expect "a Free Space has 50 credits" "$(bal remaining)" "^50$"
for k in 1 2 3; do res reports "r$k" >/dev/null; done
tpc_expect "a report costs 10" "$(split r1)" "^10:0$"
tpc_expect "any kind draws on the same total" "$(res statements s1)" "^acquired$"
tpc_expect "the status counts uses left and shows the cost" \
  "$(u1 "select (s -> 'credits' -> 'reports' ->> 'remaining') || '/' || (s -> 'credits' -> 'statements' ->> 'remaining') || '/' || (s -> 'credits' -> 'ai' ->> 'remaining') || '/' || (s -> 'credits' -> 'reports' ->> 'cost') from public.pricing_credit_status('$TPC_WS') s;")" "^1/1/0/10$"
tpc_expect "a detailed statement costs 20" "$(res statements s2 2)" "^exhausted$"

# --- A person's own credits -----------------------------------------------------------------
tpc_q "update public.credit_controls set enabled = true;" >/dev/null
tpc_expect "purchased credits cannot be given an expiry" \
  "$(tpc_q "select public.credit_grant_internal('$TPC_U1','purchased',200,now() + interval '1 day','tpc-buy-x');")" "purchased_credits_never_expire"
tpc_q "select public.credit_grant_internal('$TPC_U1','purchased',200,null,'tpc:txn:1');" >/dev/null
tpc_q "select public.credit_grant_internal('$TPC_U1','purchased',200,null,'tpc:txn:1');" >/dev/null
tpc_expect "a replayed purchase grants once, to the buyer" "$(bal bought)/$(bal remaining)" "^200/210$"
tpc_expect "unattended work never spends own credits" "$(res statements s3 2 false "$TPC_U1")" "^exhausted$"
tpc_expect "with nobody named, own credits are not spent" "$(res statements s3 2 true)" "^exhausted$"
tpc_expect "a 20-credit statement takes the last 10 plan credits and 10 of the spender's" "$(res statements s2 2 true "$TPC_U1")" "^acquired$"
tpc_expect "the split and the spender are recorded" \
  "$(tpc_q "select cost || ':' || bought || ':' || (spender = '$TPC_U1') from public.pricing_credit_operations where operation_key = 's2';")" "^20:10:true$"
svc "select public.pricing_finish_credit('$TPC_WS','statements','s2',false);" >/dev/null
tpc_expect "a failed delivery gives back both parts" "$(bal plan_remaining)/$(bal bought)" "^10/200$"
tpc_expect "own credits cannot unlock AI on this plan" "$(res ai a1 1 true "$TPC_U1")" "^exhausted$"
tpc_expect "nor packs" "$(res packs p1 1 true "$TPC_U1")" "^exhausted$"
tpc_expect "and the quote says so" "$(u1 "select public.credit_quote('$TPC_WS','ai_assessment') ->> 'funding';")" "^unavailable$"
res reports r4 >/dev/null
tpc_expect "with plan credits gone, a lender summary is quoted against own ones" \
  "$(u1 "select (q ->> 'funding') || ':' || (q ->> 'credit_cost') from public.credit_quote('$TPC_WS','specialized_report') q;")" "^credits:10$"
R1="$(u1 "select public.credit_reserve('$TPC_WS','specialized_report','specialized_report:one') ->> 'reservation_id';")"
tpc_expect "a lender summary takes 10 of the caller's credits" "$(bal bought)" "^190$"
tpc_expect "the same key is not charged twice" "$(u1 "select public.credit_reserve('$TPC_WS','specialized_report','specialized_report:one') ->> 'replayed';")" "^true$"
tpc_expect "a non-member cannot settle it" "$(u2 "select public.credit_commit('$R1');")" "reservation_not_found"
tpc_expect "it is committed" "$(u1 "select public.credit_commit('$R1');")" "^committed$"
# Giving a hold back is the server's alone (20270412000200): a person who could do it while the
# service runs would get the result free.
RH1="$(u1 "select public.credit_reserve('$TPC_WS','specialized_report','specialized_report:held-1') ->> 'reservation_id';")"
tpc_expect "the person who holds credits cannot give the hold back" "$(u1 "select public.credit_release('$RH1');")" "permission denied"
tpc_expect "nor through the server's function" "$(u1 "select public.credit_release_for('$TPC_U1','$RH1');")" "permission denied"
tpc_expect "so the charge still goes through" "$(u1 "select public.credit_commit('$RH1');")/$(bal bought)" "^committed/180$"
tpc_expect "a charge that went through cannot be given back" "$(svc "select public.credit_release_for('$TPC_U1','$RH1');")" "reservation_not_open"
RH2="$(u1 "select public.credit_reserve('$TPC_WS','specialized_report','specialized_report:held-2') ->> 'reservation_id';")"
tpc_expect "the server cannot give it back for somebody else" "$(svc "select public.credit_release_for('$TPC_U2','$RH2');")" "reservation_not_found"
tpc_expect "the server gives back a hold that was not delivered, once" \
  "$(svc "select public.credit_release_for('$TPC_U1','$RH2');")/$(svc "select public.credit_release_for('$TPC_U1','$RH2');")/$(bal bought)" "^released/released/180$"
tpc_expect "a statement hold cannot be released through it" \
  "$(svc "select public.credit_release_for('$TPC_U1','$(tpc_q "select id from public.pricing_credit_operations where operation_key = 's1';")');")" "reservation_not_found"
psql -d pfe_rls -q -c "select public.credit_grant_internal('$TPC_U1','purchased',10,null,'tpc:txn:release');" >/dev/null

# --- A shared Personal Plus Space: plan credits shared, own credits not --------------------
psql -d pfe_rls >/dev/null <<SQL
update public.workspace_plans set plan = 'household' where workspace_id = '$TPC_WS';
insert into public.workspace_memberships (workspace_id, user_id, role, status) values ('$TPC_WS', '$TPC_U2', 'member', 'active');
SQL
tpc_expect "a member sees the Space's plan credits and none of another's" \
  "$(u2 "select (s -> 'balance' ->> 'plan_remaining') || '/' || (s -> 'balance' ->> 'bought') from public.pricing_credit_status('$TPC_WS') s;")" "^1150/0$"
tpc_expect "a member cannot see another's lots" "$(u2 "select count(*) from public.credit_lots;")" "^0$"
tpc_expect "or their history" "$(u2 "select count(*) from public.credit_ledger;")" "^0$"
tpc_expect "while the owner sees their own" "$(u1 "select count(*) > 0 from public.credit_lots;")" "^t$"
for k in $(seq 1 12); do res ai "ai-$k" 1 true "$TPC_U2" >/dev/null; done
tpc_expect "an AI insight costs 80" "$(split ai-1)" "^80:0$"
tpc_expect "after 12 AI insights the plan pays for no more, even with plan credits left" "$(res ai ai-13 1 true "$TPC_U2")" "^exhausted$"
tpc_expect "the 13th is shown as unavailable to a member without own credits" \
  "$(u2 "select s -> 'credits' -> 'ai' ->> 'remaining' from public.pricing_credit_status('$TPC_WS') s;")" "^0$"
tpc_q "update public.credit_costs set plan_monthly_limit = 13 where item = 'ai';" >/dev/null
tpc_expect "the limit is configurable" "$(res ai ai-13 1 true "$TPC_U2")" "^acquired$"
tpc_q "update public.credit_costs set plan_monthly_limit = 12 where item = 'ai';" >/dev/null
tpc_expect "an unattended AI insight past the limit is refused" "$(res ai ai-14 1 false "$TPC_U1")" "^exhausted$"
tpc_expect "past the limit, only the person's own credits pay" "$(res ai ai-14 1 true "$TPC_U1")/$(split ai-14)" "^acquired/80:80$"
tpc_expect "own credits are the spender's alone" "$(bal bought)" "^110$"
svc "do \$\$ begin for g in 1..300 loop exit when public.pricing_reserve_credit('$TPC_WS','reports','fill-' || g, 1, false, null) <> 'acquired'; end loop; end \$\$;" >/dev/null
tpc_expect "the Space's plan credits are used up" "$(bal plan_remaining)" "^0$"
tpc_q "insert into public.statement_packs (pack_id, workspace_id, statement_ids, status, created_by) values ('OL-PK-20261220-TPCAA1','$TPC_WS','{}','generating','$TPC_U1');" >/dev/null
TPC_PACK="$(tpc_q "select id from public.statement_packs where pack_id = 'OL-PK-20261220-TPCAA1';")"
tpc_expect "a pack created by the server for its creator spends the creator's credits" \
  "$(tpc_q "select cost || ':' || bought || ':' || (spender = '$TPC_U1') from public.pricing_credit_operations where operation_key = '$TPC_PACK';")" "^30:30:true$"
tpc_q "update public.statement_packs set status = 'failed' where id = '$TPC_PACK';" >/dev/null
tpc_expect "a failed pack gives them back" "$(bal bought)" "^110$"
tpc_expect "a retry nobody signed in for never spends the creator's credits" \
  "$(tpc_q "update public.statement_packs set status = 'generating' where id = '$TPC_PACK';")" "credits_exhausted:packs"
tpc_expect "a member without own credits cannot create one" \
  "$(tpc_q "insert into public.statement_packs (pack_id, workspace_id, statement_ids, status, created_by) values ('OL-PK-20261220-TPCAA2','$TPC_WS','{}','generating','$TPC_U2');")" "credits_exhausted:packs"
tpc_expect "the creator's balance is untouched" "$(bal bought)" "^110$"
tpc_expect "welcome credits go to the person" "$(tpc_q "update public.credit_reward_rules set enabled = true where event = 'welcome';" >/dev/null; u1 "select public.claim_welcome_credits() ->> 'granted';")" "^true$"
R2="$(u1 "select public.credit_reserve('$TPC_WS','specialized_report','specialized_report:two') ->> 'reservation_id';")"
tpc_expect "expiring reward credits are spent before bought ones" \
  "$(tpc_q "select l.origin from public.credit_operation_lots ol join public.credit_lots l on l.id = ol.lot_id where ol.operation_id = '$R2';")" "^promotional$"
tpc_expect "each person's balance is the Space's plan credits plus their own" \
  "$(u1 "select public.my_credit_summary('$TPC_WS') ->> 'balance';")/$(u2 "select public.my_credit_summary('$TPC_WS') ->> 'balance';")" "^120/0$"
tpc_expect "the history cannot be rewritten" "$(tpc_q "update public.credit_ledger set amount = 0 where amount > 0;")" "credit_ledger_is_append_only"

# --- Console ----------------------------------------------------------------------------------
staff() { as_user_aal "$TPC_STAFF" aal2 "$1" 2>&1 || true; }
tpc_expect "an owner can add credits to a person with a reason" \
  "$(staff "select public.console_credit_adjust('$TPC_U1', 30, 'Goodwill for a failed export', null, 'tpc-adjust-1') ->> 'balance';")" "^150$"
staff "select public.console_credit_reverse('$R1', 'The summary came out wrong');" >/dev/null
tpc_expect "and reverse a delivered use, back to whoever paid" \
  "$(tpc_q "select status from public.pricing_credit_operations where id = '$R1';")/$(staff "select public.console_credit_customer('$TPC_U1') ->> 'balance';")" "^released/160$"
tpc_expect "every lot still matches its ledger" \
  "$(tpc_q "select count(*) from public.credit_lots l where l.remaining <> (select coalesce(sum(amount), 0) from public.credit_ledger g where g.lot_id = l.id);")" "^0$"

# Leave shared state as found.
psql -d pfe_rls >/dev/null <<SQL
update public.credit_controls set enabled = false;
update public.credit_reward_rules set enabled = false;
update public.plan_enforcement_controls set four_plan_enabled = false;
SQL

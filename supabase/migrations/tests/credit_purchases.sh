# shellcheck shell=bash
# Sourced by run_migration_tests.sh after three_plan_credits.sh. Reuses pass, fail, as_user.
# Covers 20270325000200: the credit pack catalogue (seeded inactive), switches, purchase grants (idempotent on
# the store transaction id), refusals, and refunds of the unspent part only.
echo "=== Purchased OneLedger Credits ==="
cpx_expect() { if printf '%s' "$2" | grep -q "$3"; then pass "Credit packs: $1"; else fail "Credit packs: $1 (got: $2)"; fi; }
cpx_q() { psql -d pfe_rls -q -t -A -c "$1" 2>&1 || true; }
cpx_svc() { cpx_q "set role service_role; $1"; }
CPX_U1="dddddddd-1325-4000-8000-0000000000c1"
CPX_U2="dddddddd-1325-4000-8000-0000000000c2"
cpx_q "insert into auth.users (id, email, email_confirmed_at) values ('$CPX_U1','cpx-one@example.test', now()), ('$CPX_U2','cpx-two@example.test', now());" >/dev/null
CPX_WS="$(cpx_q "select workspace_id from public.workspace_memberships where user_id = '$CPX_U1' and role = 'owner' limit 1;")"
# A real Space (not on the sandbox list), made before the plan limits are switched on below.
CPX_REAL="$(as_user "$CPX_U2" "select public.create_household_workspace('CPX real household');" | grep -Eo '[0-9a-f-]{36}' | head -1)"
cpx_q "update public.workspace_plans set plan = 'household' where workspace_id = '$CPX_REAL';" >/dev/null
grant1() { cpx_svc "select public.credit_purchase_grant('apple','${2:-$CPX_U1}','${3:-cpx.pack.50}','$1','${4:-production}', ${5:-false}) ->> 'status';"; }
bal1() { as_user "$CPX_U1" "select coalesce(public.my_credit_summary() -> 'by_origin' ->> 'purchased', '0');" 2>&1 || true; }

# --- Dark and empty -----------------------------------------------------------------------
cpx_expect "only the three approved Apple packs are seeded, all inactive" \
  "$(cpx_q "select string_agg(provider || ':' || product_id || '=' || credits || '/' || active, ',' order by credits) from public.credit_packs;")" \
  "^apple:me.oneledger.credits.100=100/false,apple:me.oneledger.credits.300=300/false,apple:me.oneledger.credits.750=750/false$"
cpx_expect "every provider's purchases are off, sandbox off" \
  "$(cpx_q "select string_agg(provider || '=' || enabled || '/' || allow_sandbox, ',' order by provider collate \"C\") from public.credit_purchase_controls;")" \
  "^apple=false/false,google=false/false,irembo=false/false$"
cpx_expect "nothing is offered while off" "$(cpx_svc "select public.credit_packs_for_sale('apple')::text;")" '"on": false.*"packs": \[\]'
cpx_expect "customers cannot read packs or purchases" "$(as_user "$CPX_U1" "select count(*) from public.credit_purchases;" 2>&1 || true)" "permission denied"
cpx_expect "customers cannot grant a purchase" "$(as_user "$CPX_U1" "select public.credit_purchase_grant('apple','$CPX_U1','cpx.pack.50','t-self','production');" 2>&1 || true)" "permission denied"
cpx_expect "customers cannot record a refund" "$(as_user "$CPX_U1" "select public.credit_purchase_refund('apple','t-self','$CPX_U1','cpx.pack.50','production');" 2>&1 || true)" "permission denied"

# Test-only pack and switches (the seeded packs stay inactive).
cpx_svc "insert into public.credit_packs (provider, product_id, credits, label, active) values ('apple','cpx.pack.50',50,'50 credits',true), ('apple','cpx.pack.off',120,'120 credits',false);" >/dev/null
cpx_expect "a purchase is refused while credits are off" "$(grant1 cpx-t-0)" "credits_disabled"
cpx_q "update public.credit_controls set enabled = true; update public.plan_enforcement_controls set four_plan_enabled = true;" >/dev/null
cpx_expect "a purchase is refused while the provider's purchases are off" "$(grant1 cpx-t-0)" "purchases_disabled"
cpx_expect "packs stay hidden while the provider is off" "$(cpx_svc "select public.credit_packs_for_sale('apple') -> 'packs';")" '^\[\]$'
cpx_q "update public.credit_purchase_controls set enabled = true where provider = 'apple';" >/dev/null
cpx_expect "only active packs are offered; every pack id is listed for re-sending" \
  "$(cpx_svc "select (public.credit_packs_for_sale('apple') -> 'packs')::text || (public.credit_packs_for_sale('apple') -> 'product_ids')::text;")" \
  '"product_id": "cpx.pack.50".*\]\[.*"cpx.pack.50", "cpx.pack.off"'
cpx_expect "another provider's packs are not offered" "$(cpx_svc "select public.credit_packs_for_sale('google') -> 'packs';")" '^\[\]$'

# --- Refusals ------------------------------------------------------------------------------
cpx_expect "an unknown product is refused" "$(grant1 cpx-t-1 "$CPX_U1" not.a.pack)" "unknown_pack"
cpx_expect "an inactive pack is refused" "$(grant1 cpx-t-1 "$CPX_U1" cpx.pack.off)" "pack_inactive"
cpx_expect "a sandbox purchase is refused unless sandbox is allowed" "$(grant1 cpx-t-1 "$CPX_U1" cpx.pack.50 sandbox)" "sandbox_disabled"
cpx_expect "a refused purchase grants nothing" "$(bal1)" "^0$"
cpx_expect "a refused purchase leaves no record" "$(cpx_q "select count(*) from public.credit_purchases;")" "^0$"

# --- Grant and idempotency -------------------------------------------------------------------
cpx_expect "a verified purchase of an active pack is granted" "$(grant1 cpx-t-1)" "^granted$"
cpx_expect "the pack's credits are added" "$(bal1)" "^50$"
cpx_expect "the replayed transaction grants nothing more" "$(grant1 cpx-t-1)" "^duplicate$"
cpx_expect "still 50 after the replay" "$(bal1)" "^50$"
cpx_expect "the lot is purchased and never expires" \
  "$(cpx_q "select origin || ':' || coalesce(expires_at::text, 'never') from public.credit_lots l join public.credit_purchases p on p.lot_id = l.id where p.transaction_ref = 'cpx-t-1';")" "^purchased:never$"
cpx_expect "another person cannot claim the same transaction" "$(grant1 cpx-t-1 "$CPX_U2")" "belongs_to_another_account"
cpx_expect "a replay is still a duplicate after the pack is switched off" \
  "$(cpx_svc "update public.credit_packs set active = false where product_id = 'cpx.pack.50';" >/dev/null; grant1 cpx-t-1; cpx_svc "update public.credit_packs set active = true where product_id = 'cpx.pack.50';" >/dev/null)" "^duplicate$"
cpx_q "update public.credit_purchase_controls set allow_sandbox = true where provider = 'apple';" >/dev/null
cpx_expect "with sandbox on, a buyer who is not a test account still gets nothing" "$(grant1 cpx-t-sbx "$CPX_U1" cpx.pack.50 sandbox)" "sandbox_disabled"
cpx_expect "that refusal adds no credits and no record" "$(bal1)/$(cpx_q "select count(*) from public.credit_purchases where transaction_ref = 'cpx-t-sbx';")" "^50/0$"
cpx_q "insert into public.billing_sandbox_spaces (workspace_id, note) values ('$CPX_WS', 'credit pack test');" >/dev/null
cpx_q "insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$CPX_REAL', '$CPX_U1', 'member', 'active', now());" >/dev/null
cpx_expect "a test account that is also in a real Space gets nothing" "$(grant1 cpx-t-sbx "$CPX_U1" cpx.pack.50 sandbox)" "sandbox_disabled"
cpx_q "delete from public.workspace_memberships where workspace_id = '$CPX_REAL' and user_id = '$CPX_U1';" >/dev/null
cpx_expect "sandbox is granted to a test account once explicitly allowed (App Review)" "$(grant1 cpx-t-sbx "$CPX_U1" cpx.pack.50 sandbox)" "^granted$"
cpx_q "update public.credit_purchase_controls set allow_sandbox = false where provider = 'apple';" >/dev/null
cpx_expect "an already-revoked transaction is never granted" "$(grant1 cpx-t-rev "$CPX_U1" cpx.pack.50 production true)" "^refunded$"
cpx_expect "and submitting it again still grants nothing" "$(grant1 cpx-t-rev)" "^refunded$"
cpx_expect "balance counts only the two granted packs" "$(bal1)" "^100$"

# --- Refunds: only the unspent part, recorded for review ------------------------------------
# Use up the Free Space's 50 plan credits, then two lender summaries (10 each) from bought ones:
# one delivered, one still held.
for k in 1 2 3 4; do cpx_svc "select public.pricing_reserve_credit('$CPX_WS','reports','cpx-plan-$k');" >/dev/null; done
cpx_svc "select public.pricing_reserve_credit('$CPX_WS','statements','cpx-plan-5');" >/dev/null
as_user "$CPX_U1" "select public.credit_reserve('$CPX_WS','specialized_report','specialized_report:cpx-spend');" >/dev/null 2>&1 || true
CPX_RES="$(cpx_q "select id from public.pricing_credit_operations where operation_key = 'specialized_report:cpx-spend';")"
as_user "$CPX_U1" "select public.credit_commit('$CPX_RES');" >/dev/null 2>&1 || true
as_user "$CPX_U1" "select public.credit_reserve('$CPX_WS','specialized_report','specialized_report:cpx-hold');" >/dev/null 2>&1 || true
cpx_expect "bought credits are spent once the plan's are used" "$(bal1)" "^80$"
CPX_LOT1="$(cpx_q "select lot_id from public.credit_purchases where transaction_ref = 'cpx-t-1';")"
CPX_LEFT="$(cpx_q "select remaining from public.credit_lots where id = '$CPX_LOT1';")"
cpx_expect "the refund removes only the unspent part of that lot" \
  "$(cpx_svc "select public.credit_purchase_refund('apple','cpx-t-1','$CPX_U1','cpx.pack.50','production','REFUND') ->> 'removed';")" "^${CPX_LEFT}$"
cpx_expect "the refunded lot has nothing left" "$(cpx_q "select remaining from public.credit_lots where id = '$CPX_LOT1';")" "^0$"
cpx_expect "the other purchase is untouched" "$(cpx_q "select remaining from public.credit_lots l join public.credit_purchases p on p.lot_id = l.id where p.transaction_ref = 'cpx-t-sbx';")" "^50$"
cpx_expect "spent and held credits are recorded for owner review" \
  "$(cpx_q "select status || ':' || refund_removed || '+' || refund_held || '+' || refund_spent || '=' || credits || ':' || needs_review from public.credit_purchases where transaction_ref = 'cpx-t-1';")" \
  "^refunded:${CPX_LEFT}+[0-9]*+[0-9]*=50:true$"
cpx_expect "removed + held + spent adds up to the pack" \
  "$(cpx_q "select refund_removed + refund_held + refund_spent from public.credit_purchases where transaction_ref = 'cpx-t-1';")" "^50$"
cpx_expect "a repeated refund changes nothing" \
  "$(cpx_svc "select public.credit_purchase_refund('apple','cpx-t-1','$CPX_U1','cpx.pack.50','production') ->> 'status';")" "^duplicate$"
cpx_expect "the person sees the removal in their history" \
  "$(as_user "$CPX_U1" "select public.my_credit_summary() -> 'activity';" 2>&1 || true)" "Refunded by the store"
cpx_expect "every lot still matches its ledger after the refund" \
  "$(cpx_q "select count(*) from public.credit_lots l where l.remaining <> (select coalesce(sum(amount), 0) from public.credit_ledger g where g.lot_id = l.id);")" "^0$"
cpx_expect "a refunded purchase is never granted again" "$(grant1 cpx-t-1)" "^refunded$"
cpx_expect "a refund that arrives before the purchase is recorded" \
  "$(cpx_svc "select public.credit_purchase_refund('apple','cpx-t-early','$CPX_U1','cpx.pack.50','production','REFUND') ->> 'status';")" "^recorded$"
cpx_expect "and the later submit grants nothing" "$(grant1 cpx-t-early)" "^refunded$"
cpx_expect "a refund is honoured even with purchases switched off" \
  "$(cpx_q "update public.credit_purchase_controls set enabled = false where provider = 'apple'; update public.credit_controls set enabled = false;" >/dev/null; cpx_svc "select public.credit_purchase_refund('apple','cpx-t-sbx','$CPX_U1','cpx.pack.50','sandbox') ->> 'status';")" "^refunded$"

# --- Rewards: finishing setup (20270325000300) ---------------------------------------------
CPX_U3="dddddddd-1325-4000-8000-0000000000c3"
CPX_U4="dddddddd-1325-4000-8000-0000000000c4"
cpx_q "insert into auth.users (id, email, email_confirmed_at) values ('$CPX_U3','cpx-three@example.test', now()), ('$CPX_U4','cpx-four@example.test', now());" >/dev/null
cpx_rewards() { cpx_q "select count(*) || ':' || coalesce(sum(granted), 0) || ':' || coalesce(max(note), '') from public.credit_lots where user_id = '$1';"; }
as_user "$CPX_U3" "select public.complete_profile_onboarding();" >/dev/null 2>&1 || true
cpx_expect "finishing setup gives nothing while credits and the reward are off" "$(cpx_rewards "$CPX_U3")" "^0:0:$"
cpx_q "update public.credit_controls set enabled = true; update public.credit_reward_rules set enabled = true where event = 'onboarding_complete';" >/dev/null
as_user "$CPX_U3" "select public.complete_profile_onboarding();" >/dev/null 2>&1 || true
cpx_expect "someone who had already finished setup gets nothing later" "$(cpx_rewards "$CPX_U3")" "^0:0:$"
as_user "$CPX_U4" "select public.complete_profile_onboarding();" >/dev/null 2>&1 || true
as_user "$CPX_U4" "select public.complete_profile_onboarding();" >/dev/null 2>&1 || true
cpx_expect "finishing setup gives 20 credits, once" "$(cpx_rewards "$CPX_U4")" "^1:20:Setup complete reward$"
cpx_q "update public.credit_reward_rules set enabled = false where event = 'onboarding_complete';" >/dev/null

# Leave shared state as found.
psql -d pfe_rls >/dev/null <<SQL
delete from public.billing_sandbox_spaces where workspace_id = '$CPX_WS';
update public.credit_controls set enabled = false;
update public.credit_purchase_controls set enabled = false, allow_sandbox = false;
update public.plan_enforcement_controls set four_plan_enabled = false;
delete from public.credit_packs where product_id like 'cpx.%';
SQL

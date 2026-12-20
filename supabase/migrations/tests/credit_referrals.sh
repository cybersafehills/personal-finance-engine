# shellcheck shell=bash
# Sourced by run_migration_tests.sh after three_plan_credits.sh; reuses the rr_ helpers of
# referral_rewards.sh. Covers 20270325000400: credits-only referral campaigns and the
# staff-awarded feedback reward.
echo "=== Referral credits and feedback reward ==="
cr_expect() { if printf '%s' "$2" | grep -q -- "$3"; then pass "Referral credits: $1"; else fail "Referral credits: $1 (wanted $3, got: $2)"; fi; }
cr_lots() { rr_q "select count(*) || ':' || coalesce(sum(granted), 0) || ':' || coalesce(sum(remaining), 0) from public.credit_lots where user_id = '$(rr_id 61)' and origin = 'referral';"; }
cr_att() { rr_q "select id from public.referral_attributions where invitee_id = '$(rr_id "$1")';"; }
rr_q "update public.referral_campaigns set enabled = false;" >/dev/null
rr_q "update public.credit_controls set enabled = false;" >/dev/null

# Free-days campaigns may pay credits for friends past their limit (20270331000000); the one in
# referral_rewards.sh was taken back, so nothing earlier is left to spend.
cr_expect "no earlier campaign left credits to spend" "$(rr_q "select count(*) from public.credit_lots where origin = 'referral' and remaining > 0;")" "^0$"
CR_C="$(rr_save null '{"name":"Credits friends","reward_mode":"credits","reward_plan":"household","referrer_days":30,"qualify_transactions":4,"qualify_active_days":2,"qualify_within_days":30,"max_rewards_per_referrer":1000,"max_referrals":100}')"
cr_expect "a credits campaign can be prepared" "$CR_C" "^[0-9a-f-]\{36\}$"
cr_expect "it gives no premium days and is capped at ten friends" \
  "$(rr_q "select reward_mode || ':' || coalesce(reward_plan, '-') || ':' || referrer_days || ':' || max_rewards_per_referrer from public.referral_campaigns where id = '$CR_C';")" "^credits:-:0:10$"
cr_expect "it cannot start while credits are off" "$(rr_do "$CR_C" launch)" "credits_reward_off"
rr_q "update public.credit_controls set enabled = true; update public.credit_reward_rules set enabled = true where event = 'referral_qualified';" >/dev/null
# A cap of two keeps the test small; the default and the ceiling are ten.
rr_save "'$CR_C'" '{"max_rewards_per_referrer":2}' >/dev/null
cr_expect "the owner can start it once the reward is on" "$(rr_do "$CR_C" launch)" "^live$"
cr_expect "a running credits campaign cannot be raised past ten friends" "$(rr_save "'$CR_C'" '{"max_rewards_per_referrer":11}' "$PAG_STAFF")" "invalid_campaign\|referral_campaign_credits_cap"
cr_expect "the cap stayed" "$(rr_q "select max_rewards_per_referrer from public.referral_campaigns where id = '$CR_C';")" "^2$"
cr_expect "the offer names credits, not a plan" \
  "$(psql -d pfe_rls -t -A -c "set role anon; select (public.referral_public_offer() ->> 'reward') || ':' || (public.referral_public_offer() ->> 'credits') || ':' || coalesce(public.referral_public_offer() ->> 'plan', '-');" 2>&1 | tail -1)" "^credits:50:-$"

rr_user 61 '40 days' '40 days'; CR_CODE="$(rr_code 61)"
for n in 62 63 64; do rr_user $n; rr_claim $n "$CR_CODE" >/dev/null; rr_use $n 4 2; done
rr_q "update public.credit_reward_rules set enabled = false where event = 'referral_qualified';" >/dev/null
rr_q "select public.sweep_referrals();" >/dev/null
cr_expect "friends wait, unpaid and unexpired, while the reward is off" \
  "$(rr_q "select string_agg(distinct status, ',') from public.referral_attributions where referrer_id = '$(rr_id 61)';")" "^attributed$"
rr_q "update public.credit_reward_rules set enabled = true, credits = 40 where event = 'referral_qualified';" >/dev/null
rr_q "select public.sweep_referrals();" >/dev/null
cr_expect "the sweep counts all three friends" \
  "$(rr_q "select count(*) from public.referral_attributions where referrer_id = '$(rr_id 61)' and status = 'qualified';")" "^3$"
cr_expect "the inviter is paid the amount fixed at the start, up to the cap" "$(cr_lots)" "^2:100:100$"
cr_expect "the friend past the cap is recorded as unrewarded" \
  "$(rr_q "select string_agg(reward_status, ',' order by reward_status) from public.referral_attributions where referrer_id = '$(rr_id 61)';")" "^issued,issued,none$"
cr_expect "nobody got premium days" "$(rr_q "select count(*) from public.referral_rewards where campaign_id = '$CR_C';")" "^0$"
cr_expect "the inviter is told what they earned" \
  "$(rr_q "select count(*) > 0 from public.notifications where title = 'You earned 50 OneLedger Credits';")" "^t"
cr_expect "a second sweep pays nothing more" "$(rr_q "select public.sweep_referrals();" >/dev/null; cr_lots)" "^2:100:100$"

# Take back: spend 20 of one reward, then revoke that referral.
rr_q "select public.credit_take_internal('$(rr_id 61)', 20, null, 'adjust', null, 'Test spend of twenty credits', null, null);" >/dev/null
CR_SPENT="$(rr_q "select split_part(source_key, ':', 5) from public.credit_lots where user_id = '$(rr_id 61)' and origin = 'referral' and remaining < granted;")"
cr_expect "a referral can be revoked" "$(rr_review "$CR_SPENT" revoked 'Both accounts are one person')" "^ok$"
cr_expect "only the unspent part of that reward is removed" "$(cr_lots)" "^2:100:50$"
cr_expect "revoking again changes nothing" "$(rr_review "$CR_SPENT" revoked 'Both accounts are one person'; cr_lots)" "2:100:50"
cr_expect "every lot still matches its ledger" \
  "$(rr_q "select count(*) from public.credit_lots l where l.remaining <> (select coalesce(sum(amount), 0) from public.credit_ledger g where g.lot_id = l.id);")" "^0$"
rr_user 65; rr_claim 65 "$CR_CODE" >/dev/null; rr_use 65 4 2
rr_q "select public.sweep_referrals();" >/dev/null
cr_expect "a revoked referral frees its place" "$(cr_lots)" "^3:150:100$"

# --- Feedback: staff-awarded ----------------------------------------------------------------
cr_feedback() { as_user_aal "${3:-$PAG_STAFF}" aal2 "select public.console_credit_feedback_award('$1','$2') ->> 'status';" 2>&1; }
cr_expect "nothing is given while the feedback reward is off" "$(cr_feedback "$(rr_id 62)" ticket-1001)" "^off$"
rr_q "update public.credit_reward_rules set enabled = true where event = 'feedback_participation';" >/dev/null
cr_expect "staff can award it" "$(cr_feedback "$(rr_id 62)" ticket-1001)" "^granted$"
cr_expect "once per person per reference, whatever the case" "$(cr_feedback "$(rr_id 62)" TICKET-1001)" "^already$"
cr_expect "another reference is another award" "$(cr_feedback "$(rr_id 62)" survey-7)" "^granted$"
cr_expect "it gives 10 credits each" "$(rr_q "select sum(granted) from public.credit_lots where user_id = '$(rr_id 62)' and origin = 'promotional';")" "^20$"
cr_expect "a reference is required" "$(cr_feedback "$(rr_id 62)" x)" "invalid_reference"
cr_expect "staff cannot award themselves" "$(cr_feedback "$PAG_STAFF" ticket-1002)" "cannot_adjust_own_credits"
cr_expect "a customer cannot award" "$(cr_feedback "$(rr_id 63)" ticket-1003 "$(rr_id 62)")" "not_authorized"
cr_expect "awards are audited" "$(rr_q "select count(*) from public.console_audit_events where action = 'credits.feedback_awarded';")" "^2$"

# Leave shared state as found.
rr_q "update public.referral_campaigns set enabled = false; update public.credit_controls set enabled = false;
  update public.credit_reward_rules set enabled = false, credits = case event when 'referral_qualified' then 50 else credits end where event in ('referral_qualified', 'feedback_participation');" >/dev/null

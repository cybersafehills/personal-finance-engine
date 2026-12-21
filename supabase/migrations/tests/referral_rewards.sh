# shellcheck shell=bash
# Sourced by run_migration_tests.sh straight after platform_access.sh: reuses as_user, as_user_aal,
# bill_apply, bill_plan, pag_q, PAG_STAFF (platform owner) and PAG_ADMIN (administrator).
# Covers 20270317000000 and 20270331000000 (credits past the free-days limit): campaigns, counting friends, and free days that never collide with
# billing or with access the Platform Owner gives.
echo "=== Referral campaigns and rewards ==="
rr_expect() { if printf '%s' "$2" | grep -q -- "$3"; then pass "Referral rewards: $1"; else fail "Referral rewards: $1 (wanted $3, got: $2)"; fi; }
rr_q() { pag_q "$1"; }
rr_id() { printf 'eeeeeeee-1317-4000-8000-%012d' "$1"; }
rr_console() { as_user_aal "$1" aal2 "$2" 2>&1; }
rr_do() { rr_console "${3:-$PAG_STAFF}" "select public.console_referral_campaign_action('$1','$2');"; }
rr_user() { # <n> [created ago] [confirmed ago]
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "insert into auth.users (id, email, created_at, email_confirmed_at) values ('$(rr_id "$1")','rr-$1@example.test', now() - interval '${2:-1 hour}', now() - interval '${3:-1 hour}');" >/dev/null
}
rr_code() { as_user "$(rr_id "$1")" "select public.my_referral_summary() ->> 'code';" 2>&1; }
rr_claim() { as_user "$(rr_id "$1")" "select public.claim_referral('$2');" 2>&1; }
rr_see() { as_user "$(rr_id "$1")" "select public.my_referral_summary() $2;" 2>&1; }
rr_space() { rr_q "select id from public.workspaces where kind = 'personal' and created_by = '$(rr_id "$1")';"; }
rr_plan() { as_user "$(rr_id "$1")" "select public.get_space_plan('$(rr_space "$1")') ->> '${2:-plan}';" 2>&1; }
# Moves the moment of joining back and records <count> transactions on each of <days> days since.
rr_account() { # <user>: one cash account of their own, made once
  local id; id="$(rr_q "select id from public.accounts where workspace_id = '$(rr_space "$1")' and name = 'RR cash';")"
  [ -n "$id" ] || id="$(psql -d pfe_rls -t -A -c "with s as (insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, created_by) values ('$(rr_id "$1")', 'bank', 'bank_account', 'RR cash', 'RWF', '$(rr_id "$1")') returning id)
    insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) select '$(rr_space "$1")', 'RR cash', 'bank', 'RWF', id from s returning id;" | head -1)"
  printf '%s' "$id"
}
rr_use() { # <user> <per day> <days>
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
    update public.referral_attributions set created_at = now() - interval '6 days' where invitee_id = '$(rr_id "$1")';
    insert into public.transactions (source, account_id, financial_source_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, created_at)
    select 'manual', a.id, a.financial_source_id, a.workspace_id, 'merchant_payment', 'out', 'success', 1000, 0, now(), 'test', now() - make_interval(days => d, mins => n)
    from public.accounts a, generate_series(1, $3) d, generate_series(1, $2) n where a.id = '$(rr_account "$1")';" 2>&1 | grep -i error || true
}
RR_OWNER="$PAG_STAFF"; RR_ADMIN="$PAG_ADMIN"
rr_q "update public.referral_campaigns set enabled = false;" >/dev/null

# --- Who may prepare and start a campaign -----------------------------------
RR_TERMS='{"name":"Launch friends","reward_mode":"premium_days","reward_plan":"household","referrer_days":30,"friend_days":14,"milestones":[{"friends":2,"days":10}],"qualify_transactions":4,"qualify_active_days":2,"qualify_within_days":30,"max_rewards_per_referrer":3,"max_referrals":100,"credits_per_friend":5,"credit_valid_months":6}'
rr_save() { rr_console "${3:-$RR_ADMIN}" "select public.console_referral_campaign_save($1,'$2');"; }
rr_expect "a customer cannot create a campaign" "$(rr_save null "$RR_TERMS" "$PAG_USER")" "not_authorized"
RR_C="$(rr_save null "$RR_TERMS")"
rr_expect "an administrator can prepare a campaign" "$RR_C" "^[0-9a-f-]\{36\}$"
rr_expect "a new campaign is a draft" "$(rr_q "select public.referral_campaign_state(c) from public.referral_campaigns c where id = '$RR_C';")" "^draft$"
rr_expect "an administrator cannot start one" "$(rr_do "$RR_C" launch "$RR_ADMIN")" "not_authorized"
rr_expect "starting needs two-step sign-in" "$(as_user_aal "$RR_OWNER" aal1 "select public.console_referral_campaign_action('$RR_C','launch');" 2>&1)" "mfa_required"
rr_expect "rewards need a plan" "$(rr_save null '{"name":"x","reward_mode":"premium_days","referrer_days":30}')" "invalid_campaign"
rr_expect "rewards need days" "$(rr_save null '{"name":"x","reward_mode":"premium_days","reward_plan":"household"}')" "invalid_campaign"
rr_expect "Business cannot be a reward" "$(rr_save null '{"name":"x","reward_mode":"premium_days","reward_plan":"business","referrer_days":30}')" "invalid_campaign"
rr_expect "a nonsense number is refused cleanly" "$(rr_save null '{"name":"x","max_referrals":"lots"}')" "invalid_campaign"
rr_expect "a missing name is refused" "$(rr_save null '{}')" "invalid_campaign"
rr_expect "bonuses must go up" "$(rr_save null '{"name":"x","reward_mode":"premium_days","reward_plan":"household","referrer_days":3,"milestones":[{"friends":5,"days":1},{"friends":3,"days":1}]}')" "invalid_milestones"
rr_expect "active days must fit the time limit" "$(rr_save null '{"name":"x","qualify_active_days":10,"qualify_within_days":5}')" "invalid_campaign"

rr_user 1 '40 days' '40 days'
rr_expect "a draft shows nothing to people" "$(rr_see 1 "->> 'available'")" "^false$"
rr_expect "the owner can start it" "$(rr_do "$RR_C" launch)" "^live$"
rr_expect "starting is audited" "$(rr_q "select count(*) from public.console_audit_events where action = 'referral.campaign_launch';")" "^1$"
RR_D="$(rr_save null '{"name":"Second"}')"
rr_expect "two campaigns cannot run together" "$(rr_do "$RR_D" launch)" "campaign_already_live"
rr_expect "a draft can be discarded" "$(rr_do "$RR_D" discard)" "^discarded$"
rr_expect "a running campaign cannot be discarded" "$(rr_do "$RR_C" discard)" "invalid_transition"
rr_expect "reward terms are fixed once started" "$(rr_save "'$RR_C'" '{"friend_days":1}' "$RR_OWNER")" "terms_locked"
rr_expect "an administrator cannot widen a running campaign" "$(rr_save "'$RR_C'" '{"max_referrals":5000}')" "not_authorized"
rr_expect "credit terms are fixed once started" "$(rr_save "'$RR_C'" '{"credits_per_friend":50}' "$RR_OWNER")" "terms_locked"
rr_expect "a campaign keeps its credit amount" "$(rr_q "select referral_credits || ':' || referral_credit_days from public.referral_campaigns where id = '$RR_C';")" "^5:180$"
rr_expect "the credit amount cannot be set directly" "$(rr_save null '{"name":"x","reward_mode":"premium_days","reward_plan":"household","referrer_days":3,"referral_credits":100000}' >/dev/null; rr_q "select count(*) from public.referral_campaigns where referral_credits > 100;")" "^0$"
rr_expect "out-of-range credits are refused" "$(rr_save null '{"name":"x","reward_mode":"premium_days","reward_plan":"household","referrer_days":3,"credits_per_friend":101}')" "invalid_campaign"
rr_expect "wording can still change" "$(rr_save "'$RR_C'" '{"headline":"Bring a friend"}')" "^$RR_C$"
rr_expect "the state cannot be changed through save" "$(rr_save "'$RR_C'" '{"enabled":false,"joined_count":99}'; rr_q "select enabled::text || joined_count from public.referral_campaigns where id = '$RR_C';")" "true0"

# --- Joining ----------------------------------------------------------------
RR_CODE="$(rr_code 1)"
rr_expect "codes are short and unambiguous" "$RR_CODE" "^[2-9A-HJ-NP-Z]\{8\}$"
rr_expect "the code stays the same" "$(rr_code 1)" "^$RR_CODE$"
rr_expect "a visitor can read the offer" "$(psql -d pfe_rls -t -A -c "set role anon; select public.referral_public_offer() ->> 'friend_days';" 2>&1 | tail -1)" "^14$"
rr_user 2; rr_user 3; rr_user 4; rr_user 5 '40 days' '40 days'; rr_user 6 '40 days' '1 hour'
rr_expect "an old account cannot apply a code" "$(rr_claim 5 "$RR_CODE")" "referral_unavailable"
rr_expect "nor is it offered the box" "$(rr_see 5 "->> 'can_apply'")" "^false$"
rr_expect "a new account is offered the box" "$(rr_see 2 "->> 'can_apply'")" "^true$"
rr_expect "a code works in lower case with spaces" "$(rr_claim 2 " $(printf '%s' "$RR_CODE" | tr '[:upper:]' '[:lower:]') ")" "^[0-9a-f-]\{36\}$"
rr_expect "someone held before launch counts from when they confirmed" "$(rr_user 7 '41 days' '41 days'; rr_code 7 >/dev/null; rr_claim 6 "$(rr_code 7)")" "^[0-9a-f-]\{36\}$"
rr_expect "you cannot invite yourself" "$(rr_claim 2 "$(rr_code 2)")" "referral_unavailable"
rr_expect "two people cannot invite each other" "$(rr_q "update auth.users set email_confirmed_at = now() where id = '$(rr_id 1)';" >/dev/null; rr_claim 1 "$(rr_code 2)")" "referral_unavailable"
rr_expect "a wrong code gives the same answer" "$(rr_claim 3 ZZZZZZZZ)" "referral_unavailable"
rr_expect "the inviter is told, without a name" "$(rr_q "select title || '|' || body from public.notifications where user_id = '$(rr_id 1)' and channel = 'in_app' order by created_at desc limit 1;")" "A friend joined"
rr_expect "joining alone earns nothing" "$(rr_q "select count(*) from public.referral_rewards;")" "^0$"

# --- Counting ---------------------------------------------------------------
rr_use 2 4 1
rr_expect "enough transactions on one day do not count" "$(rr_see 2 "-> 'invitation' ->> 'status'")" "^attributed$"
rr_expect "a friend sees their own progress" "$(rr_see 2 "-> 'invitation' ->> 'active_days'")" "^1$"
if rr_see 1 "" | grep -Eq '"invitee_id"|"transactions"|rr-2@'; then fail "Referral rewards: the inviter can see a friend's activity"; else pass "Referral rewards: the inviter sees numbers only"; fi
rr_use 2 4 2
rr_expect "opening the page counts a friend who is ready" "$(rr_see 1 "->> 'counted'")" "^1$"
rr_expect "the inviter now has VIP" "$(rr_plan 1)" "^household$"
rr_expect "the plan says where it came from" "$(rr_plan 1 grant_source)" "^referral$"
rr_expect "the friend has VIP too" "$(rr_plan 2)" "^household$"
rr_expect "the billing plan is untouched" "$(bill_plan "$(rr_space 1)")" "^free$"
rr_expect "the inviter gets 30 days" "$(rr_q "select round(extract(epoch from ends_at - now()) / 86400) from public.referral_rewards where user_id = '$(rr_id 1)';")" "^30$"
rr_expect "the friend gets 14 days" "$(rr_q "select days from public.referral_rewards where user_id = '$(rr_id 2)';")" "^14$"
rr_expect "both are told what they earned" "$(rr_q "select count(*) from public.notifications where channel = 'in_app' and title in ('You earned 30 days of VIP', 'You earned 14 days of VIP') and user_id in ('$(rr_id 1)','$(rr_id 2)');")" "^2$"
rr_see 1 "" >/dev/null; rr_see 2 "" >/dev/null; rr_q "select public.sweep_referrals();" >/dev/null
rr_expect "checking again pays nothing more" "$(rr_q "select count(*) from public.referral_rewards;")" "^2$"
rr_expect "limits follow the reward" "$(rr_q "select coalesce(public.workspace_plan_limit('$(rr_space 1)','wallets')::text, 'none');")" "^none$"
rr_expect "another person cannot read rewards" "$(as_user "$(rr_id 3)" "select count(*) from public.referral_rewards;")" "^0$"
rr_expect "people cannot write rewards" "$(as_user "$(rr_id 1)" "update public.referral_rewards set days = 365;" 2>&1)" "permission denied"
rr_expect "people cannot run the award" "$(as_user "$(rr_id 1)" "select public.referral_evaluate('$(rr_id 1)');" 2>&1)" "permission denied"
rr_expect "people cannot run the sweep" "$(as_user "$(rr_id 1)" "select public.sweep_referrals();" 2>&1)" "permission denied"

# A second friend, checked by three sessions at once: one reward, plus the two-friend bonus.
rr_claim 3 "$RR_CODE" >/dev/null; rr_use 3 4 2
RR_PIDS=()
for n in 1 2 3; do rr_q "select public.sweep_referrals();" >/dev/null & RR_PIDS+=($!); done
for n in "${RR_PIDS[@]}"; do wait "$n"; done
rr_expect "three checks at once pay once" "$(rr_q "select count(*) || ':' || sum(days) from public.referral_rewards where user_id = '$(rr_id 1)';")" "^3:70$"
rr_expect "the days follow one another" "$(rr_q "select round(extract(epoch from max(ends_at) - now()) / 86400) from public.referral_rewards where user_id = '$(rr_id 1)';")" "^70$"
rr_expect "the person sees one end date" "$(as_user "$(rr_id 1)" "select round(extract(epoch from (public.get_space_plan('$(rr_space 1)') ->> 'grant_expires_at')::timestamptz - now()) / 86400);")" "^70$"

# --- Beside the owner's free access and billing -------------------------------
rr_grant() { rr_console "$RR_OWNER" "select public.console_access_grant('$(rr_id 1)','$(rr_space 1)','$1',$2,$3,'Ongoing demonstration account');"; }
rr_expect "the owner can also give this Space access" "$(rr_grant business "now() + interval '1 month'" false)" "^[0-9a-f-]\{36\}$"
rr_expect "the higher of the two applies" "$(rr_plan 1)" "^business$"
rr_expect "the reward is still there" "$(rr_q "select count(*) from public.referral_rewards where user_id = '$(rr_id 1)' and status = 'active' and starts_at <= now();")" "^1$"
rr_see 1 "" >/dev/null
RR_G="$(rr_q "select id from public.platform_access_grants where workspace_id = '$(rr_space 1)' and status = 'active';")"
rr_console "$RR_OWNER" "select public.console_access_revoke('$RR_G','Demonstration has finished');" >/dev/null
rr_expect "taking the owner's access away leaves the reward" "$(rr_plan 1)" "^household$"
rr_see 1 "" >/dev/null
rr_expect "nothing earned was lost" "$(rr_q "select round(extract(epoch from max(ends_at) - now()) / 86400) from public.referral_rewards where user_id = '$(rr_id 1)' and status = 'active';")" "^70$"

rr_q "update public.subscription_provider_controls set enabled = true, reconcile_entitlements = true where provider = 'apple';" >/dev/null
rr_intent() { as_user "$(rr_id "$1")" "select public.create_subscription_intent('$(rr_space "$1")','$2','apple');" 2>&1; }
rr_expect "the same plan is not sold during free days" "$(rr_intent 1 vip_yearly)" "access_already_granted"
rr_expect "a higher plan still is" "$(rr_intent 1 business_yearly)" "^[0-9a-f-]\{36\}$"
# Person 4 pays for VIP before their invitation counts: the days wait, and start when VIP ends.
rr_claim 4 "$RR_CODE" >/dev/null
RR_I="$(rr_intent 4 vip_yearly)"
rr_expect "a subscriber's purchase applies" "$(bill_apply "$RR_I" orig-rr vip_yearly active '1 year' rr-1 '-60 minutes')" "applied"
rr_use 4 4 2; rr_q "select public.sweep_referrals();" >/dev/null
rr_expect "days earned on a paid plan are saved" "$(rr_see 4 "-> 'rewards' -> 0 ->> 'status'")" "^saved$"
rr_expect "and they are told so" "$(rr_q "select body from public.notifications where user_id = '$(rr_id 4)' and channel = 'in_app' and event_key = 'referral.activity' order by created_at desc limit 1;")" "saved"
rr_expect "the subscription ends" "$(bill_apply "$RR_I" orig-rr vip_yearly refunded '1 year' rr-2 '-50 minutes')" "applied"
rr_expect "nothing starts by itself yet" "$(rr_plan 4)" "^free$"
rr_q "select public.sweep_referrals();" >/dev/null
rr_expect "the sweep starts the saved days in full" "$(rr_q "select round(extract(epoch from ends_at - now()) / 86400) from public.referral_rewards where user_id = '$(rr_id 4)';")" "^14$"
rr_expect "and the plan applies" "$(rr_plan 4)" "^household$"

# --- Caps, expiry, manual review ----------------------------------------------
# Credits past the free-days limit are promised and paid only while the credits ledger is on.
rr_expect "with credits off, no credits are promised" "$(rr_see 1 "#>> '{offer,credits_per_friend}'")" "^0$"
rr_user 31; rr_claim 31 "$RR_CODE" >/dev/null; rr_use 31 4 2; rr_q "select public.sweep_referrals();" >/dev/null
rr_expect "with credits off, a friend past the cap earns no credits" "$(rr_q "select (select status from public.referral_attributions where invitee_id = '$(rr_id 31)') || ':' || (select count(*) from public.credit_lots where origin = 'referral');")" "^qualified:0$"
rr_q "update public.credit_controls set enabled = true;" >/dev/null
rr_expect "with credits on, the offer says 5 per later friend" "$(rr_see 1 "#>> '{offer,credits_per_friend}'"):$(rr_see 1 "#>> '{offer,credit_valid_months}'")" "^5:6$"
rr_user 8; rr_claim 8 "$RR_CODE" >/dev/null; rr_use 8 4 2; rr_q "select public.sweep_referrals();" >/dev/null
rr_expect "a friend past the inviter's cap still counts and is paid" "$(rr_q "select a.status || ':' || (select count(*) from public.referral_rewards where user_id = a.invitee_id) from public.referral_attributions a where invitee_id = '$(rr_id 8)';")" "^qualified:1$"
rr_expect "the inviter stops at the cap" "$(rr_q "select count(*) from public.referral_rewards where user_id = '$(rr_id 1)' and kind = 'referrer';")" "^3$"
rr_expect "past the cap the inviter earns credits, not days" "$(rr_q "select count(*) || ':' || sum(granted) || ':' || min(origin) from public.credit_lots where user_id = '$(rr_id 1)' and starts_with(source_key, 'reward:referral_qualified:');")" "^1:5:referral$"
rr_expect "credits last the campaign's six months" "$(rr_q "select (expires_at::date - created_at::date) between 179 and 181 from public.credit_lots where user_id = '$(rr_id 1)' and origin = 'referral';")" "^t$"
rr_expect "the inviter sees their credits" "$(rr_see 1 "#>> '{credits,remaining}'"):$(rr_see 1 "#>> '{credits,earned}'")" "^5:5$"
rr_expect "they are the person's own OneLedger Credits" "$(as_user "$(rr_id 1)" "select public.my_credit_summary('$(rr_space 1)') #>> '{by_origin,referral}';" 2>&1)" "^5$"
rr_expect "and is told about them" "$(rr_q "select title from public.notifications where user_id = '$(rr_id 1)' and channel = 'in_app' and title = 'You earned 5 OneLedger Credits';")" "^You earned 5 OneLedger Credits$"
rr_q "select public.sweep_referrals();" >/dev/null
rr_expect "checking again gives no more credits" "$(rr_q "select count(*) from public.credit_lots where origin = 'referral';")" "^1$"
rr_expect "the console counts credits given" "$(rr_console "$RR_ADMIN" "select public.console_referral_campaign('$RR_C') #>> '{campaign,stats,credits}';")" "^5$"
RR_A8="$(rr_q "select id from public.referral_attributions where invitee_id = '$(rr_id 8)';")"
rr_console "$RR_ADMIN" "select public.console_review_referral('$RR_A8','revoked','Testing that credits are taken back');" >/dev/null
rr_expect "taking the friend back takes the unspent credits" "$(rr_see 1 "#>> '{credits,remaining}'"):$(rr_see 1 "#>> '{credits,earned}'")" "^0:0$"
rr_expect "the console counts only credits still owed" "$(rr_console "$RR_ADMIN" "select public.console_referral_campaign('$RR_C') #>> '{campaign,stats,credits}';")" "^0$"
rr_q "update public.credit_controls set enabled = false;" >/dev/null
rr_q "update public.referral_attributions set created_at = now() - interval '31 days' where invitee_id = '$(rr_id 6)';" >/dev/null
rr_q "select public.sweep_referrals();" >/dev/null
rr_expect "a friend who never used it times out" "$(rr_see 6 "-> 'invitation' ->> 'status'")" "^expired$"
rr_user 9 '39 days' '39 days'; RR_CODE9="$(rr_code 9)"
for n in 11 12 13 14 15 16; do rr_user $n; rr_claim $n "$RR_CODE9" >/dev/null; rr_use $n 4 2; done
rr_q "select public.sweep_referrals();" >/dev/null
rr_expect "a burst of friends waits for staff" "$(rr_q "select string_agg(distinct status || ':' || review_reason, ',') from public.referral_attributions where referrer_id = '$(rr_id 9)';")" "^review:many_joins$"
RR_A="$(rr_q "select id from public.referral_attributions where invitee_id = '$(rr_id 11)';")"
rr_review() { rr_console "${4:-$RR_ADMIN}" "select public.console_review_referral('$1','$2','${3:-}'); select 'ok';"; }
rr_expect "an administrator can approve" "$(rr_review "$RR_A" qualified)" "^ok$"
rr_expect "approval pays" "$(rr_plan 11)" "^household$"
rr_expect "taking a reward back needs a reason" "$(rr_review "$RR_A" revoked)" "reason_required"
rr_review "$(rr_q "select id from public.referral_attributions where invitee_id = '$(rr_id 12)';")" qualified >/dev/null
rr_expect "two friends bring the bonus" "$(rr_q "select sum(days) from public.referral_rewards where user_id = '$(rr_id 9)' and status = 'active';")" "^70$"
rr_expect "a reward can be taken back" "$(rr_review "$RR_A" revoked 'Both accounts are one person')" "^ok$"
rr_expect "the friend loses it at once" "$(rr_plan 11)" "^free$"
rr_expect "the inviter loses those days and the bonus, and no others" "$(rr_q "select sum(days) || ':' || round(extract(epoch from max(ends_at) - now()) / 86400) from public.referral_rewards where user_id = '$(rr_id 9)' and status = 'active';")" "^30:30$"
rr_expect "the note staff wrote is not readable by that person" "$(as_user "$(rr_id 11)" "select staff_note from public.referral_attributions;" 2>&1)" "permission denied"
rr_expect "but their own status is" "$(as_user "$(rr_id 11)" "select status from public.referral_attributions;" 2>&1)" "^revoked$"
rr_expect "refusing needs a reason" "$(rr_review "$(rr_q "select id from public.referral_attributions where invitee_id = '$(rr_id 13)';")" rejected)" "reason_required"
rr_expect "a customer cannot review" "$(rr_review "$RR_A" qualified '' "$(rr_id 9)")" "not_authorized"
rr_review "$(rr_q "select id from public.referral_attributions where invitee_id = '$(rr_id 13)';")" qualified >/dev/null
rr_expect "the bonus comes back with another friend, once" "$(rr_q "select count(*) || ':' || sum(days) from public.referral_rewards where user_id = '$(rr_id 9)' and status = 'active';")" "^3:70$"

# --- Pause, end, the next campaign, erasure ------------------------------------
rr_user 17; rr_user 18; rr_claim 17 "$(rr_code 7)" >/dev/null
rr_expect "an administrator can pause" "$(rr_do "$RR_C" pause "$RR_ADMIN")" "^paused$"
rr_expect "a paused campaign takes nobody new" "$(rr_claim 18 "$RR_CODE")" "referral_unavailable"
rr_expect "rewards stay visible while paused" "$(rr_see 1 "#>> '{rewards,0,plan}'")" "^household$"
rr_use 17 4 2; rr_q "select public.sweep_referrals();" >/dev/null
rr_expect "a friend who joined before the pause still counts" "$(rr_plan 17)" "^household$"
rr_expect "an administrator cannot resume" "$(rr_do "$RR_C" resume "$RR_ADMIN")" "not_authorized"
rr_expect "the owner can resume" "$(rr_do "$RR_C" resume)" "^live$"
rr_expect "a campaign can be ended" "$(rr_do "$RR_C" end)" "^ended$"
rr_expect "an ended campaign cannot restart" "$(rr_do "$RR_C" resume)" "invalid_transition"
rr_expect "an ended campaign cannot be edited" "$(rr_save "'$RR_C'" '{"name":"Again"}' "$RR_OWNER")" "campaign_ended"
RR_N="$(rr_save null '{"name":"Next","reward_mode":"premium_days","reward_plan":"personal_plus","referrer_days":7,"max_referrals":1}')"
rr_do "$RR_N" launch >/dev/null
rr_expect "an old code works in the next campaign" "$(rr_claim 18 "$RR_CODE")" "^[0-9a-f-]\{36\}$"
rr_user 19
rr_expect "a full campaign takes nobody new" "$(rr_claim 19 "$RR_CODE")" "referral_unavailable"
psql -d pfe_rls -c "delete from public.workspaces where created_by = '$(rr_id 18)'; delete from auth.users where id = '$(rr_id 18)';" >/dev/null 2>&1
rr_expect "deleting an account frees no place" "$(rr_claim 19 "$RR_CODE")" "referral_unavailable"
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "delete from public.transactions where workspace_id = '$(rr_space 2)'; delete from public.workspaces where created_by = '$(rr_id 2)'; delete from auth.users where id = '$(rr_id 2)';" >/dev/null 2>&1
rr_expect "a friend's account is erased" "$(rr_q "select count(*) from public.referral_rewards where user_id = '$(rr_id 2)';")" "^0$"
rr_expect "what the inviter earned stays" "$(rr_q "select count(*) from public.referral_rewards where user_id = '$(rr_id 1)' and status = 'active';")" "^4$"
# Friends 2, 3, 4, 6, 8 and 17, and the burst of six (11 to 16). One of them has since been erased.
# 13 joined: includes person 31, the friend counted while credits were off.
rr_expect "the console shows the figures" "$(rr_console "$RR_ADMIN" "select public.console_referral_campaign('$RR_C') #>> '{campaign,stats,joined}';")" "^13$"
rr_expect "support cannot open campaigns" "$(rr_console "$CON_SUPPORT" "select public.console_referrals();")" "not_authorized"
rr_q "update public.referral_campaigns set enabled = false;" >/dev/null
rr_q "update public.subscription_provider_controls set enabled = false, reconcile_entitlements = false;" >/dev/null

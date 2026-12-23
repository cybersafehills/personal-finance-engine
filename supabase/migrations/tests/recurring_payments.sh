# Sourced by the disposable PG harness; never run against a linked project.
# Recurring payments (20270320000000_recurring_payments.sql): the schedule rule
# (shared with web/shared/recurrence.ts - keep the cases in step with
# oneledger-mobile/src/features/recurring/__tests__/recurrence.test.ts), the idempotent paid/skip step, and isolation.
echo '=== Recurring payments ==='

rp_q() { psql -d pfe_rls -t -A -q -c "$1"; }
rp_check() { if [ "$2" = "$3" ]; then pass "Recurring payments: $1"; else fail "Recurring payments: $1 (got '$2', expected '$3')"; fi; }

# --- The schedule -----------------------------------------------------------
rp_check 'the 31st falls on the last day of February' "$(rp_q "select public.recurring_occurrence('2027-01-31','monthly',1,1);")" '2027-02-28'
rp_check 'and returns to the 31st in March, never drifting' "$(rp_q "select public.recurring_occurrence('2027-01-31','monthly',1,2);")" '2027-03-31'
rp_check 'the next one after a clamped date is the following month' "$(rp_q "select public.recurring_next_due('2027-01-31','monthly',1,'2027-02-28');")" '2027-03-31'
rp_check 'a leap day falls on 28 February in other years' "$(rp_q "select public.recurring_occurrence('2028-02-29','yearly',1,1);")" '2029-02-28'
rp_check 'every two weeks steps fourteen days' "$(rp_q "select public.recurring_next_due('2027-01-04','weekly',2,'2027-01-05');")" '2027-01-18'
rp_check 'quarterly steps three months' "$(rp_q "select public.recurring_next_due('2027-01-15','monthly',3,'2027-01-15');")" '2027-04-15'
rp_check 'before the first date, the first date is next' "$(rp_q "select public.recurring_next_due('2027-05-10','monthly',1,'2027-01-01');")" '2027-05-10'
rp_check 'far from the anchor it still lands on the schedule' "$(rp_q "select public.recurring_next_due('2020-01-31','monthly',1,'2027-06-15');")" '2027-06-30'
if rp_q "select public.recurring_next_due('2027-01-01','daily',1,'2027-01-01');" >/dev/null 2>&1; then
  fail 'Recurring payments: an unknown cadence was accepted'
else
  pass 'Recurring payments: an unknown cadence is refused'
fi

# --- Who can see and change them -------------------------------------------
rp_user() { psql -d pfe_rls -t -A -q -c "insert into auth.users (email) values ('$1') returning id;" | head -1; }
RP_A="$(rp_user rp-a@example.com)"; RP_B="$(rp_user rp-b@example.com)"
RP_WS="$(rp_q "select workspace_id from public.workspace_memberships where user_id = '$RP_A' limit 1;")"

RP_ID="$(as_user "$RP_A" "insert into public.recurring_payments (workspace_id, name, amount_minor, cadence, anchor_date, next_due_date, ends_on, created_by) values ('$RP_WS', 'Rent', 150000, 'monthly', '2027-01-31', '2027-01-31', '2027-03-31', '$RP_A') returning id;")"
if [ -n "$RP_ID" ]; then pass 'Recurring payments: a member adds one to their Space'; else fail 'Recurring payments: a member could not add one'; fi
rp_check 'the member sees it' "$(as_user "$RP_A" "select count(*) from public.recurring_payments where id = '$RP_ID';")" '1'
rp_check "another Space's person does not" "$(as_user "$RP_B" "select count(*) from public.recurring_payments where id = '$RP_ID';")" '0'
if as_user "$RP_B" "insert into public.recurring_payments (workspace_id, name, amount_minor, cadence, anchor_date, next_due_date, created_by) values ('$RP_WS', 'Sneaky', 1, 'monthly', '2027-01-01', '2027-01-01', '$RP_B');" >/dev/null 2>&1; then
  fail "Recurring payments: someone outside the Space added one to it"
else
  pass "Recurring payments: no one outside the Space can add one to it"
fi
if as_user "$RP_A" "insert into public.recurring_payments (workspace_id, name, amount_minor, cadence, anchor_date, next_due_date, created_by) values ('$RP_WS', 'Forged', 1, 'monthly', '2027-01-01', '2027-01-01', '$RP_B');" >/dev/null 2>&1; then
  fail 'Recurring payments: a row was written in someone else'"'"'s name'
else
  pass 'Recurring payments: created_by must be the person writing'
fi
if as_user "$RP_B" "select public.advance_recurring_payment('$RP_ID', '2027-01-31');" >/dev/null 2>&1; then
  fail "Recurring payments: someone outside the Space marked it paid"
else
  pass "Recurring payments: no one outside the Space can mark it paid"
fi
if as_user "$RP_A" "update public.recurring_payments set workspace_id = gen_random_uuid() where id = '$RP_ID';" >/dev/null 2>&1; then
  fail 'Recurring payments: a row moved to another Space'
else
  pass 'Recurring payments: a row cannot be moved to another Space'
fi

# --- Paid / skip: idempotent, and it ends on its own ------------------------
rp_check 'marking paid moves to the next date (clamped)' "$(as_user "$RP_A" "select public.advance_recurring_payment('$RP_ID', '2027-01-31', 'paid');")" '2027-02-28'
rp_check 'a second tap on the same date changes nothing' "$(as_user "$RP_A" "select public.advance_recurring_payment('$RP_ID', '2027-01-31', 'paid');")" '2027-02-28'
rp_check 'and records what happened' "$(rp_q "select last_settled_on || ',' || last_settled_action from public.recurring_payments where id = '$RP_ID';")" '2027-01-31,paid'
rp_check 'skipping moves on too' "$(as_user "$RP_A" "select public.advance_recurring_payment('$RP_ID', '2027-02-28', 'skipped');")" '2027-03-31'
as_user "$RP_A" "select public.advance_recurring_payment('$RP_ID', '2027-03-31', 'paid');" >/dev/null
rp_check 'past its end date it is ended' "$(rp_q "select status from public.recurring_payments where id = '$RP_ID';")" 'ended'
rp_check 'an ended one does not move' "$(as_user "$RP_A" "select public.advance_recurring_payment('$RP_ID', '2027-04-30', 'paid');")" '2027-04-30'

# --- Erasure: the row goes with its Space; deleting the account only clears the link
RP_ACC="$(as_user "$RP_A" "insert into public.accounts (workspace_id, name, provider, currency) values ('$RP_WS', 'RP MoMo', 'mtn_momo', 'RWF') returning id;")"
RP_ID2="$(as_user "$RP_A" "insert into public.recurring_payments (workspace_id, account_id, name, amount_minor, cadence, anchor_date, next_due_date, created_by) values ('$RP_WS', '$RP_ACC', 'Water', 9000, 'monthly', '2027-01-05', '2027-01-05', '$RP_A') returning id;")"
rp_q "delete from public.accounts where id = '$RP_ACC';" >/dev/null 2>&1 || true
rp_check 'a deleted wallet only clears the link' "$(rp_q "select coalesce(account_id::text, 'none') from public.recurring_payments where id = '$RP_ID2';")" 'none'

# --- Reminders (20270321000000_recurring_reminders.sql) ----------------------
rp_check 'the alert catalog keeps every earlier event and adds recurring.due' \
  "$(rp_q "select (count(*) >= 21) || ',' || count(*) filter (where event_key in ('transaction.large','support.update','referral.activity','payment_request.activity','subscription.billing','insight.forecast_update','budget.exceeded','member.joined','recurring.due')) from public.notification_event_catalog();")" 'true,9'
rp_check 'reminders are on in the inbox and off by email by default' \
  "$(rp_q "select public.notification_default_enabled('recurring.due','in_app') || ',' || public.notification_default_enabled('recurring.due','email');")" 'true,false'
rp_check 'a standard lock screen names the topic, not the payment' \
  "$(rp_q "select title from public.notification_push_text('standard','recurring.due',false,'Rent is due today','x');")" 'A recurring payment is coming up or due'

rp_new() { # name direction due remind status created_by
  rp_q "insert into public.recurring_payments (workspace_id, name, direction, amount_minor, cadence, anchor_date, next_due_date, reminder_days_before, status, created_by)
        values ('$RP_WS', '$1', '$2', 5000, 'monthly', '$3', '$3', $4, '$5', $6) returning id;" | head -1
}
rp_tick() { rp_q "select public.run_recurring_payment_reminders('$1 08:00+02'::timestamptz${2:+, $2})->>'sent';"; }
rp_alerts() { rp_q "select count(*) from public.notifications where event_key = 'recurring.due' and resource_id = '$1';"; }
rp_titles() { rp_q "select string_agg(title, ' | ' order by created_at, title) from public.notifications where event_key = 'recurring.due' and resource_id = '$1';"; }

RP_R1="$(rp_new 'School fees' out 2027-02-10 2 active "'$RP_A'")"
RP_R2="$(rp_new 'Salary' in 2027-02-10 0 active "'$RP_A'")"
RP_R3="$(rp_new 'Paused gym' out 2027-02-10 2 paused "'$RP_A'")"
RP_R4="$(rp_new 'Quiet one' out 2027-02-10 null active "'$RP_A'")"
RP_R5="$(rp_new 'Nobody made me' out 2027-02-10 1 active null)"

rp_tick 2027-02-07 >/dev/null
rp_check 'nothing before the reminder window opens' "$(rp_alerts "$RP_R1")" '0'
rp_tick 2027-02-08 >/dev/null
rp_check 'the first reminder comes reminder_days_before the due date' "$(rp_titles "$RP_R1")" 'School fees is due in 2 days'
rp_tick 2027-02-08 >/dev/null; rp_tick 2027-02-09 >/dev/null
rp_check 'running again, or the next day, sends no second "coming up" alert' "$(rp_alerts "$RP_R1")" '1'
rp_tick 2027-02-10 >/dev/null; rp_tick 2027-02-10 >/dev/null
rp_check 'on the day comes one "due today" alert' "$(rp_titles "$RP_R1")" 'School fees is due in 2 days | School fees is due today'
rp_check 'income says expected, and "on the day" means no early alert' "$(rp_titles "$RP_R2")" 'Salary is expected today'
rp_check 'it goes to the person who set it up' "$(rp_q "select string_agg(distinct user_id::text, ',') from public.notifications where resource_id = '$RP_R1';")" "$RP_A"
rp_check 'no alert carries an amount' "$(rp_q "select count(*) from public.notifications where event_key = 'recurring.due' and (title ~ '5[ ,.]?000' or body ~ '5[ ,.]?000');")" '0'
rp_check 'paused payments are left alone' "$(rp_alerts "$RP_R3")" '0'
rp_check '"Don'"'"'t remind me" means no alerts' "$(rp_alerts "$RP_R4")" '0'
rp_check 'with no creator, the Space owner is told' "$(rp_q "select string_agg(distinct user_id::text, ',') from public.notifications where resource_id = '$RP_R5';")" "$RP_A"
rp_check 'someone in another Space hears nothing' "$(rp_q "select count(*) from public.notifications where event_key = 'recurring.due' and user_id = '$RP_B';")" '0'

RP_R6="$(rp_new 'Missed tick' out 2027-02-10 1 active "'$RP_A'")"
rp_tick 2027-02-15 >/dev/null
rp_check 'a missed week of ticks sends no stale alerts' "$(rp_alerts "$RP_R6")" '0'
RP_R7="$(rp_new 'Late tick' out 2027-02-14 0 active "'$RP_A'")"
rp_tick 2027-02-15 >/dev/null
rp_check 'a day late, it still says so plainly' "$(rp_titles "$RP_R7")" 'Late tick was due yesterday'
RP_R8="$(rp_new 'Other Space only' out 2027-02-20 0 active "'$RP_A'")"
rp_tick 2027-02-20 "array['00000000-0000-0000-0000-000000000000']::uuid[]" >/dev/null
rp_check 'only the allowlisted Spaces are reminded' "$(rp_alerts "$RP_R8")" '0'
# A shared Space: the person who set it up is told; the other member and the viewer are not.
RP_HM="$(rp_user rp-hm@example.com)"; RP_HV="$(rp_user rp-hv@example.com)"
RP_HH="$(rp_q "insert into public.workspaces (kind, name, created_by) values ('household', 'RP Home', '$RP_A') returning id;")"
rp_q "insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values
  ('$RP_HH', '$RP_A', 'owner', 'active', now()), ('$RP_HH', '$RP_HM', 'member', 'active', now()), ('$RP_HH', '$RP_HV', 'viewer', 'active', now())
  on conflict do nothing;" >/dev/null
RP_H1="$(rp_q "insert into public.recurring_payments (workspace_id, name, amount_minor, cadence, anchor_date, next_due_date, reminder_days_before, created_by)
  values ('$RP_HH', 'Water bill', 8000, 'monthly', '2027-03-05', '2027-03-05', 0, '$RP_HM') returning id;" | head -1)"
rp_tick 2027-03-05 >/dev/null
rp_check 'in a shared Space, only the member who set it up is told' \
  "$(rp_q "select string_agg(distinct user_id::text, ',') from public.notifications where resource_id = '$RP_H1';")" "$RP_HM"
rp_check 'the household viewer gets no reminder at all' "$(rp_q "select count(*) from public.notifications where event_key = 'recurring.due' and user_id = '$RP_HV';")" '0'
rp_q "update public.workspace_memberships set status = 'removed' where workspace_id = '$RP_HH' and user_id = '$RP_HM';" >/dev/null 2>&1 \
  || rp_q "delete from public.workspace_memberships where workspace_id = '$RP_HH' and user_id = '$RP_HM';" >/dev/null
RP_H2="$(rp_q "insert into public.recurring_payments (workspace_id, name, amount_minor, cadence, anchor_date, next_due_date, reminder_days_before, created_by)
  values ('$RP_HH', 'Internet', 20000, 'monthly', '2027-03-06', '2027-03-06', 0, '$RP_HM') returning id;" | head -1)"
rp_tick 2027-03-06 >/dev/null
rp_check 'once the member who set it up has left, the owner is told instead' \
  "$(rp_q "select string_agg(distinct user_id::text, ',') from public.notifications where resource_id = '$RP_H2';")" "$RP_A"

# --- A household: private stays private (20270322000000) --------------------
RP_PO="$(rp_user rp-po@example.com)"; RP_PM="$(rp_user rp-pm@example.com)"
RP_PH="$(as_user "$RP_PO" "select public.create_household_workspace('RP Private Home');")"
rp_q "set role service_role; insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$RP_PH', '$RP_PM', 'member', 'active', now());" >/dev/null
rp_src() { rp_q "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, created_by) values ('$1', 'mtn_momo', 'mobile_money', '$2', 'RWF', '$1') returning id;" | head -1; }
rp_acct() { rp_q "insert into public.accounts (workspace_id, name, provider, currency, financial_source_id) values ('$RP_PH', '$1', 'other', 'RWF', '$2') returning id;" | head -1; }
RP_S_OPRIV="$(rp_src "$RP_PO" 'Owner private')"; RP_S_OSHARED="$(rp_src "$RP_PO" 'Owner shared')"; RP_S_MPRIV="$(rp_src "$RP_PM" 'Member private')"
as_user "$RP_PO" "select public.allocate_source_to_space('$RP_S_OSHARED', '$RP_PH', 'share_transactions', false, now() - interval '30 days');" >/dev/null
RP_A_OPRIV="$(rp_acct 'Owner private' "$RP_S_OPRIV")"; RP_A_OSHARED="$(rp_acct 'Owner shared' "$RP_S_OSHARED")"; RP_A_MPRIV="$(rp_acct 'Member private' "$RP_S_MPRIV")"
rp_mine() { as_user "$1" "insert into public.recurring_payments (workspace_id, name, amount_minor, cadence, anchor_date, next_due_date, reminder_days_before, account_id, created_by) values ('$RP_PH', '$2', 9000, 'monthly', '2027-04-10', '2027-04-10', 0, $3, '$1') returning id;" | head -1; }
RP_P_PRIV="$(rp_mine "$RP_PO" 'Owner secret' "'$RP_A_OPRIV'")"
RP_P_SHARED="$(rp_mine "$RP_PO" 'Shared rent' "'$RP_A_OSHARED'")"
RP_P_PLAN="$(rp_mine "$RP_PO" 'House water' null)"
rp_check 'in a household, the owner sees their own private-wallet payment' "$(as_user "$RP_PO" "select count(*) from public.recurring_payments where id = '$RP_P_PRIV';")" '1'
rp_check "another member does not see a payment on someone else's private wallet" "$(as_user "$RP_PM" "select count(*) from public.recurring_payments where id = '$RP_P_PRIV';")" '0'
rp_check 'a payment on a wallet shared into the household is seen by members' "$(as_user "$RP_PM" "select count(*) from public.recurring_payments where id = '$RP_P_SHARED';")" '1'
rp_check 'a payment tied to no wallet is a household plan every member sees' "$(as_user "$RP_PM" "select count(*) from public.recurring_payments where id = '$RP_P_PLAN';")" '1'
rp_check "a member can't mark someone else's private payment paid" "$(as_user "$RP_PM" "select public.advance_recurring_payment('$RP_P_PRIV', '2027-04-10');" >/dev/null 2>&1; rp_q "select next_due_date from public.recurring_payments where id = '$RP_P_PRIV';")" '2027-04-10'
rp_check "nor delete it" "$(as_user "$RP_PM" "with d as (delete from public.recurring_payments where id = '$RP_P_PRIV' returning 1) select count(*) from d;")" '0'
if as_user "$RP_PM" "insert into public.recurring_payments (workspace_id, name, amount_minor, cadence, anchor_date, next_due_date, account_id, created_by) values ('$RP_PH', 'On your wallet', 1, 'monthly', '2027-04-01', '2027-04-01', '$RP_A_OPRIV', '$RP_PM');" >/dev/null 2>&1; then
  fail "Recurring payments: a member tied a payment to someone else's private wallet"
else
  pass "Recurring payments: a member can't tie a payment to someone else's private wallet"
fi
rp_check "nor move a shared payment onto that wallet (hiding it from the others)" \
  "$(as_user "$RP_PM" "update public.recurring_payments set account_id = '$RP_A_OPRIV' where id = '$RP_P_SHARED';" >/dev/null 2>&1; rp_q "select account_id from public.recurring_payments where id = '$RP_P_SHARED';")" "$RP_A_OSHARED"
RP_P_MPRIV="$(rp_mine "$RP_PM" 'Member secret' "'$RP_A_MPRIV'")"
rp_check "the owner doesn't see the member's private-wallet payment either" "$(as_user "$RP_PO" "select count(*) from public.recurring_payments where id = '$RP_P_MPRIV';")" '0'
rp_q "set role service_role; update public.workspace_memberships set status = 'removed' where workspace_id = '$RP_PH' and user_id = '$RP_PM';" >/dev/null 2>&1 \
  || rp_q "delete from public.workspace_memberships where workspace_id = '$RP_PH' and user_id = '$RP_PM';" >/dev/null
rp_tick 2027-04-10 >/dev/null
rp_check "once its creator has left, an owner who can't see a private payment isn't reminded of it" "$(rp_alerts "$RP_P_MPRIV")" '0'
rp_check 'the owner is still reminded of their own' "$(rp_alerts "$RP_P_PRIV")" '1'

# A creator whose shared wallet is later unshared can still mark theirs paid.
rp_q "set role service_role; update public.workspace_memberships set status = 'active' where workspace_id = '$RP_PH' and user_id = '$RP_PM';" >/dev/null 2>&1 \
  || rp_q "insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$RP_PH', '$RP_PM', 'member', 'active', now()) on conflict do nothing;" >/dev/null
RP_S_OSH2="$(rp_src "$RP_PO" 'Owner shared, later private')"
as_user "$RP_PO" "select public.allocate_source_to_space('$RP_S_OSH2', '$RP_PH', 'share_transactions', false, now() - interval '30 days');" >/dev/null
RP_A_OSH2="$(rp_acct 'Owner shared 2' "$RP_S_OSH2")"
RP_P_LOCK="$(as_user "$RP_PM" "insert into public.recurring_payments (workspace_id, name, amount_minor, cadence, anchor_date, next_due_date, account_id, created_by) values ('$RP_PH', 'Gym', 3000, 'monthly', '2027-04-01', '2027-04-01', '$RP_A_OSH2', '$RP_PM') returning id;" | tail -1)"
as_user "$RP_PO" "select public.set_source_space_link_status('$RP_S_OSH2', '$RP_PH', 'paused');" >/dev/null
rp_check 'its creator can still mark it paid after the wallet stops being shared' \
  "$(as_user "$RP_PM" "select public.advance_recurring_payment('$RP_P_LOCK', '2027-04-01');" | tail -1)" '2027-05-01'

# A payment made from a private transaction stays private when that transaction is deleted.
RP_T_PRIV="$(rp_q "set role service_role; insert into public.transactions (source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, dedupe_fingerprint, counterparty_name) values ('manual', '$RP_S_OPRIV', '$RP_A_OPRIV', '$RP_PH', 'send_money', 'out', 'success', 7000, 0, now(), 'test', 'rp-priv-1', 'Doctor') returning id;" | tail -1)"
RP_P_FROMT="$(as_user "$RP_PO" "insert into public.recurring_payments (workspace_id, name, amount_minor, cadence, anchor_date, next_due_date, source, source_transaction_id, created_by) values ('$RP_PH', 'Doctor', 7000, 'monthly', '2027-04-02', '2027-04-02', 'transaction', '$RP_T_PRIV', '$RP_PO') returning id;" | tail -1)"
rp_check 'made from a private transaction, the others do not see it' "$(as_user "$RP_PM" "select count(*) from public.recurring_payments where id = '$RP_P_FROMT';" | tail -1)" '0'
rp_q "set role service_role; delete from public.transactions where id = '$RP_T_PRIV';" >/dev/null
rp_check 'and once that transaction is deleted it stays private, not a household plan' \
  "$(as_user "$RP_PM" "select count(*) from public.recurring_payments where id = '$RP_P_FROMT';" | tail -1),$(as_user "$RP_PO" "select count(*) from public.recurring_payments where id = '$RP_P_FROMT';" | tail -1)" '0,1'

rp_check 'tied again to a shared wallet, the household sees it again' \
  "$(as_user "$RP_PO" "update public.recurring_payments set account_id = '$RP_A_OSHARED' where id = '$RP_P_FROMT';" >/dev/null; as_user "$RP_PM" "select count(*) from public.recurring_payments where id = '$RP_P_FROMT';" | tail -1)" '1'
# Someone else's recurring payment never blocks deleting your own money.
RP_T_MPRIV="$(rp_q "set role service_role; insert into public.transactions (source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, dedupe_fingerprint, counterparty_name) values ('manual', '$RP_S_MPRIV', '$RP_A_MPRIV', '$RP_PH', 'send_money', 'out', 'success', 4000, 0, now(), 'test', 'rp-priv-2', 'Tutor') returning id;" | tail -1)"
RP_A_ODEL="$(rp_acct 'Owner shared, to delete' "$RP_S_OSHARED")"
RP_P_BOTH="$(as_user "$RP_PM" "insert into public.recurring_payments (workspace_id, name, amount_minor, cadence, anchor_date, next_due_date, source, account_id, source_transaction_id, created_by) values ('$RP_PH', 'Tutor', 4000, 'monthly', '2027-04-03', '2027-04-03', 'transaction', '$RP_A_ODEL', '$RP_T_MPRIV', '$RP_PM') returning id;")"
rp_check "the owner can delete their wallet though a member's private payment is tied to it" \
  "$(rp_q "select set_config('request.jwt.claims', '{\"sub\":\"$RP_PO\"}', false); select set_config('request.jwt.claim.sub', '$RP_PO', false); delete from public.accounts where id = '$RP_A_ODEL'; select coalesce(account_id::text, 'cleared') from public.recurring_payments where id = '$RP_P_BOTH';" 2>&1 | tail -1)" 'cleared'

# --- Reminders are withdrawn once they no longer apply ----------------------
rp_check 'marking it paid takes "due today" out of the inbox' \
  "$(as_user "$RP_PO" "select public.advance_recurring_payment('$RP_P_PRIV', '2027-04-10');" >/dev/null; rp_alerts "$RP_P_PRIV")" '0'
rp_check 'pausing one withdraws its reminder' \
  "$(rp_alerts "$RP_P_SHARED" | grep -qx 1 && as_user "$RP_PO" "update public.recurring_payments set status = 'paused' where id = '$RP_P_SHARED';" >/dev/null; rp_alerts "$RP_P_SHARED")" '0'
rp_check 'deleting one withdraws its reminder' \
  "$(rp_alerts "$RP_P_PLAN" | grep -qx 1 && as_user "$RP_PO" "delete from public.recurring_payments where id = '$RP_P_PLAN';" >/dev/null; rp_alerts "$RP_P_PLAN")" '0'
rp_check "other alerts are left alone" "$(rp_q "select count(*) from public.notifications where event_key <> 'recurring.due' and resource_id in ('$RP_P_PRIV', '$RP_P_SHARED', '$RP_P_PLAN');")" '0'
rp_check 'a "Due tomorrow" still applies after an edit that keeps the date' \
  "$(rp_alerts "$RP_R1" >/dev/null; as_user "$RP_A" "update public.recurring_payments set name = 'School fees' where id = '$RP_R1';" >/dev/null; rp_alerts "$RP_R1")" '2'

if as_user "$RP_A" "select public.run_recurring_payment_reminders();" >/dev/null 2>&1; then
  fail 'Recurring payments: a signed-in user can run the reminder sweep'
else
  pass 'Recurring payments: only the server can run the reminder sweep'
fi

# --- An arriving payment settles its due date (20270323000000) ---------------
RP_MACC="$(rp_q "insert into public.accounts (workspace_id, name, provider, currency) values ('$RP_WS', 'Match wallet', 'other', 'RWF') returning id;" | head -1)"
RP_MN=0
rp_txn() { # direction amount day name [status] [ref] [type] [account]
  RP_MN=$((RP_MN + 1))
  rp_q "set role service_role; insert into public.transactions (source, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, dedupe_fingerprint, counterparty_name, counterparty_reference)
        values ('manual', '${8:-$RP_MACC}', '$RP_WS', '${7:-send_money}', '$1', '${5:-success}', $2, 0, '$3 09:00+02', 'test', 'rp-match-$RP_MN', $4, ${6:-null}) returning id;" | tail -1
}
rp_plan() { # name counterparty amount due [varies] [source_txn]
  local src="'manual'" txn="null"
  if [ -n "${6:-}" ]; then src="'transaction'"; txn="'$6'"; fi
  rp_q "insert into public.recurring_payments (workspace_id, name, amount_minor, amount_varies, counterparty_name, cadence, anchor_date, next_due_date, reminder_days_before, source, source_transaction_id, created_by)
        values ('$RP_WS', '$1', $3, ${5:-false}, $2, 'monthly', '$4', '$4', 0, $src, $txn, '$RP_A') returning id;" | head -1
}
rp_state() { rp_q "select next_due_date || ',' || coalesce(last_settled_by, '-') from public.recurring_payments where id = '$1';"; }

RP_M1="$(rp_plan 'Rent' "'Landlord'" 50000 2027-06-10)"
rp_tick 2027-06-10 >/dev/null
RP_MT1="$(rp_txn out 50000 2027-06-08 "' landlord '")"
rp_check 'a payment to the same payee, same amount, near the due date marks it paid' "$(rp_state "$RP_M1")" '2027-07-10,match'
rp_check 'and records which payment it was' "$(rp_q "select last_settled_transaction_id = '$RP_MT1' from public.recurring_payments where id = '$RP_M1';")" 't'
rp_check 'and its "due" reminder leaves the inbox' "$(rp_alerts "$RP_M1")" '0'
rp_txn out 50000 2027-06-09 "'Landlord'" >/dev/null
rp_check 'a second payment that month does not settle next month early' "$(rp_state "$RP_M1")" '2027-07-10,match'

RP_M2="$(rp_plan 'Gym' "'Fit Club'" 20000 2027-06-12)"
rp_txn out 21000 2027-06-12 "'Fit Club'" >/dev/null
rp_check 'a different amount does not match a fixed one' "$(rp_state "$RP_M2")" '2027-06-12,-'
rp_txn in 20000 2027-06-12 "'Fit Club'" >/dev/null
rp_check 'nor money going the other way' "$(rp_state "$RP_M2")" '2027-06-12,-'
rp_txn out 20000 2027-06-01 "'Fit Club'" >/dev/null
rp_check 'nor a payment well before the due date' "$(rp_state "$RP_M2")" '2027-06-12,-'
RP_MP="$(rp_txn out 20000 2027-06-12 "'Fit Club'" pending)"
rp_check 'nor one still pending' "$(rp_state "$RP_M2")" '2027-06-12,-'
rp_q "set role service_role; update public.transactions set status = 'success' where id = '$RP_MP';" >/dev/null
rp_check 'but it does once that payment succeeds' "$(rp_state "$RP_M2")" '2027-07-12,match'

RP_M3="$(rp_plan 'Water' "'WASAC'" 9000 2027-06-15 true)"
RP_MT3="$(rp_txn out 10000 2027-06-16 "'Wasac'")"
rp_check '"about this much" allows a usage bill to vary a little' "$(rp_state "$RP_M3")" '2027-07-15,match'

RP_M4="$(rp_plan 'Fees A' "'School'" 30000 2027-06-20)"; RP_M5="$(rp_plan 'Fees B' "'School'" 30000 2027-06-21)"
rp_txn out 30000 2027-06-20 "'School'" >/dev/null
rp_check 'when two could be the one, neither is settled: a person decides' "$(rp_state "$RP_M4");$(rp_state "$RP_M5")" '2027-06-20,-;2027-06-21,-'

RP_M6="$(rp_plan 'No payee' null 7000 2027-06-22)"
rp_txn out 7000 2027-06-22 null >/dev/null
rp_check 'one with no payee name is never matched' "$(rp_state "$RP_M6")" '2027-06-22,-'

RP_MSRC="$(rp_txn out 15000 2027-05-03 "'Aline'" success "'250788000111'")"
RP_M7="$(rp_plan 'Aline' "'Aline'" 15000 2027-06-03 false "$RP_MSRC")"
rp_txn out 15000 2027-06-03 "'Aline'" success "'250788000999'" >/dev/null
rp_check 'made from a payment: a different number with the same name is not it' "$(rp_state "$RP_M7")" '2027-06-03,-'
rp_txn out 15000 2027-06-04 "'ALINE U.'" success "'250788000111'" >/dev/null
rp_check 'the same number is, whatever name the message gives' "$(rp_state "$RP_M7")" '2027-07-03,match'

RP_OTHER_ACC="$(rp_q "insert into public.accounts (workspace_id, name, provider, currency) values ('$RP_WS', 'Other wallet', 'other', 'RWF') returning id;" | head -1)"
RP_M8="$(rp_q "insert into public.recurring_payments (workspace_id, name, amount_minor, counterparty_name, cadence, anchor_date, next_due_date, account_id, created_by) values ('$RP_WS', 'TV', 12000, 'Canal', 'monthly', '2027-06-25', '2027-06-25', '$RP_MACC', '$RP_A') returning id;" | head -1)"
rp_txn out 12000 2027-06-25 "'Canal'" success null send_money "$RP_OTHER_ACC" >/dev/null
rp_check 'one tied to a wallet ignores the same payment from another wallet' "$(rp_state "$RP_M8")" '2027-06-25,-'

rp_check '"That wasn'"'"'t it" puts the due date back' \
  "$(as_user "$RP_A" "select public.undo_recurring_match('$RP_M1');" | tail -1),$(rp_state "$RP_M1")" '2027-06-10,2027-06-10,-'
rp_check 'and a person marking it paid is recorded as a person' \
  "$(as_user "$RP_A" "select public.advance_recurring_payment('$RP_M1', '2027-06-10');" >/dev/null; rp_state "$RP_M1")" '2027-07-10,person'
rp_check 'undo does nothing to a person'"'"'s own Paid' \
  "$(as_user "$RP_A" "select public.undo_recurring_match('$RP_M1');" | tail -1)" '2027-07-10'
rp_check 'nobody can claim a match from the app' \
  "$(as_user "$RP_A" "update public.recurring_payments set last_settled_by = 'match' where id = '$RP_M1';" 2>&1 | grep -c 'permission denied')" '1'
rp_check 'someone outside the Space cannot undo one' \
  "$(as_user "$RP_B" "select public.undo_recurring_match('$RP_M2');" >/dev/null 2>&1; rp_state "$RP_M2")" '2027-07-12,match'

rp_check 'a matched payment that is reversed makes that date due again' \
  "$(rp_q "set role service_role; update public.transactions set status = 'reversed' where id = '$RP_MP';" >/dev/null; rp_state "$RP_M2")" '2027-06-12,-'
rp_check 'after "That wasn'"'"'t it", re-importing the same payment does not match it again' \
  "$(as_user "$RP_A" "select public.undo_recurring_match('$RP_M3');" >/dev/null; rp_q "set role service_role; update public.transactions set status = 'success' where id = '$RP_MT3';" >/dev/null; rp_state "$RP_M3")" '2027-06-15,-'
rp_check 'undo does nothing once the schedule has moved since the match' \
  "$(as_user "$RP_A" "update public.recurring_payments set next_due_date = '2027-07-10' where id = '$RP_M7';" >/dev/null; as_user "$RP_A" "select public.undo_recurring_match('$RP_M7');" | tail -1)" '2027-07-10'
rp_check 'a match cannot be faked when saving one' \
  "$(as_user "$RP_A" "insert into public.recurring_payments (workspace_id, name, amount_minor, cadence, anchor_date, next_due_date, created_by, last_settled_by) values ('$RP_WS', 'Forged', 1, 'monthly', '2027-01-01', '2027-01-01', '$RP_A', 'match') returning coalesce(last_settled_by, 'none');" | tail -1)" 'none'

RP_MW="$(rp_q "insert into public.recurring_payments (workspace_id, name, amount_minor, counterparty_name, cadence, anchor_date, next_due_date, created_by) values ('$RP_WS', 'Helper', 5000, 'Helper', 'weekly', '2027-08-02', '2027-08-02', '$RP_A') returning id;" | head -1)"
rp_txn out 5000 2027-08-06 "'Helper'" >/dev/null
rp_check 'a weekly one only looks 3 days either side, never into the next week' "$(rp_state "$RP_MW")" '2027-08-02,-'
rp_txn out 5000 2027-08-05 "'Helper'" >/dev/null
rp_check 'within 3 days it matches' "$(rp_state "$RP_MW")" '2027-08-09,match'

# Paid late, tapped Paid, then the message arrives: it was this date's payment, not the next one's.
RP_ML="$(rp_q "insert into public.recurring_payments (workspace_id, name, amount_minor, counterparty_name, cadence, anchor_date, next_due_date, created_by) values ('$RP_WS', 'Late rent', 60000, 'Owner B', 'monthly', '2026-10-15', '2026-11-15', '$RP_A') returning id;" | head -1)"
as_user "$RP_A" "select public.advance_recurring_payment('$RP_ML', '2026-11-15');" >/dev/null
rp_txn out 60000 2026-12-14 "'Owner B'" >/dev/null
rp_check 'a payment made before someone tapped Paid does not settle the next date too' "$(rp_state "$RP_ML")" '2026-12-15,person'

# In a household, another member's private payment never settles your plan.
rp_hh_txn() { # source account fingerprint
  rp_q "set role service_role; insert into public.transactions (source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, dedupe_fingerprint, counterparty_name)
    values ('manual', '$1', '$2', '$RP_PH', 'send_money', 'out', 'success', 9000, 0, '2027-04-12 09:00+02', 'test', '$3', 'Cleaner') returning id;" | tail -1
}
RP_P_CLEAN="$(as_user "$RP_PO" "insert into public.recurring_payments (workspace_id, name, amount_minor, counterparty_name, cadence, anchor_date, next_due_date, created_by) values ('$RP_PH', 'Cleaner', 9000, 'Cleaner', 'monthly', '2027-04-12', '2027-04-12', '$RP_PO') returning id;")"
rp_hh_txn "$RP_S_MPRIV" "$RP_A_MPRIV" rp-match-hh-1 >/dev/null
rp_check "in a household, a member's private payment does not settle the owner's plan" "$(rp_state "$RP_P_CLEAN")" '2027-04-12,-'
rp_hh_txn "$RP_S_OPRIV" "$RP_A_OPRIV" rp-match-hh-2 >/dev/null
rp_check "the owner's own payment does" "$(rp_state "$RP_P_CLEAN")" '2027-05-12,match'

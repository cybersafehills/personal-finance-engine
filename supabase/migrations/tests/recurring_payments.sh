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
  "$(rp_q "select count(*) || ',' || count(*) filter (where event_key in ('support.update','insight.forecast_update','budget.exceeded','recurring.due')) from public.notification_event_catalog();")" '21,4'
rp_check 'reminders are on in the inbox and off by email by default' \
  "$(rp_q "select public.notification_default_enabled('recurring.due','in_app') || ',' || public.notification_default_enabled('recurring.due','email');")" 'true,false'
rp_check 'a standard lock screen keeps a reminder generic' \
  "$(rp_q "select title from public.notification_push_text('standard','recurring.due',false,'Rent is due today','x');")" 'OneLedger'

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

if as_user "$RP_A" "select public.run_recurring_payment_reminders();" >/dev/null 2>&1; then
  fail 'Recurring payments: a signed-in user can run the reminder sweep'
else
  pass 'Recurring payments: only the server can run the reminder sweep'
fi

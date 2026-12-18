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

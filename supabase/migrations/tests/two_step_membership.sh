# Sourced by run_migration_tests.sh. Membership and invitation writes need the
# second factor for accounts that have one (20270222000000).
ts_sql() { psql -d pfe_rls -t -A -v ON_ERROR_STOP=1 -c "$1" | head -1; }

TS_OWNER="$(ts_sql "insert into auth.users (email) values ('two-step-owner@example.com') returning id;")"
TS_MEMBER="$(ts_sql "insert into auth.users (email) values ('two-step-member@example.com') returning id;")"
console_call "$TS_OWNER" aal1 "select public.create_household_workspace('Two step home');" >/dev/null
TS_WS="$(ts_sql "select id from public.workspaces where name = 'Two step home';")"
TS_MEMBERSHIP="$(ts_sql "insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values ('$TS_WS', '$TS_MEMBER', 'member', 'active', now()) returning id;")"
ts_sql "insert into auth.mfa_factors (user_id, status) values ('$TS_OWNER', 'verified');" >/dev/null

ts_invite() { # ts_invite <aal> <suffix>
  console_call "$TS_OWNER" "$1" "insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$TS_WS', 'ts-$2@example.com', 'member', 'ts-hash-$2', 'ts', '$TS_OWNER');"
}

check_console "two-step: password-only session cannot invite" "$(ts_invite aal1 a)" 'mfa_required'
check_console "two-step: password-only session cannot change a role" "$(console_call "$TS_OWNER" aal1 "select public.set_member_role('$TS_MEMBERSHIP', 'admin');")" 'mfa_required'
check_console "two-step: password-only session cannot remove a member" "$(console_call "$TS_OWNER" aal1 "select public.remove_member('$TS_MEMBERSHIP');")" 'mfa_required'
check_console_ok "two-step: a completed second factor can invite" "$(ts_invite aal2 b)"
# The row policy (20270312000000) hides the row, so this is an update of nothing, not an
# error. Through the data API the pre-request hook refuses it first.
console_call "$TS_OWNER" aal1 "update public.workspace_invites set status = 'revoked' where token_hash = 'ts-hash-b';" >/dev/null
if [ "$(ts_sql "select status from public.workspace_invites where token_hash = 'ts-hash-b';")" = pending ]; then pass "two-step: password-only session cannot revoke an invite"; else fail "two-step: a password-only session revoked an invite"; fi
check_console_ok "two-step: a completed second factor can change a role" "$(console_call "$TS_OWNER" aal2 "select public.set_member_role('$TS_MEMBERSHIP', 'viewer');")"
check_console_ok "two-step: a completed second factor can remove a member" "$(console_call "$TS_OWNER" aal2 "select public.remove_member('$TS_MEMBERSHIP');")"

# An invitee with a second factor can still accept from a first-step session,
# including re-joining a space they were removed from.
ts_sql "insert into auth.mfa_factors (user_id, status) values ('$TS_MEMBER', 'verified');" >/dev/null
check_console_ok "two-step: accepting an invitation is not blocked" "$(console_call "$TS_MEMBER" aal1 "select public.accept_workspace_invite('ts-hash-b');")"
check_console_ok "two-step: an invite to the space one is already in can be accepted" "$(ts_invite aal2 c >/dev/null; console_call "$TS_MEMBER" aal1 "select public.accept_workspace_invite('ts-hash-c');")"
# An invitation that raises an active member's role is a role change.
console_call "$TS_OWNER" aal2 "insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$TS_WS', 'ts-d@example.com', 'admin', 'ts-hash-d', 'ts', '$TS_OWNER');" >/dev/null
check_console "two-step: a password-only session cannot raise its own role with an invite" "$(console_call "$TS_MEMBER" aal1 "select public.accept_workspace_invite('ts-hash-d');")" 'mfa_required'
check_console_ok "two-step: with the second factor it can" "$(console_call "$TS_MEMBER" aal2 "select public.accept_workspace_invite('ts-hash-d');")"
if [ "$(ts_sql "select role from public.workspace_memberships where workspace_id = '$TS_WS' and user_id = '$TS_MEMBER';")" = admin ]; then pass "two-step: and the role is raised"; else fail "two-step: the role was not raised"; fi

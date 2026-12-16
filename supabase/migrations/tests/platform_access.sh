# shellcheck shell=bash
# Sourced by run_migration_tests.sh straight after billing_engine.sh: reuses bill_expect,
# bill_psql, bill_apply, bill_err, bill_plan, as_user, as_user_aal, USER_A and USER_B.
# Covers 20270316000000: free access from the console, and that it and billing never touch each other.
echo "=== Platform access grants ==="
pag_expect() { if printf '%s' "$2" | grep -q "$3"; then pass "Access grants: $1"; else fail "Access grants: $1 (got: $2)"; fi; }
pag_q() { psql -d pfe_rls -t -A -c "$1" 2>&1 | tail -1; }
PAG_STAFF="dddddddd-1316-4000-8000-000000000001"
PAG_ADMIN="dddddddd-1316-4000-8000-000000000002"
PAG_USER="dddddddd-1316-4000-8000-000000000003"
psql -d pfe_rls >/dev/null <<SQL
insert into auth.users (id, email) values ('$PAG_STAFF','pag-owner@example.test'),('$PAG_ADMIN','pag-admin@example.test'),('$PAG_USER','pag-user@example.test');
insert into public.console_staff (user_id, role, status) values ('$PAG_STAFF','platform_owner','active'),('$PAG_ADMIN','platform_admin','active');
update public.subscription_provider_controls set enabled = true, reconcile_entitlements = true where provider = 'apple';
SQL
PAG_WS="$(pag_q "select workspace_id from public.workspace_memberships where user_id = '$PAG_USER' and role = 'owner' limit 1;")"
pag_grant() { # <staff> <aal> <plan> <expires sql> <no_expiry> [reason]
  as_user_aal "$1" "$2" "select public.console_access_grant('$PAG_USER','$PAG_WS','$3',$4,$5,'${6:-Ongoing demonstration account}');" 2>&1
}
pag_as() { as_user "$PAG_USER" "$1" 2>&1; }
pag_eff() { pag_as "select public.get_space_plan('$PAG_WS') ->> 'plan';"; }

# Who may
pag_expect "an administrator cannot grant" "$(pag_grant "$PAG_ADMIN" aal2 household null true)" "not_authorized"
pag_expect "the owner needs two-step sign-in" "$(pag_grant "$PAG_STAFF" aal1 household null true)" "mfa_required"
pag_expect "a customer cannot grant" "$(pag_grant "$PAG_USER" aal2 household null true)" "not_authorized"
pag_expect "a customer cannot read the table" "$(pag_as "select count(*) from public.platform_access_grants;")" "permission denied"
pag_expect "service_role cannot write the table" "$(pag_q "set role service_role; delete from public.platform_access_grants;")" "permission denied"

# What is refused
pag_expect "a missing end date is not treated as forever" "$(pag_grant "$PAG_STAFF" aal2 household null false)" "invalid_access_end"
pag_expect "an end date and no-expiry together are refused" "$(pag_grant "$PAG_STAFF" aal2 household "now() + interval '1 month'" true)" "invalid_access_end"
pag_expect "a past end date is refused" "$(pag_grant "$PAG_STAFF" aal2 household "now() - interval '1 day'" false)" "invalid_access_end"
pag_expect "Free cannot be granted" "$(pag_grant "$PAG_STAFF" aal2 free null true)" "invalid_plan"
pag_expect "a reason is required" "$(pag_grant "$PAG_STAFF" aal2 household null true short)" "reason_required"
pag_expect "a Space the customer does not own is refused" "$(as_user_aal "$PAG_STAFF" aal2 "select public.console_access_grant('$USER_B','$PAG_WS','household',null,true,'Ongoing demonstration account');" 2>&1)" "not_space_owner"
pag_expect "nothing was granted by the refusals" "$(pag_q "select count(*) from public.platform_access_grants;")" "^0$"

# Grant, limits, expiry
pag_expect "the owner can grant" "$(pag_grant "$PAG_STAFF" aal2 household "now() + interval '3 months'" false)" "^[0-9a-f-]\{36\}$"
pag_expect "the Space now has VIP" "$(pag_eff)" "^household$"
pag_expect "the stored billing plan is untouched" "$(bill_plan "$PAG_WS")" "^free$"
pag_expect "plan limits follow the grant" "$(pag_as "select public.plan_limit_status('$PAG_WS') ->> 'plan';")" "^household$"
pag_expect "the customer can see the grant" "$(pag_as "select public.get_space_plan('$PAG_WS');")" "granted_plan"
if pag_as "select public.get_space_plan('$PAG_WS');" | grep -q "demonstration"; then fail "Access grants: the reason leaked to the customer"; else pass "Access grants: the reason stays with staff"; fi
pag_expect "another customer cannot read this Space's plan" "$(as_user "$USER_B" "select public.get_space_plan('$PAG_WS');" 2>&1)" "not_authorized"
pag_expect "the grant is audited" "$(pag_q "select count(*) from public.console_audit_events where action = 'platform_access.granted';")" "^1$"

pag_q "update public.plan_enforcement_controls set enforce = true;" >/dev/null
PAG_WALLET() { pag_as "insert into public.accounts (workspace_id, name, provider, currency) values ('$PAG_WS','PAG $1','mtn_momo','RWF') returning 'made';"; }
PAG_MADE="$(for n in 1 2 3; do PAG_WALLET $n; done | tr '\n' ' ')"
PAG_N="$(pag_q "select count(*) from public.accounts where workspace_id = '$PAG_WS' and is_active and archived_at is null;")"
if [ "$PAG_N" -ge 3 ]; then pass "Access grants: a granted Space can pass the Free wallet limit"; else fail "Access grants: wallets $PAG_N after '$PAG_MADE'"; fi
pag_expect "a granted VIP Space has no people limit" "$(pag_q "select coalesce(public.workspace_plan_limit('$PAG_WS','members')::text,'none');")" "^none$"
pag_invite() { pag_as "insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$PAG_WS','pag-$1@example.test','member','pag-hash-$1','pag','$PAG_USER') returning 'invited';"; }
pag_expect "the member guard lets a granted Space invite" "$(pag_invite 1)" "invited"
pag_q "update public.platform_access_grants set expires_at = now() - interval '1 second' where status = 'active';" >/dev/null
pag_expect "access ends at the end date with nothing running" "$(pag_eff)" "^free$"
pag_expect "an expired grant no longer raises the limit" "$(PAG_WALLET 4)" "plan_limit_reached:wallets"
pag_expect "wallets made during the grant are kept" "$(pag_q "select count(*) from public.accounts where workspace_id = '$PAG_WS' and is_active and archived_at is null;")" "^$PAG_N$"
pag_expect "the member guard refuses once the access ends" "$(pag_invite 2)" "plan_limit_reached:members"
pag_q "update public.plan_enforcement_controls set enforce = false;" >/dev/null

# Replace and no end date
pag_expect "an expired grant can be replaced" "$(pag_grant "$PAG_STAFF" aal2 personal_plus "now() + interval '1 month'" false)" "^[0-9a-f-]\{36\}$"
pag_expect "a current grant can be changed to VIP with no end date" "$(pag_grant "$PAG_STAFF" aal2 household null true)" "^[0-9a-f-]\{36\}$"
pag_expect "only one grant is active" "$(pag_q "select count(*) from public.platform_access_grants where status = 'active';")" "^1$"

# Against Apple billing
pag_intent() { pag_as "select public.create_subscription_intent('$PAG_WS','$1','apple');"; }
pag_expect "Apple is not asked to sell what is already free" "$(pag_intent vip_yearly)" "access_already_granted"
pag_expect "nor a lower plan" "$(pag_intent personal_monthly)" "access_already_granted"
PAG_INTENT="$(pag_intent business_yearly)"
pag_expect "a higher plan can still be bought" "$PAG_INTENT" "^[0-9a-f-]\{36\}$"
pag_expect "Apple's purchase applies beside a grant" "$(bill_apply "$PAG_INTENT" orig-pag business_yearly active '1 year' pag-1 '-60 minutes')" "applied"
pag_expect "the paid plan is stored" "$(bill_plan "$PAG_WS")" "^business$"
pag_expect "the higher paid plan is not lowered by the grant" "$(pag_eff)" "^business$"
pag_expect "a paying customer can still change plan" "$(pag_intent vip_yearly)" "^[0-9a-f-]\{36\}$"
pag_expect "a refund applies" "$(bill_apply "$PAG_INTENT" orig-pag business_yearly refunded '1 year' pag-2 '-50 minutes')" "applied"
pag_expect "the refund lowers the stored plan" "$(bill_plan "$PAG_WS")" "^free$"
pag_expect "the refund does not remove the free access" "$(pag_eff)" "^household$"

# Business caps people and VIP does not: granting Business must not shrink a paying VIP Space.
PAG_MIX="$(psql -d pfe_rls -t -A -q -c "begin; update public.workspace_plans set plan = 'household' where workspace_id = '$PAG_WS'; update public.platform_access_grants set plan = 'business' where workspace_id = '$PAG_WS' and status = 'active'; select public.workspace_effective_plan('$PAG_WS') || ':' || coalesce(public.workspace_plan_limit('$PAG_WS','members')::text,'none'); rollback;" 2>&1)"
pag_expect "granting Business to a paying VIP Space does not cap its people" "$PAG_MIX" "^business:none$"

# Revoke
PAG_ID="$(pag_q "select id from public.platform_access_grants where status = 'active';")"
pag_revoke() { as_user_aal "$1" aal2 "select public.console_access_revoke('$PAG_ID','Demonstration has finished'); select 'ok';" 2>&1; }
pag_expect "an administrator cannot revoke" "$(pag_revoke "$PAG_ADMIN")" "not_authorized"
pag_expect "the owner can revoke" "$(pag_revoke "$PAG_STAFF")" "^ok$"
pag_expect "access ends on revoke" "$(pag_eff)" "^free$"
pag_expect "a second revoke is refused" "$(pag_revoke "$PAG_STAFF")" "access_not_active"
pag_expect "buying works again after revoke" "$(pag_intent vip_yearly)" "^[0-9a-f-]\{36\}$"
pag_expect "history keeps every grant" "$(as_user_aal "$PAG_STAFF" aal2 "select jsonb_array_length(public.console_access_grants('$PAG_USER') -> 'grants');" 2>&1)" "^3$"
psql -d pfe_rls -c "update public.subscription_provider_controls set enabled = false, reconcile_entitlements = false;" >/dev/null

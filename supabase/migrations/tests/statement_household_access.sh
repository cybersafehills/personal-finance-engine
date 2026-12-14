# Sourced by run_migration_tests.sh. Saved statements, packs, schedules and
# uploaded provider documents in a HOUSEHOLD are frozen copies of one person's
# view, so they must not follow plain membership. Organization Spaces keep
# member-wide access.
echo "=== Household statements: saved documents are private to their creator ==="

new_user() {
  psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('$1') returning id;" | head -1
}
HS_O="$(new_user hs-owner@example.com)"
HS_M="$(new_user hs-member@example.com)"
HS_HH="$(as_user "$HS_O" "select public.create_household_workspace('Statement Access Household');")"
HS_ORG="$(psql -d pfe_rls -t -A -c "insert into public.workspaces (name, kind) values ('HS Org', 'organization') returning id;" | head -1)"
hs_source() {
  psql -d pfe_rls -t -A -c "insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, created_by) values ('$HS_O', 'mtn_momo', 'mobile_money', '$1', 'RWF', '$HS_O') returning id;" | head -1
}
HS_PRIVATE="$(hs_source 'HS private')"
HS_SHARED="$(hs_source 'HS shared')"

HS_ST_OWNER='00000000-0000-0000-0000-000000005a01'
HS_ST_MEMBER='00000000-0000-0000-0000-000000005a02'
HS_ST_ORG='00000000-0000-0000-0000-000000005a03'
HS_PACK='00000000-0000-0000-0000-000000005b01'
HS_SCHED='00000000-0000-0000-0000-000000005c01'
HS_PROVIDER='00000000-0000-0000-0000-000000005d01'

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at) values
    ('$HS_HH', '$HS_M', 'member', 'active', now()),
    ('$HS_ORG', '$HS_O', 'owner', 'active', now()),
    ('$HS_ORG', '$HS_M', 'member', 'active', now());
" >/dev/null
as_user "$HS_O" "select public.allocate_source_to_space('$HS_SHARED', '$HS_HH', 'share_account', false, now() - interval '30 days');" >/dev/null

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.statements (id, statement_id, workspace_id, created_by, account_ids, period_start, period_end, timezone) values
    ('$HS_ST_OWNER', 'OL-ST-20261213-HHHHH1', '$HS_HH', '$HS_O', array['$HS_PRIVATE', '$HS_SHARED']::uuid[], '2026-11-01T00:00:00Z', '2026-12-01T00:00:00Z', 'Africa/Kigali'),
    ('$HS_ST_MEMBER', 'OL-ST-20261213-HHHHH2', '$HS_HH', '$HS_M', array['$HS_SHARED']::uuid[], '2026-11-01T00:00:00Z', '2026-12-01T00:00:00Z', 'Africa/Kigali'),
    ('$HS_ST_ORG', 'OL-ST-20261213-HHHHH3', '$HS_ORG', '$HS_O', '{}', '2026-11-01T00:00:00Z', '2026-12-01T00:00:00Z', 'Africa/Kigali');
  insert into public.statement_transactions (statement_id, occurred_at, direction, sort_index) values
    ('$HS_ST_OWNER', now(), 'out', 0), ('$HS_ST_MEMBER', now(), 'out', 0);
  insert into public.statement_packs (id, pack_id, workspace_id, created_by, statement_ids) values
    ('$HS_PACK', 'OL-PK-20261213-HHHHH1', '$HS_HH', '$HS_O', array['$HS_ST_OWNER']::uuid[]);
  insert into public.statement_schedules (id, workspace_id, created_by, account_ids, timezone, next_run_at) values
    ('$HS_SCHED', '$HS_HH', '$HS_O', array['$HS_PRIVATE']::uuid[], 'Africa/Kigali', now() + interval '1 day');
  insert into public.provider_statements (id, workspace_id, uploaded_by, financial_source_id, provider, original_filename, storage_path, byte_size, file_sha256) values
    ('$HS_PROVIDER', '$HS_HH', '$HS_O', '$HS_PRIVATE', 'MTN MoMo', 'hs.pdf', 'hs/hs.pdf', 10, repeat('a', 64));
" >/dev/null

# statement|lines|pack|schedule|provider document, as the given user
hs_visible() {
  as_user "$1" "select
       (select count(*) from public.statements where id = '$HS_ST_OWNER')
    || '|' || (select count(*) from public.statement_transactions where statement_id = '$HS_ST_OWNER')
    || '|' || (select count(*) from public.statement_packs where id = '$HS_PACK')
    || '|' || (select count(*) from public.statement_schedules where id = '$HS_SCHED')
    || '|' || (select count(*) from public.provider_statements where id = '$HS_PROVIDER');"
}
hs_check() {
  local label="$1" got="$2" want="$3"
  if [ "$got" = "$want" ]; then
    pass "Household statements: $label"
  else
    fail "Household statements: $label (got '$got', want '$want')"
  fi
}
hs_count() {
  as_user "$1" "select count(*) from public.statements where id = '$2';"
}

hs_check "a co-member reads none of the owner's statement, lines, pack, schedule or provider document" "$(hs_visible "$HS_M")" "0|0|0|0|0"
hs_check "the creator still reads all of their own (positive control)" "$(hs_visible "$HS_O")" "1|1|1|1|1"
hs_check "a member reads the statement they created" "$(hs_count "$HS_M" "$HS_ST_MEMBER")" "1"

as_user "$HS_M" "delete from public.statements where id = '$HS_ST_OWNER';" >/dev/null 2>&1 || true
as_user "$HS_M" "delete from public.statement_packs where id = '$HS_PACK';" >/dev/null 2>&1 || true
as_user "$HS_M" "update public.statement_schedules set delivery_email = 'hs-member@example.com' where id = '$HS_SCHED';" >/dev/null 2>&1 || true
as_user "$HS_M" "delete from public.statement_schedules where id = '$HS_SCHED';" >/dev/null 2>&1 || true
HS_INTACT="$(psql -d pfe_rls -t -A -c "select
     (select count(*) from public.statements where id = '$HS_ST_OWNER')
  || '|' || (select count(*) from public.statement_packs where id = '$HS_PACK')
  || '|' || (select count(*) from public.statement_schedules where id = '$HS_SCHED' and delivery_email is null);")"
hs_check "a co-member cannot delete or redirect the owner's statement, pack or schedule" "$HS_INTACT" "1|1|1"

as_user "$HS_M" "insert into public.statement_schedules (workspace_id, created_by, account_ids, timezone, next_run_at) values ('$HS_HH', '$HS_M', array['$HS_PRIVATE']::uuid[], 'Africa/Kigali', now());" >/dev/null 2>&1 || true
HS_PLANTED="$(psql -d pfe_rls -t -A -c "select count(*) from public.statement_schedules where workspace_id = '$HS_HH' and created_by = '$HS_M';")"
hs_check "a member cannot schedule a statement over an account that is not shared with them" "$HS_PLANTED" "0"
as_user "$HS_M" "insert into public.statement_schedules (workspace_id, created_by, account_ids, timezone, next_run_at) values ('$HS_HH', '$HS_M', array['$HS_SHARED']::uuid[], 'Africa/Kigali', now() + interval '1 day');" >/dev/null 2>&1 || true
HS_OWN_SCHED="$(psql -d pfe_rls -t -A -c "select count(*) from public.statement_schedules where workspace_id = '$HS_HH' and created_by = '$HS_M';")"
hs_check "a member can schedule a statement over a shared account (positive control)" "$HS_OWN_SCHED" "1"

# Narrowing the share takes the member's saved copy with it.
as_user "$HS_O" "select public.set_source_visibility('$HS_SHARED', 'personal_only');" >/dev/null
hs_check "once the account is made private, the member can no longer read their saved copy" "$(hs_count "$HS_M" "$HS_ST_MEMBER")" "0"
HS_OWN_SCHED="$(as_user "$HS_M" "select count(*) from public.statement_schedules where workspace_id = '$HS_HH';")"
hs_check "the member can still see (and so delete) their own schedule after that" "$HS_OWN_SCHED" "1"

# Removed members keep nothing.
psql -d pfe_rls -c "set role service_role; update public.workspace_memberships set status = 'removed' where workspace_id = '$HS_HH' and user_id = '$HS_M';" >/dev/null
HS_REMOVED="$(as_user "$HS_M" "select (select count(*) from public.statements where workspace_id = '$HS_HH') || '|' || (select count(*) from public.statement_schedules where workspace_id = '$HS_HH');")"
hs_check "a removed member reads no statements or schedules of the household" "$HS_REMOVED" "0|0"

hs_check "organization statements stay readable by colleagues" "$(hs_count "$HS_M" "$HS_ST_ORG")" "1"

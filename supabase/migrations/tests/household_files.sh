# 20270303000000: in a household, statements, packs, schedules and uploaded
# provider documents belong to the person who made them. Sourced by
# run_migration_tests.sh.
HF_A="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('household-files-a@example.com') returning id;" | head -1)"
HF_B="$(psql -d pfe_rls -t -A -c "insert into auth.users (email) values ('household-files-b@example.com') returning id;" | head -1)"
HF_WS="$(as_user "$HF_A" "select public.create_household_workspace('Household files');")"
psql -d pfe_rls -q -v ON_ERROR_STOP=1 >/dev/null <<SQL
insert into public.workspace_memberships (workspace_id, user_id, role, status, joined_at)
  values ('$HF_WS', '$HF_B', 'member', 'active', now());
with s as (
  insert into public.statements (statement_id, workspace_id, created_by, period_start, period_end, timezone)
  values ('OL-ST-20260101-ABCDEF', '$HF_WS', '$HF_A', now() - interval '1 day', now(), 'UTC') returning id
)
insert into public.statement_transactions (statement_id, sort_index, occurred_at, direction, display_description)
  select id, 0, now(), 'out', 'private line' from s;
insert into public.statement_packs (pack_id, workspace_id, created_by, statement_ids, item_count, status)
  values ('OL-PK-20260101-ABCDEF', '$HF_WS', '$HF_A', array[gen_random_uuid()], 1, 'ready');
insert into public.statement_schedules (workspace_id, created_by, timezone, next_run_at)
  values ('$HF_WS', '$HF_A', 'UTC', now() + interval '1 day');
insert into public.provider_statements (workspace_id, uploaded_by, provider, original_filename, storage_path, byte_size, file_sha256)
  values ('$HF_WS', '$HF_A', 'BK', 'a.pdf', 'ws/a', 1, repeat('a', 64));
SQL

hf_counts() {
  as_user "$1" "select concat_ws(',',
    (select count(*) from public.statements where workspace_id = '$HF_WS'),
    (select count(*) from public.statement_transactions where display_description = 'private line'),
    (select count(*) from public.statement_packs where workspace_id = '$HF_WS'),
    (select count(*) from public.statement_schedules where workspace_id = '$HF_WS'),
    (select count(*) from public.provider_statements where workspace_id = '$HF_WS'));"
}
HF_OWN="$(hf_counts "$HF_A")"
HF_OTHER="$(hf_counts "$HF_B")"
if [ "$HF_OWN" = "1,1,1,1,1" ] && [ "$HF_OTHER" = "0,0,0,0,0" ]; then
  pass "Household files: only the maker reads a statement, its lines, a pack, a schedule or an uploaded document"
else
  fail "Household files: maker saw '$HF_OWN' (want 1,1,1,1,1), other member saw '$HF_OTHER' (want 0,0,0,0,0)"
fi

as_user "$HF_B" "update public.statement_schedules set delivery_email = 'other@example.com' where workspace_id = '$HF_WS';" >/dev/null
as_user "$HF_B" "delete from public.statement_schedules where workspace_id = '$HF_WS';" >/dev/null
as_user "$HF_B" "delete from public.statements where workspace_id = '$HF_WS';" >/dev/null
HF_LEFT="$(psql -d pfe_rls -t -A -c "select concat_ws(',', (select count(*) from public.statement_schedules where workspace_id = '$HF_WS' and delivery_email is null), (select count(*) from public.statements where workspace_id = '$HF_WS'));")"
if [ "$HF_LEFT" = "1,1" ]; then
  pass "Household files: another member cannot redirect or delete them"
else
  fail "Household files: another member changed them ('$HF_LEFT', want 1,1)"
fi

psql -d pfe_rls -q -c "update public.workspaces set kind = 'organization' where id = '$HF_WS';"
HF_ORG="$(hf_counts "$HF_B")"
if [ "$HF_ORG" = "1,1,1,1,1" ]; then
  pass "Household files: organisation members still see each other's"
else
  fail "Household files: organisation member saw '$HF_ORG', want 1,1,1,1,1"
fi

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

# Background jobs read with the service role and narrow by
# visible_source_ids_for_user. It must give each member exactly the rows row
# security gives them, in every sharing state.
psql -d pfe_rls -q -v ON_ERROR_STOP=1 >/dev/null <<SQL
do \$\$
declare
  c record;
  v_source uuid;
  v_account uuid;
begin
  for c in select * from (values
    ('private', null, null), ('tx', 'share_transactions', 'active'), ('acct', 'share_account', 'active'),
    ('paused', 'share_transactions', 'paused'), ('revoked', 'share_account', 'revoked')) as t(tag, mode, status)
  loop
    insert into public.financial_sources (owner_user_id, provider, source_type, display_name, currency, visibility_mode)
      values ('$HF_A', 'bank', 'bank_account', 'hf ' || c.tag, 'RWF', coalesce(c.mode, 'personal_only'))
      returning id into v_source;
    if c.mode is not null then
      insert into public.source_space_links (financial_source_id, workspace_id, visibility_mode, status, created_by)
        values (v_source, '$HF_WS', c.mode, c.status, '$HF_A');
    end if;
    insert into public.accounts (workspace_id, financial_source_id, name, provider, currency)
      values ('$HF_WS', v_source, 'hf ' || c.tag, 'bank', 'RWF') returning id into v_account;
    insert into public.transactions (workspace_id, account_id, financial_source_id, source, transaction_type,
        direction, status, currency, amount_rwf, occurred_at, parser_version, counterparty_name)
      values ('$HF_WS', v_account, v_source, 'manual', 'other', 'out', 'success', 'RWF', 1, now(), 'test', 'hf ' || c.tag);
  end loop;
end \$\$;
SQL
HF_SEEN="select coalesce(string_agg(counterparty_name, ',' order by counterparty_name), '') from public.transactions where workspace_id = '$HF_WS'"
HF_DIFF=""
for HF_WHO in "$HF_A" "$HF_B"; do
  HF_RLS="$(as_user "$HF_WHO" "$HF_SEEN;")"
  HF_JOB="$(psql -d pfe_rls -t -A -c "$HF_SEEN and financial_source_id in (select public.visible_source_ids_for_user('$HF_WS', '$HF_WHO'));")"
  [ "$HF_RLS" = "$HF_JOB" ] || HF_DIFF="$HF_DIFF [$HF_RLS / $HF_JOB]"
done
HF_MEMBER="$(as_user "$HF_B" "$HF_SEEN;")"
if [ -z "$HF_DIFF" ] && [ "$HF_MEMBER" = "hf acct,hf tx" ]; then
  pass "Household files: the job's account list matches row security for private, shared, paused and revoked sources"
else
  fail "Household files: job and row security disagree ($HF_DIFF), member sees '$HF_MEMBER' (want hf acct,hf tx)"
fi

psql -d pfe_rls -q -c "update public.workspaces set kind = 'organization' where id = '$HF_WS';"
HF_ORG="$(hf_counts "$HF_B")"
if [ "$HF_ORG" = "1,1,1,1,1" ]; then
  pass "Household files: organisation members still see each other's"
else
  fail "Household files: organisation member saw '$HF_ORG', want 1,1,1,1,1"
fi

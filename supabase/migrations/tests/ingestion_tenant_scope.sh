# Sourced by run_migration_tests.sh, after the Phase U sections (reuses pfe_rls:
# USER_A / WORKSPACE_A / U_SRC / U_ACCT, and WORKSPACE_B with account ...c1).
# Covers 20270307000000_ingestion_dedupe_tenant_scope.sql.
echo "=== Financial integrity: duplicate-candidate tenant scope + statement repeat lines ==="

FI_FP='fi-xt-fp-1'
psql -d pfe_rls -v ON_ERROR_STOP=1 -c "
  set role service_role;
  insert into public.transactions (id, source, financial_source_id, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version, dedupe_fingerprint) values
    ('00000000-0000-0000-0000-0000000f1a01', 'manual', '$U_SRC', '$U_ACCT', '$WORKSPACE_A', 'merchant_payment', 'out', 'success', 900, 0, now(), 'test', '$FI_FP'),
    ('00000000-0000-0000-0000-0000000f1b01', 'manual', null, '00000000-0000-0000-0000-0000000000c1', '$WORKSPACE_B', 'merchant_payment', 'out', 'success', 900, 0, now(), 'test', '$FI_FP');
" >/dev/null

fi_count() { psql -d pfe_rls -t -A -c "set role service_role; select count(*) from public.transaction_duplicate_candidates($1);" | tail -1; }

FI_A="$(fi_count "'$FI_FP', null, '$WORKSPACE_A'")"
FI_B="$(fi_count "'$FI_FP', null, '$WORKSPACE_B'")"
FI_NONE="$(fi_count "'$FI_FP'")"
FI_EXCL="$(fi_count "'$FI_FP', '00000000-0000-0000-0000-0000000f1a01', '$WORKSPACE_A'")"
if [ "$FI_A" = "1" ] && [ "$FI_B" = "1" ] && [ "$FI_NONE" = "0" ] && [ "$FI_EXCL" = "0" ]; then
  pass "Financial integrity: service-role duplicate candidates are scoped to the ingesting workspace and empty without one"
else
  fail "Financial integrity: duplicate candidates leaked across tenants (A=$FI_A B=$FI_B none=$FI_NONE excl=$FI_EXCL; expected 1,1,0,0)"
fi

FI_USER_A="$(as_user "$USER_A" "select count(*) from public.transaction_duplicate_candidates('$FI_FP');")"
if [ "$FI_USER_A" = "1" ]; then
  pass "Financial integrity: a signed-in caller still sees only candidates they may view (2-argument call unchanged)"
else
  fail "Financial integrity: signed-in duplicate candidates wrong (got $FI_USER_A, expected 1)"
fi

# Statement import: identical lines in one file are separate purchases.
FI_ROWS='[{"occurred_at":"2026-09-01T00:00:00Z","amount_minor":1111,"direction":"out","counterparty":"FI REPEAT CP"},{"occurred_at":"2026-09-01T00:00:00Z","amount_minor":1111,"direction":"out","counterparty":"FI REPEAT CP"}]'
FI_ROWS3='[{"occurred_at":"2026-09-01T00:00:00Z","amount_minor":1111,"direction":"out","counterparty":"FI REPEAT CP"},{"occurred_at":"2026-09-01T00:00:00Z","amount_minor":1111,"direction":"out","counterparty":"FI REPEAT CP"},{"occurred_at":"2026-09-01T00:00:00Z","amount_minor":1111,"direction":"out","counterparty":"FI REPEAT CP"}]'
FI_IMP_1="$(psql -d pfe_rls -t -A -c "set role service_role; select (j->>'created')||','||(j->>'flagged_possible_duplicate')||','||(j->>'skipped') from (select public.import_statement_rows_for_source('$U_SRC', '$FI_ROWS'::jsonb) as j) r;" | tail -1)"
FI_IMP_2="$(psql -d pfe_rls -t -A -c "set role service_role; select (j->>'created')||','||(j->>'skipped') from (select public.import_statement_rows_for_source('$U_SRC', '$FI_ROWS'::jsonb) as j) r;" | tail -1)"
FI_IMP_3="$(psql -d pfe_rls -t -A -c "set role service_role; select (j->>'created')||','||(j->>'skipped') from (select public.import_statement_rows_for_source('$U_SRC', '$FI_ROWS3'::jsonb) as j) r;" | tail -1)"
FI_IMP_ROWS="$(psql -d pfe_rls -t -A -c "select count(*) from public.transactions where financial_source_id = '$U_SRC' and source = 'statement' and counterparty_name = 'FI REPEAT CP';")"
if [ "$FI_IMP_1" = "2,1,0" ] && [ "$FI_IMP_2" = "0,2" ] && [ "$FI_IMP_3" = "1,2" ] && [ "$FI_IMP_ROWS" = "3" ]; then
  pass "Financial integrity: repeat identical statement lines are all kept (first flagged-free, repeats flagged), re-import is a no-op, a longer overlapping file adds only the new occurrence"
else
  fail "Financial integrity: statement repeat handling wrong (first=$FI_IMP_1 reimport=$FI_IMP_2 longer=$FI_IMP_3 rows=$FI_IMP_ROWS; expected 2,1,0 / 0,2 / 1,2 / 3)"
fi

# Invites only ever add access (20270307000100_invite_no_role_downgrade.sql).
echo "=== Financial integrity: invite redemption never downgrades or un-suspends ==="
fi_invite() {
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; insert into public.workspace_invites (workspace_id, email, role, token_hash, token_prefix, invited_by) values ('$WORKSPACE_A', 'fi-invitee@example.com', '$2', '$1', 'fi', '$USER_A');" >/dev/null
}
fi_role() {
  psql -d pfe_rls -t -A -c "select role || ',' || status from public.workspace_memberships where workspace_id = '$WORKSPACE_A' and user_id = '$1';" | head -1
}
fi_invite fi-inv-1 viewer
as_user "$USER_A" "select public.accept_workspace_invite('fi-inv-1');" >/dev/null
if [ "$(fi_role "$USER_A")" = "owner,active" ]; then
  pass "Financial integrity: an Owner redeeming a lower-role invite stays Owner"
else
  fail "Financial integrity: an Owner was downgraded by an invite ($(fi_role "$USER_A"))"
fi

fi_invite fi-inv-2 member
as_user "$USER_B" "select public.accept_workspace_invite('fi-inv-2');" >/dev/null
fi_invite fi-inv-3 viewer
as_user "$USER_B" "select public.accept_workspace_invite('fi-inv-3');" >/dev/null
FI_AFTER_LOWER="$(fi_role "$USER_B")"
fi_invite fi-inv-4 admin
as_user "$USER_B" "select public.accept_workspace_invite('fi-inv-4');" >/dev/null
FI_AFTER_HIGHER="$(fi_role "$USER_B")"
if [ "$FI_AFTER_LOWER" = "member,active" ] && [ "$FI_AFTER_HIGHER" = "admin,active" ]; then
  pass "Financial integrity: a member keeps their role on a lower invite and is upgraded by a higher one"
else
  fail "Financial integrity: invite role merge wrong (lower=$FI_AFTER_LOWER higher=$FI_AFTER_HIGHER; expected member,active / admin,active)"
fi

psql -d pfe_rls -v ON_ERROR_STOP=1 -c "set role service_role; update public.workspace_memberships set status = 'suspended' where workspace_id = '$WORKSPACE_A' and user_id = '$USER_B';" >/dev/null
fi_invite fi-inv-5 admin
as_user "$USER_B" "select public.accept_workspace_invite('fi-inv-5');" >/dev/null 2>"$ARTIFACT_DIR/pfe_fi_susp.log" || true
FI_SUSP_INVITE="$(psql -d pfe_rls -t -A -c "select status from public.workspace_invites where token_hash = 'fi-inv-5';" | head -1)"
if [ "$(fi_role "$USER_B")" = "admin,suspended" ] && [ "$FI_SUSP_INVITE" = "pending" ]; then
  pass "Financial integrity: an invite cannot lift a suspension (membership stays suspended, invite not consumed)"
else
  fail "Financial integrity: suspended membership changed ($(fi_role "$USER_B"), invite=$FI_SUSP_INVITE)"
fi
rm -f "$ARTIFACT_DIR/pfe_fi_susp.log"

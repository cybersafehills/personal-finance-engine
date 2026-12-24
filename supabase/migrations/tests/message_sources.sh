# Sourced by run_migration_tests.sh (reuses pfe_rls: U_SRC / U_ACCT / WORKSPACE_A).
# Covers 20270417000000_airtel_and_bank_message_sources.sql.
echo "=== Message sources: Airtel Money and bank messages ==="

ms_insert() {
  psql -d pfe_rls -v ON_ERROR_STOP=1 -t -A -c "
    set role service_role;
    begin;
    insert into public.momo_messages (id, source, ingestion_connection_id, raw_message, message_fingerprint, processing_status, parser_version)
      select gen_random_uuid(), 'iphone_capture_v2', null, 'test', 'ms-$1', 'processed', 'test';
    insert into public.transactions (momo_message_id, source, account_id, workspace_id, transaction_type, direction, status, amount_rwf, fee_rwf, occurred_at, parser_version)
      select id, '$1', '$U_ACCT', '$WORKSPACE_A', 'send_money', 'out', 'success', 700, 0, now(), 'test'
      from public.momo_messages where message_fingerprint = 'ms-$1';
    rollback;" 2>&1
}
for MS in airtel_money bank_sms mtn_momo; do
  MS_OUT="$(ms_insert $MS)"
  if echo "$MS_OUT" | grep -qi "error"; then fail "Message sources: $MS refused ($MS_OUT)"; else pass "Message sources: $MS accepted"; fi
done
MS_OUT="$(ms_insert some_wallet)"
if echo "$MS_OUT" | grep -q "transactions_source_check"; then pass "Message sources: an unknown source is refused"; else fail "Message sources: unknown source not refused ($MS_OUT)"; fi
MS_PRIV="$(psql -d pfe_rls -t -A -c "select has_function_privilege('authenticated','public.reconciliation_candidate_intents(uuid)','execute')::text || has_function_privilege('service_role','public.reconciliation_candidate_intents(uuid)','execute')::text;")"
if [ "$MS_PRIV" = "falsetrue" ]; then pass "Message sources: payment matching stays service-role only"; else fail "Message sources: grants changed ($MS_PRIV)"; fi

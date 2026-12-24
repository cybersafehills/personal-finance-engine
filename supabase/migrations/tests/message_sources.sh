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

# An Airtel payment can be reported by Airtel or by MTN; an MTN one only by MTN.
ms_intent() {
  local id
  id="$(as_user "$USER_A" "select (public.create_payment_intent('{\"workspace_id\":\"$WORKSPACE_A\",\"idempotency_key\":\"MS-$1\",\"payment_type\":\"pay_person\",\"amount_minor\":$2,\"recipient_kind\":\"phone\",\"recipient_name\":\"MS\",\"recipient_msisdn_normalized\":\"$3\"}'::jsonb)->>'id');" | tail -1)"
  as_user "$USER_A" "select public.transition_payment_intent('$id', 'initiated', null, '{}'::jsonb);" >/dev/null
  psql -d pfe_rls -v ON_ERROR_STOP=1 -c "update public.payment_intents set provider = '$1' where id = '$id';" >/dev/null
}
ms_intent airtel 6100 250730000611
ms_intent mtn 6200 250780000622
O_MK_TXN 00000000-0000-0000-0000-0000000ae001 0730000611 6100
O_MK_TXN 00000000-0000-0000-0000-0000000ae002 0780000622 6200
ms_match() {
  psql -d pfe_rls -t -A -c "begin; update public.transactions set source = '$2' where id = '$1'; select count(*) from public.reconciliation_candidate_intents('$1'); rollback;" | grep -E '^[0-9]+$' | tail -1
}
MS_GOT="$(ms_match 00000000-0000-0000-0000-0000000ae001 airtel_money),$(ms_match 00000000-0000-0000-0000-0000000ae001 mtn_momo),$(ms_match 00000000-0000-0000-0000-0000000ae002 airtel_money),$(ms_match 00000000-0000-0000-0000-0000000ae002 mtn_momo)"
if [ "$MS_GOT" = "1,1,0,1" ]; then pass "Message sources: a payment is matched only by a provider that can report it"; else fail "Message sources: payment matching wrong ($MS_GOT, expected 1,1,0,1)"; fi

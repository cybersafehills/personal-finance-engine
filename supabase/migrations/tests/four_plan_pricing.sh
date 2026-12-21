# Run after the legacy test suites. The rollout flag remains off in the migration;
# these disposable assertions exercise the activated policy inside a rollback.
if psql -d pfe_rls -v ON_ERROR_STOP=1 > "$ARTIFACT_DIR/four_plan_pricing.log" 2>&1 <<'SQL'
begin;
insert into auth.users (id,email,email_confirmed_at) values ('ec000000-0000-4000-8000-000000000001','pricing-v4@example.test',now());
do $$
declare ws uuid; uid uuid:='ec000000-0000-4000-8000-000000000001'; k integer; result text; first_key text; n integer;
begin
  select id into ws from public.workspaces where created_by=uid and kind='personal';
  assert ws is not null, 'test workspace exists';
  update public.plan_enforcement_controls set four_plan_enabled=true;
  assert public.four_plan_enabled();
  assert public.workspace_plan_limit(ws,'wallets')=1;
  assert public.workspace_plan_limit(ws,'budgets')=0;
  assert public.workspace_plan_limit(ws,'goals')=0;
  assert public.workspace_plan_limit(ws,'rules')=5;
  assert public.workspace_plan_limit(ws,'sources')=1;
  assert public.workspace_plan_limit(ws,'schedules')=0;
  begin
    insert into public.budgets(workspace_id,name,currency,period_start,period_end,income_amount_minor,normalized_monthly_income_minor,normalized_annual_income_minor,income_frequency) values (ws,'Free budget','RWF',current_date,current_date+30,100,100,1200,'monthly');
    raise exception 'Free budget draft unexpectedly created';
  exception when check_violation then assert sqlerrm='plan_limit_reached:budgets'; end;
  for k in 1..5 loop
    insert into public.categorization_policies(workspace_id,merchant_pattern,category,rule_source) values(ws,'merchant-'||k,'Other','manual');
  end loop;
  begin
    insert into public.categorization_policies(workspace_id,merchant_pattern,category,rule_source) values(ws,'over-limit','Other','manual');
    raise exception 'Free custom rule cap bypassed';
  exception when check_violation then assert sqlerrm='plan_limit_reached:rules'; end;
  assert public.pricing_reserve_credit(ws,'ai','free-ai')='exhausted';
  assert public.pricing_reserve_credit(ws,'extractions','free-extraction')='exhausted';
  -- Plan credits (20270325000000): Free has 50 a month for any mix of what it can do; a report or
  -- standard statement costs 10, a detailed one 20.
  for k in 1..4 loop
    result:=public.pricing_reserve_credit(ws,'reports','report-'||k);
    assert result='acquired', result;
    perform public.pricing_finish_credit(ws,'reports','report-'||k,true);
  end loop;
  assert public.pricing_reserve_credit(ws,'reports','report-1')='committed';
  assert public.pricing_reserve_credit(ws,'statements','detail',2)='exhausted';
  assert public.pricing_reserve_credit(ws,'statements','standard',1)='acquired';
  perform public.pricing_finish_credit(ws,'statements','standard',false);
  assert public.pricing_reserve_credit(ws,'statements','retry',1)='acquired';
  perform public.pricing_finish_credit(ws,'statements','retry',true);
  assert public.pricing_reserve_credit(ws,'statements','new',1)='exhausted';
  assert public.pricing_reserve_credit(ws,'reports','report-5')='exhausted';
  update public.workspace_plans set plan='personal_plus' where workspace_id=ws;
  assert public.workspace_plan_limit(ws,'wallets')=5;
  assert public.workspace_plan_limit(ws,'budgets')=5;
  insert into public.report_preferences(workspace_id,user_id,email_enabled,delivery_email) values(ws,uid,true,'pricing-v4@example.test');
  insert into public.report_preferences(workspace_id,user_id,email_enabled,delivery_email) values(ws,uid,true,'pricing-v4@example.test') on conflict(workspace_id,user_id) do update set delivery_time='08:00';
  assert public.plan_limit_used(ws,'email_recipients')=1;
  assert public.pricing_reserve_credit(ws,'reports','report-5')='acquired';
  perform public.pricing_finish_credit(ws,'reports','report-5',true);
  update public.workspace_plans set plan='household' where workspace_id=ws;
  assert public.workspace_plan_limit(ws,'members')=5;
  assert public.workspace_plan_limit(ws,'wallets') is null;
  for k in 1..5 loop
    assert public.pricing_reserve_credit(ws,'extractions','bill-'||k)='acquired';
    perform public.pricing_finish_credit(ws,'extractions','bill-'||k,true);
  end loop;
  for k in 1..12 loop
    assert public.pricing_reserve_credit(ws,'ai','ai-'||k)='acquired';
    perform public.pricing_finish_credit(ws,'ai','ai-'||k,true);
  end loop;
  -- Personal Plus has 1,200; 1,120 are used (60 before, 5 extractions x 20, 12 AI x 80). The plan
  -- pays for at most 12 AI insights a month, so the 13th is refused with 80 credits still left.
  assert public.pricing_reserve_credit(ws,'ai','ai-13')='exhausted';
  for k in 1..8 loop
    assert public.pricing_reserve_credit(ws,'reports','fill-'||k)='acquired';
    perform public.pricing_finish_credit(ws,'reports','fill-'||k,true);
  end loop;
  assert public.pricing_reserve_credit(ws,'extractions','bill-past')='exhausted';
  update public.workspace_plans set plan='business' where workspace_id=ws;
  assert public.workspace_plan_limit(ws,'members')=3;
  assert public.pricing_reserve_credit(ws,'ai','business-ai')='exhausted';
  for k in 6..15 loop
    assert public.pricing_reserve_credit(ws,'extractions','bill-'||k)='acquired';
    perform public.pricing_finish_credit(ws,'extractions','bill-'||k,true);
  end loop;
  assert not has_function_privilege('authenticated','public.pricing_reserve_credit(uuid,text,text,integer,boolean,uuid)','execute');
  assert not has_table_privilege('authenticated','public.pricing_credit_operations','insert');
  -- Persisted snapshots consume credits once and delete does not restore completed usage.
  insert into public.statement_packs(pack_id,workspace_id,statement_ids,status) values ('OL-PK-20261219-ABCDEF',ws,'{}','generating');
  select id::text into first_key from public.statement_packs where workspace_id=ws;
  assert exists(select 1 from public.pricing_credit_operations where workspace_id=ws and kind='packs' and operation_key=first_key and status='reserved');
  update public.statement_packs set status='ready' where workspace_id=ws;
  delete from public.statement_packs where workspace_id=ws;
  assert exists(select 1 from public.pricing_credit_operations where workspace_id=ws and kind='packs' and operation_key=first_key and status='committed');
  update public.workspace_plans set plan='free' where workspace_id=ws;
  assert public.plan_limit_used(ws,'wallets')<=1;
  assert public.plan_limit_used(ws,'budgets')=0;
  assert public.plan_limit_used(ws,'goals')=0;
  assert public.pricing_reserve_credit(ws,'reports','downgrade')='exhausted';
end $$;
rollback;
SQL
then pass 'Four-plan pricing: strict Free limits, credit ceilings, retries, upgrade accounting and exclusive AI';
else fail "Four-plan pricing: $(tail -15 "$ARTIFACT_DIR/four_plan_pricing.log")"; fi

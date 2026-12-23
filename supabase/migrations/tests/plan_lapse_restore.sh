# shellcheck shell=bash
# Sourced by run_migration_tests.sh after four_plan_pricing.sh: uses pass/fail and pfe_rls.
# Renewing a plan reopens what the lapse archived (20270412000000), driven through the real billing
# boundary: apply_verified_subscription_event and the expiry sweep. Everything is rolled back.
echo "=== Renewing after a lapse brings budgets and goals back ==="
if psql -d pfe_rls -v ON_ERROR_STOP=1 > "$ARTIFACT_DIR/plan_lapse_restore.log" 2>&1 <<'SQL'
begin;
insert into auth.users (id,email,email_confirmed_at) values ('ed000000-0000-4000-8000-000000000001','lapse@example.test',now());
create function pg_temp.lapse_budget(ws uuid, bname text, cur text, st text, age interval) returns uuid language plpgsql as $$
declare b uuid;
begin
  insert into public.budgets(workspace_id,name,currency,period_start,period_end,income_amount_minor,normalized_monthly_income_minor,normalized_annual_income_minor,income_frequency,created_at)
    values (ws,bname,cur,current_date,current_date+30,100,100,1200,'monthly',now()-age) returning id into b;
  insert into public.budget_allocations(budget_id,workspace_id,allocation_type,percentage,target_amount_minor)
    select b,ws,t,25,25 from unnest(array['ESSENTIALS','INVESTING','EMERGENCY','WANTS']) t;
  if st<>'draft' then update public.budgets set status=st where id=b; end if;
  return b;
end $$;
create function pg_temp.lapse_statuses(ws uuid) returns text language sql as $$
  select string_agg(n||'='||s, ' ' order by n collate "C") from (
    select name n,status s from public.budgets where workspace_id=ws union all select name,status from public.financial_goals where workspace_id=ws) x;
$$;
do $$
declare uid uuid:='ed000000-0000-4000-8000-000000000001'; ws uuid; intent uuid; b_usd uuid; got text; k integer; n integer;
begin
  select id into ws from public.workspaces where created_by=uid and kind='personal';
  update public.subscription_provider_controls set enabled=true,reconcile_entitlements=true where provider='apple';
  update public.plan_enforcement_controls set four_plan_enabled=true;
  perform set_config('request.jwt.claim.sub',uid::text,true);
  intent:=public.create_subscription_intent(ws,'vip_monthly','apple');
  perform set_config('request.jwt.claim.sub','',true);
  assert public.apply_verified_subscription_event(intent,'apple','lapse-1','lapse-orig','vip_monthly','active',now()+interval '20 days',now()+interval '1 second','production')='applied';
  assert public.workspace_effective_plan(ws)='household';

  perform pg_temp.lapse_budget(ws,'b-rwf','RWF','active','3 days');
  b_usd:=pg_temp.lapse_budget(ws,'b-usd','USD','active','2 days');
  perform pg_temp.lapse_budget(ws,'b-draft','EUR','draft','1 day');
  perform pg_temp.lapse_budget(ws,'b-own','KES','archived','1 day');
  for k in 1..4 loop
    insert into public.financial_goals(workspace_id,goal_type,name,currency,target_amount_minor,created_at) values (ws,'general_savings','g-'||k,'RWF',100,now()-make_interval(days=>10-k));
  end loop;
  insert into public.financial_goals(workspace_id,goal_type,name,currency,target_amount_minor,status) values (ws,'general_savings','g-own','RWF',100,'archived');

  -- The plan ends: the period passes and the sweep runs.
  update public.verified_subscriptions set period_end=now()-interval '1 minute' where workspace_id=ws;
  perform public.expire_verified_subscriptions();
  got:=pg_temp.lapse_statuses(ws);
  assert got='b-draft=archived b-own=archived b-rwf=archived b-usd=archived g-1=archived g-2=archived g-3=archived g-4=archived g-own=archived', got;
  assert (select count(*) from public.plan_lapse_archives where workspace_id=ws)=7, 'only what the lapse archived is recorded';
  perform public.expire_verified_subscriptions(); -- the sweep keeps running while the Space is on Free
  assert (select count(*) from public.plan_lapse_archives where workspace_id=ws)=7;

  -- One budget can no longer be activated. It must not stop the renewal or the others.
  delete from public.budget_allocations where budget_id=b_usd and allocation_type='ESSENTIALS';
  -- Renewed on the smaller plan (5 budgets, 3 goals).
  assert public.apply_verified_subscription_event(intent,'apple','lapse-2','lapse-orig','personal_monthly','active',now()+interval '30 days',now()+interval '2 seconds','production')='applied';
  got:=pg_temp.lapse_statuses(ws);
  assert got='b-draft=draft b-own=archived b-rwf=active b-usd=archived g-1=archived g-2=active g-3=active g-4=active g-own=archived', got;
  assert public.plan_limit_used(ws,'goals')=3 and public.workspace_plan_limit(ws,'goals')=3, 'never past the plan limit';
  assert (select count(*) from public.plan_lapse_archives where workspace_id=ws)=2, 'what did not fit stays on record';

  -- The person reopens and archives b-usd themselves: it is theirs now.
  insert into public.budget_allocations(budget_id,workspace_id,allocation_type,percentage,target_amount_minor) values (b_usd,ws,'ESSENTIALS',25,25);
  update public.budgets set status='active' where id=b_usd;
  update public.budgets set status='archived' where id=b_usd;

  -- A larger plan has room for the goal that did not fit, and leaves the person's own choices alone.
  assert public.apply_verified_subscription_event(intent,'apple','lapse-3','lapse-orig','vip_monthly','active',now()+interval '30 days',now()+interval '3 seconds','production')='applied';
  got:=pg_temp.lapse_statuses(ws);
  assert got='b-draft=draft b-own=archived b-rwf=active b-usd=archived g-1=active g-2=active g-3=active g-4=active g-own=archived', got;
  assert not exists(select 1 from public.plan_lapse_archives where workspace_id=ws);

  -- Failed payment without grace, then a recovered payment.
  assert public.apply_verified_subscription_event(intent,'apple','lapse-4','lapse-orig','vip_monthly','past_due',now()+interval '30 days',now()+interval '4 seconds','production')='applied';
  update public.verified_subscriptions set period_end=now()-interval '1 minute' where workspace_id=ws;
  perform public.expire_verified_subscriptions();
  assert public.plan_limit_used(ws,'goals')=0;
  assert public.apply_verified_subscription_event(intent,'apple','lapse-5','lapse-orig','vip_monthly','active',now()+interval '30 days',now()+interval '5 seconds','production')='applied';
  assert pg_temp.lapse_statuses(ws)=got, pg_temp.lapse_statuses(ws);

  assert not has_table_privilege('authenticated','public.plan_lapse_archives','select') and not has_table_privilege('service_role','public.plan_lapse_archives','insert');
  assert not has_function_privilege('authenticated','public.pricing_restore_after_lapse(uuid)','execute');

  -- A Space with a lapse on record can still be deleted.
  update public.workspace_plans set plan='free' where workspace_id=ws;
  assert exists(select 1 from public.plan_lapse_archives where workspace_id=ws);
  delete from public.workspaces where id=ws;
  assert not exists(select 1 from public.plan_lapse_archives where workspace_id=ws);
end $$;
rollback;
SQL
then pass 'Plan lapse: renewing reopens exactly what the lapse archived, within the plan limits, and never blocks the renewal';
else fail "Plan lapse: $(tail -15 "$ARTIFACT_DIR/plan_lapse_restore.log")"; fi

-- Four-plan rollout. Existing product identifiers and price history are retained.
-- Enable on a verified environment with UPDATE plan_enforcement_controls
-- SET four_plan_enabled = true; the activation reconciles Free active resources.
alter table public.plan_enforcement_controls add column four_plan_enabled boolean not null default false;

create table public.pricing_plan_policy (
  plan text primary key check (plan in ('free','personal_plus','household','business')),
  monthly_usd_cents integer not null check (monthly_usd_cents >= 0),
  yearly_usd_cents integer not null check (yearly_usd_cents >= 0),
  counts jsonb not null,
  credits jsonb not null,
  trial_credits jsonb
);
alter table public.pricing_plan_policy enable row level security;
select public.enforce_session_assurance_on('public.pricing_plan_policy');
revoke all on public.pricing_plan_policy from public, anon, authenticated;
grant select on public.pricing_plan_policy to service_role;
insert into public.pricing_plan_policy values
  ('free',0,0,'{"wallets":1,"budgets":0,"goals":0,"members":1,"sources":1,"rules":5,"schedules":0,"templates":1,"email_recipients":0}', '{"reports":4,"statements":1,"ai":0,"packs":0,"extractions":0,"accountant":0}',null),
  ('personal_plus',99,999,'{"wallets":5,"budgets":5,"goals":3,"members":1,"sources":5,"rules":25,"schedules":1,"templates":5,"email_recipients":1}', '{"reports":12,"statements":5,"ai":0,"packs":0,"extractions":0,"accountant":0}', '{"reports":3,"statements":1,"ai":0,"packs":0,"extractions":0,"accountant":0}'),
  ('household',249,2499,'{"wallets":null,"budgets":null,"goals":null,"members":5,"sources":15,"rules":100,"schedules":3,"templates":20,"email_recipients":1}', '{"reports":31,"statements":20,"ai":12,"packs":5,"extractions":10,"accountant":0}', '{"reports":7,"statements":4,"ai":3,"packs":1,"extractions":0,"accountant":0}'),
  ('business',599,5999,'{"wallets":null,"budgets":null,"goals":null,"members":3,"sources":30,"rules":200,"schedules":6,"templates":50,"email_recipients":3}', '{"reports":93,"statements":50,"ai":0,"packs":15,"extractions":20,"accountant":5}',null);

create function public.four_plan_enabled() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select four_plan_enabled from public.plan_enforcement_controls), false);
$$;
revoke all on function public.four_plan_enabled() from public, anon, authenticated;
grant execute on function public.four_plan_enabled() to service_role;

-- One lock already serializes plan limit changes and purchases in a Space.
create or replace function public.workspace_plan_limit(p_workspace uuid, p_kind text) returns integer
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.four_plan_enabled() then
    return (select (counts ->> p_kind)::integer from public.pricing_plan_policy
      where plan = coalesce(public.workspace_effective_plan(p_workspace), 'free'));
  end if;
  return (select case when bool_or(r.max_count is null) then null else max(r.max_count) end
    from (select plan from public.workspace_plans where workspace_id = p_workspace
          union all select plan from public.workspace_free_access(p_workspace)) t
    left join public.plan_limit_rules r on r.plan = t.plan and r.kind = p_kind);
end $$;

create or replace function public.plan_limit_used(p_workspace uuid, p_kind text, p_exclude_invite uuid default null)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare n integer;
begin
  case p_kind
    when 'wallets' then select count(*) into n from public.accounts where workspace_id = p_workspace and is_active and archived_at is null;
    when 'budgets' then select count(*) into n from public.budgets where workspace_id = p_workspace and status = 'active';
    when 'goals' then select count(*) into n from public.financial_goals where workspace_id = p_workspace and status = 'active';
    when 'members' then
      select count(*) into n from public.workspace_memberships where workspace_id = p_workspace and status = 'active';
      n := n + (select count(*) from public.workspace_invites where workspace_id = p_workspace and status = 'pending' and expires_at > now() and (p_exclude_invite is null or id <> p_exclude_invite));
    when 'sources' then
      select count(distinct source_key) into n from (
        select account_id::text as source_key from public.ingestion_connections where workspace_id = p_workspace and status = 'active'
        union all
        select ci.id::text from public.connector_installations ci where ci.home_workspace_id = p_workspace
          and ci.status not in ('paused','revoked') and ci.legacy_ingestion_connection_id is null and ci.auth_mode <> 'none'
      ) sources;
    when 'rules' then select count(*) into n from public.categorization_policies where workspace_id = p_workspace and is_active and rule_source = 'manual';
    when 'schedules' then select count(*) into n from public.statement_schedules where workspace_id = p_workspace and enabled;
    when 'templates' then select count(*) into n from public.import_templates where workspace_id = p_workspace;
    when 'email_recipients' then select count(*) into n from public.report_preferences where workspace_id = p_workspace and email_enabled;
    else raise exception 'unknown plan limit kind %', p_kind using errcode = '22023';
  end case;
  return n;
end $$;

create or replace function public.check_plan_limit(p_workspace uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare tier text; cap integer;
begin
  if not public.four_plan_enabled() and (auth.uid() is null or not (select enforce from public.plan_enforcement_controls)) then return; end if;
  perform 1 from public.workspace_plans where workspace_id = p_workspace for update;
  tier := coalesce(public.workspace_effective_plan(p_workspace),'free');
  cap := public.workspace_plan_limit(p_workspace,p_kind);
  if cap is not null and public.plan_limit_used(p_workspace,p_kind) >= cap then
    raise exception 'plan_limit_reached:%', p_kind using errcode='23514', hint=format('limit=%s;plan=%s',cap,tier);
  end if;
end $$;

create or replace function public.trg_plan_limit_wallets() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.is_active and new.archived_at is null and (tg_op = 'INSERT' or not(old.is_active and old.archived_at is null) or new.workspace_id <> old.workspace_id) then
    -- System capture setup can retain a newly discovered account as inactive.
    -- It never silently discards financial records or opens a second active wallet.
    if public.four_plan_enabled() and auth.uid() is null and tg_op = 'INSERT' then
      perform 1 from public.workspace_plans where workspace_id = new.workspace_id for update;
      if public.plan_limit_used(new.workspace_id,'wallets') >= public.workspace_plan_limit(new.workspace_id,'wallets') then
        new.is_active := false; new.is_primary := false; new.archived_at := now(); return new;
      end if;
    end if;
    perform public.check_plan_limit(new.workspace_id,'wallets');
  end if;
  return new;
end $$;

create or replace function public.trg_plan_limit_budgets() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.four_plan_enabled() and public.workspace_plan_limit(new.workspace_id,'budgets') = 0
      and (tg_op = 'INSERT' or new.workspace_id<>old.workspace_id or (new.status in ('draft','active') and new.status <> old.status)) then
    perform public.check_plan_limit(new.workspace_id,'budgets');
  elsif new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active' or new.workspace_id<>old.workspace_id) then perform public.check_plan_limit(new.workspace_id,'budgets');
  end if;
  return new;
end $$;
create or replace function public.trg_plan_limit_goals() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.four_plan_enabled() and public.workspace_plan_limit(new.workspace_id,'goals') = 0 and tg_op = 'INSERT' then
    perform public.check_plan_limit(new.workspace_id,'goals');
  elsif new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active' or new.workspace_id<>old.workspace_id) then perform public.check_plan_limit(new.workspace_id,'goals');
  end if;
  return new;
end $$;

-- Existing membership trigger needs the new control as well as the legacy one.
create or replace function public.trg_business_member_limit() returns trigger language plpgsql security definer set search_path = '' as $$
declare cap integer; used integer; tier text;
begin
  if not public.four_plan_enabled() and (auth.uid() is null or not (select enforce from public.plan_enforcement_controls)) then return new; end if;
  if tg_table_name = 'workspace_invites' then
    if new.status <> 'pending' or new.expires_at <= now() then return new; end if;
    if tg_op='UPDATE' and old.status='pending' and old.workspace_id=new.workspace_id and old.expires_at>now() then return new; end if;
  else
    if new.status <> 'active' then return new; end if;
    if tg_op='UPDATE' and old.status='active' and old.workspace_id=new.workspace_id then return new; end if;
  end if;
  perform 1 from public.workspace_plans where workspace_id=new.workspace_id for update;
  cap:=public.workspace_plan_limit(new.workspace_id,'members');
  if cap is null then return new; end if;
  if tg_table_name='workspace_invites' then used:=public.plan_limit_used(new.workspace_id,'members',new.id);
  else select count(*) into used from public.workspace_memberships where workspace_id=new.workspace_id and status='active'; end if;
  if used>=cap then
    tier:=coalesce(public.workspace_effective_plan(new.workspace_id),'free');
    raise exception 'plan_limit_reached:members' using errcode='23514', hint=format('limit=%s;plan=%s',cap,tier);
  end if;
  return new;
end $$;

-- Configuration rows are guarded on their normal DB mutation paths, including service writes.
create function public.pricing_check_config() returns trigger language plpgsql security definer set search_path = '' as $$
declare kind text; ws uuid; active boolean; previously boolean := false;
begin
  if not public.four_plan_enabled() then return new; end if;
  case tg_table_name
    when 'categorization_policies' then kind:='rules'; ws:=new.workspace_id; active:=new.is_active and new.rule_source='manual'; if tg_op='UPDATE' then previously:=old.is_active and old.rule_source='manual' and old.workspace_id=ws; end if;
    when 'statement_schedules' then kind:='schedules'; ws:=new.workspace_id; active:=new.enabled; if tg_op='UPDATE' then previously:=old.enabled and old.workspace_id=ws; end if;
      if active and public.workspace_effective_plan(ws)='personal_plus' and new.cadence <> 'monthly' then raise exception 'plan_feature_unavailable:statement_cadence' using errcode='23514'; end if;
    when 'import_templates' then kind:='templates'; ws:=new.workspace_id; active:=true; if tg_op='UPDATE' then previously:=old.workspace_id=ws; end if;
    when 'report_preferences' then kind:='email_recipients'; ws:=new.workspace_id; active:=new.email_enabled; if tg_op='UPDATE' then previously:=old.email_enabled and old.workspace_id=ws; end if;
      if active and not exists(select 1 from auth.users where id=new.user_id and email_confirmed_at is not null and lower(email)=lower(new.delivery_email)) then raise exception 'report_email_must_be_verified' using errcode='23514'; end if;
      if new.include_ai_analysis and public.workspace_effective_plan(ws) <> 'household' then new.include_ai_analysis:=false; end if;
    when 'ingestion_connections' then kind:='sources'; ws:=new.workspace_id; active:=new.status='active'; if tg_op='UPDATE' then previously:=old.status='active' and old.workspace_id=ws and old.account_id=new.account_id; end if;
      -- A second device that relays an existing account isn't a second source.
      if active and exists(select 1 from public.ingestion_connections where workspace_id=ws and account_id=new.account_id and status='active' and id<>new.id) then previously:=true; end if;
    when 'connector_installations' then kind:='sources'; ws:=new.home_workspace_id; active:=new.status not in ('paused','revoked') and new.legacy_ingestion_connection_id is null and new.auth_mode <> 'none';
      if tg_op='UPDATE' then previously:=old.status not in ('paused','revoked') and old.legacy_ingestion_connection_id is null and old.auth_mode <> 'none' and old.home_workspace_id=ws; end if;
    else raise exception 'unknown pricing configuration';
  end case;
  if active and not previously then
    -- Serialize before checking an INSERT's conflict identity. Postgres runs BEFORE INSERT
    -- triggers even when an upsert ultimately edits an existing row at its plan ceiling.
    perform 1 from public.workspace_plans where workspace_id=ws for update;
    if tg_op='INSERT' then
      case tg_table_name
        when 'categorization_policies' then select exists(select 1 from public.categorization_policies r where r.workspace_id=ws and r.id=new.id and r.is_active and r.rule_source='manual') into previously;
        when 'statement_schedules' then select exists(select 1 from public.statement_schedules r where r.workspace_id=ws and r.id=new.id and r.enabled) into previously;
        when 'import_templates' then select exists(select 1 from public.import_templates r where r.workspace_id=ws and (r.id=new.id or r.name=new.name)) into previously;
        when 'report_preferences' then select exists(select 1 from public.report_preferences r where r.workspace_id=ws and r.user_id=new.user_id and r.email_enabled) into previously;
        when 'ingestion_connections' then select exists(select 1 from public.ingestion_connections r where r.workspace_id=ws and r.account_id=new.account_id and r.status='active') into previously;
        when 'connector_installations' then select exists(select 1 from public.connector_installations r where r.home_workspace_id=ws and r.id=new.id and r.status not in ('paused','revoked') and r.legacy_ingestion_connection_id is null and r.auth_mode<>'none') into previously;
      end case;
    end if;
    if not previously then perform public.check_plan_limit(ws,kind); end if;
  end if;
  return new;
end $$;
revoke all on function public.pricing_check_config() from public,anon,authenticated;
create trigger pricing_count_rules before insert or update on public.categorization_policies for each row execute function public.pricing_check_config();
create trigger pricing_count_schedules before insert or update on public.statement_schedules for each row execute function public.pricing_check_config();
create trigger pricing_count_templates before insert or update on public.import_templates for each row execute function public.pricing_check_config();
create trigger pricing_count_recipients before insert or update on public.report_preferences for each row execute function public.pricing_check_config();
create trigger pricing_count_ingestion before insert or update on public.ingestion_connections for each row execute function public.pricing_check_config();
create trigger pricing_count_connectors before insert or update on public.connector_installations for each row execute function public.pricing_check_config();

-- Reconcile strict Free active allowances. Historical transactions and records stay in place.
create function public.pricing_reconcile_free_space(p_workspace uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.four_plan_enabled() then return; end if;
  perform 1 from public.workspace_plans where workspace_id=p_workspace for update;
  if coalesce(public.workspace_effective_plan(p_workspace),'free') <> 'free' then return; end if;
  update public.accounts set is_active=false,is_primary=false,archived_at=coalesce(archived_at,now())
    where workspace_id=p_workspace and is_active and archived_at is null and id<> (
      select id from public.accounts where workspace_id=p_workspace and is_active and archived_at is null order by is_primary desc,created_at,id limit 1
    );
  update public.budgets set status='archived' where workspace_id=p_workspace and status in ('active','draft');
  update public.financial_goals set status='archived' where workspace_id=p_workspace and status='active';
end $$;
create function public.pricing_reconcile_free_spaces() returns integer language plpgsql security definer set search_path = '' as $$
declare ws uuid; n integer:=0;
begin
  if not public.four_plan_enabled() then return 0; end if;
  for ws in select workspace_id from public.workspace_plans where public.workspace_effective_plan(workspace_id)='free' loop
    perform public.pricing_reconcile_free_space(ws); n:=n+1;
  end loop;
  return n;
end $$;
create function public.pricing_reconcile_trigger() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='plan_enforcement_controls' then if new.four_plan_enabled and not old.four_plan_enabled then perform public.pricing_reconcile_free_spaces(); end if;
  elsif tg_op='DELETE' then perform public.pricing_reconcile_free_space(old.workspace_id);
  else perform public.pricing_reconcile_free_space(new.workspace_id); end if;
  return null;
end $$;
revoke all on function public.pricing_reconcile_free_space(uuid), public.pricing_reconcile_free_spaces(), public.pricing_reconcile_trigger() from public,anon,authenticated;
grant execute on function public.pricing_reconcile_free_spaces() to service_role;
create trigger pricing_activate_free after update of four_plan_enabled on public.plan_enforcement_controls for each row execute function public.pricing_reconcile_trigger();
create trigger pricing_free_plan_change after update of plan on public.workspace_plans for each row execute function public.pricing_reconcile_trigger();
create trigger pricing_free_grant_change after update or delete on public.platform_access_grants for each row execute function public.pricing_reconcile_trigger();
create trigger pricing_free_reward_change after update or delete on public.referral_rewards for each row execute function public.pricing_reconcile_trigger();

-- Credits: append-only keyed operations; reservations and completion serialize on the Space row.
create table public.pricing_credit_operations (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null check (kind in ('reports','statements','ai','packs','extractions','accountant')),
  operation_key text not null check(length(operation_key) between 1 and 200),
  cycle_start timestamptz not null,
  cycle_end timestamptz not null,
  cost integer not null check(cost between 1 and 2),
  is_trial boolean not null default false,
  status text not null check(status in ('reserved','committed','released')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(workspace_id,kind,operation_key)
);
create index pricing_credit_cycle_idx on public.pricing_credit_operations(workspace_id,kind,cycle_start,status);
alter table public.pricing_credit_operations enable row level security;
select public.enforce_session_assurance_on('public.pricing_credit_operations');
revoke all on public.pricing_credit_operations from public,anon,authenticated;
grant select on public.pricing_credit_operations to service_role;

-- UTC calendar anniversary, including February and 31-day anchors. Use verified subscription
-- history, not an untrusted checkout intent. Grants without a paid subscription use UTC months.
create function public.pricing_credit_cycle(p_workspace uuid) returns table(cycle_start timestamptz,cycle_end timestamptz,trial boolean)
language plpgsql stable security definer set search_path = '' as $$
declare anchor timestamp; cur timestamp; m timestamp; a integer; start_at timestamp; end_at timestamp; trial_end timestamptz; conversion timestamptz; sub record;
begin
  cur:=now() at time zone 'UTC'; m:=date_trunc('month',cur);
  select trial_ends_at into trial_end from public.workspace_plans where workspace_id=p_workspace;
  if trial_end>now() and public.workspace_effective_plan(p_workspace) in ('personal_plus','household') then return query select trial_end-interval '7 days',trial_end,true; return; end if;
  select s.id,s.provider,s.provider_subscription_id,s.environment,s.period_end,p.billing_interval into sub from public.verified_subscriptions s
    join public.subscription_products p on p.id=s.product_id where s.workspace_id=p_workspace and s.status in ('active','cancelled','past_due') and s.period_end>now() order by s.updated_at desc limit 1;
  if found then
    select min(t.period_start) into conversion from public.billing_transactions t join public.subscription_trial_history h on h.subscription_id=sub.id
      where t.provider=sub.provider and t.original_transaction_id=sub.provider_subscription_id and t.environment=sub.environment
        and t.kind in ('renewal','purchase','product_changed') and t.period_start>=h.started_at+interval '6 days';
    select min(period_start) at time zone 'UTC' into anchor from public.billing_transactions where provider=sub.provider and original_transaction_id=sub.provider_subscription_id and environment=sub.environment and period_start is not null;
    if conversion is not null then anchor:=conversion at time zone 'UTC'; end if;
    if anchor is null then anchor:=(sub.period_end at time zone 'UTC') - case when sub.billing_interval='yearly' then interval '1 year' else interval '1 month' end; end if;
  end if;
  -- Continue an already-issued cycle across upgrades or grants. A verified trial conversion starts paid credits fresh.
  return query select distinct o.cycle_start,o.cycle_end,false from public.pricing_credit_operations o
    where o.workspace_id=p_workspace and not o.is_trial and o.cycle_start<=now() and o.cycle_end>now()
      and (conversion is null or o.cycle_start>=date_trunc('day',conversion,'UTC')) order by o.cycle_end limit 1;
  if found then return; end if;
  a:=coalesce(extract(day from anchor)::integer,1);
  start_at:=m+make_interval(days=>least(a,extract(day from m+interval '1 month - 1 day')::integer)-1);
  if start_at>cur then m:=m-interval '1 month'; start_at:=m+make_interval(days=>least(a,extract(day from m+interval '1 month - 1 day')::integer)-1); end if;
  m:=m+interval '1 month'; end_at:=m+make_interval(days=>least(a,extract(day from m+interval '1 month - 1 day')::integer)-1);
  return query select start_at at time zone 'UTC',end_at at time zone 'UTC',false;
end $$;

create function public.pricing_credit_cap(p_workspace uuid,p_kind text,p_trial boolean) returns integer language sql stable security definer set search_path='' as $$
  select coalesce(((case when p_trial then trial_credits else credits end)->>p_kind)::integer,0)
    from public.pricing_plan_policy where plan=coalesce(public.workspace_effective_plan(p_workspace),'free');
$$;
create function public.pricing_reserve_credit(p_workspace uuid,p_kind text,p_key text,p_cost integer default 1) returns text
language plpgsql security definer set search_path='' as $$
declare cycle record; cap integer; used integer; prior public.pricing_credit_operations;
begin
  if not public.four_plan_enabled() then return 'disabled'; end if;
  if p_kind not in ('reports','statements','ai','packs','extractions','accountant') or p_cost not between 1 and 2 or (p_cost=2 and p_kind<>'statements') then raise exception 'invalid_credit_request'; end if;
  perform 1 from public.workspace_plans where workspace_id=p_workspace for update;
  if not found then return 'exhausted'; end if;
  select * into cycle from public.pricing_credit_cycle(p_workspace);
  cap:=public.pricing_credit_cap(p_workspace,p_kind,cycle.trial);
  select * into prior from public.pricing_credit_operations where workspace_id=p_workspace and kind=p_kind and operation_key=p_key;
  if found and prior.status='committed' then return prior.status; end if;
  if found and prior.status='reserved' then
    if p_kind in ('reports','ai','extractions') and prior.updated_at < now()-interval '15 minutes' then
      update public.pricing_credit_operations set status='released',updated_at=now() where workspace_id=p_workspace and kind=p_kind and operation_key=p_key;
    else return prior.status; end if;
  end if;
  select coalesce(sum(cost),0) into used from public.pricing_credit_operations where workspace_id=p_workspace and kind=p_kind and cycle_start=cycle.cycle_start and is_trial=cycle.trial and status in ('reserved','committed');
  if used+p_cost>cap then return 'exhausted'; end if;
  insert into public.pricing_credit_operations(workspace_id,kind,operation_key,cycle_start,cycle_end,cost,is_trial,status)
    values(p_workspace,p_kind,p_key,cycle.cycle_start,cycle.cycle_end,p_cost,cycle.trial,'reserved') on conflict(workspace_id,kind,operation_key) do update set cycle_start=excluded.cycle_start,cycle_end=excluded.cycle_end,cost=excluded.cost,is_trial=excluded.is_trial,status='reserved',updated_at=now();
  return 'acquired';
end $$;
create function public.pricing_finish_credit(p_workspace uuid,p_kind text,p_key text,p_commit boolean) returns void language sql security definer set search_path='' as $$
  update public.pricing_credit_operations set status=case when p_commit then 'committed' else 'released' end,updated_at=now()
    where workspace_id=p_workspace and kind=p_kind and operation_key=p_key and status='reserved';
$$;
revoke all on function public.pricing_credit_cycle(uuid),public.pricing_credit_cap(uuid,text,boolean),public.pricing_reserve_credit(uuid,text,text,integer),public.pricing_finish_credit(uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.pricing_reserve_credit(uuid,text,text,integer),public.pricing_finish_credit(uuid,text,text,boolean) to service_role;

-- Credits attach to the durable record, so a successful artifact remains charged after deletion.
-- Failed/cancelled unfinished jobs release the reservation. Report generation reserves early
-- under the same deterministic key before invoking external AI.
create function public.pricing_artifact_credit() returns trigger language plpgsql security definer set search_path='' as $$
declare kind text; key text; ws uuid; cost integer:=1; outcome text; state text;
begin
  if not public.four_plan_enabled() then return case when tg_op='DELETE' then old else new end; end if;
  if tg_op='DELETE' then ws:=old.workspace_id; state:=old.status; else ws:=new.workspace_id; state:=new.status; end if;
  case tg_table_name
    when 'report_runs' then kind:='reports'; key:=new.user_id::text||':'||extract(epoch from new.period_start)::bigint::text;
    when 'statements' then kind:='statements'; if tg_op='DELETE' then key:=old.id::text; else key:=new.id::text; if new.statement_type='detailed' or cardinality(new.account_ids)<>1 then cost:=2; end if; end if;
    when 'statement_packs' then kind:='packs'; if tg_op='DELETE' then key:=old.id::text; else key:=new.id::text; end if;
    when 'accountant_packages' then kind:='accountant'; if tg_op='DELETE' then key:=old.id::text; else key:=new.id::text; end if;
  end case;
  if tg_op='INSERT' then
    outcome:=public.pricing_reserve_credit(ws,kind,key,cost);
    if outcome='exhausted' or outcome='committed' then raise exception 'credits_exhausted:%',kind using errcode='23514'; end if;
    if state in ('ready','generated') then perform public.pricing_finish_credit(ws,kind,key,true); end if;
    if tg_table_name='report_runs' then
      if new.ai_payload is not null then
        outcome:=public.pricing_reserve_credit(ws,'ai',key,1);
        if outcome='exhausted' or outcome='committed' then raise exception 'credits_exhausted:ai' using errcode='23514'; end if;
        perform public.pricing_finish_credit(ws,'ai',key,true);
      end if;
    end if;
  elsif tg_op='UPDATE' then
    if state in ('ready','generating','building','queued','preparing') and old.status='failed' then
      outcome:=public.pricing_reserve_credit(ws,kind,key,cost);
      if outcome='exhausted' then raise exception 'credits_exhausted:%',kind using errcode='23514'; end if;
    end if;
    if state='ready' and old.status<>'ready' then
      outcome:=public.pricing_reserve_credit(ws,kind,key,cost);
      if outcome='exhausted' then raise exception 'credits_exhausted:%',kind using errcode='23514'; end if;
      perform public.pricing_finish_credit(ws,kind,key,true);
    elsif state='failed' and old.status<>'failed' then perform public.pricing_finish_credit(ws,kind,key,false); end if;
  else
    if state not in ('ready','generated','delivered','delivery_failed') then perform public.pricing_finish_credit(ws,kind,key,false); end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end $$;
revoke all on function public.pricing_artifact_credit() from public,anon,authenticated;
create trigger pricing_reports_credit before insert on public.report_runs for each row execute function public.pricing_artifact_credit();
create trigger pricing_statements_credit before insert or update of status or delete on public.statements for each row execute function public.pricing_artifact_credit();
create trigger pricing_packs_credit before insert or update of status or delete on public.statement_packs for each row execute function public.pricing_artifact_credit();
create trigger pricing_accountant_credit before insert or update of status or delete on public.accountant_packages for each row execute function public.pricing_artifact_credit();

create function public.pricing_credit_status(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cycle record; tier text; bucket record; used integer; cap integer; balances jsonb:='{}';
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace) then raise exception 'not_authorized' using errcode='42501'; end if;
  tier:=coalesce(public.workspace_effective_plan(p_workspace),'free'); select * into cycle from public.pricing_credit_cycle(p_workspace);
  for bucket in select jsonb_object_keys(credits) as kind from public.pricing_plan_policy where plan=tier loop
    cap:=public.pricing_credit_cap(p_workspace,bucket.kind,cycle.trial);
    select coalesce(sum(cost),0) into used from public.pricing_credit_operations where workspace_id=p_workspace and kind=bucket.kind and cycle_start=cycle.cycle_start and is_trial=cycle.trial and status in ('reserved','committed');
    balances:=balances||jsonb_build_object(bucket.kind,jsonb_build_object('limit',cap,'used',used,'remaining',greatest(0,cap-used)));
  end loop;
  return jsonb_build_object('plan',tier,'enforced',public.four_plan_enabled(),'refresh_at',cycle.cycle_end,'credits',balances);
end $$;
revoke all on function public.pricing_credit_status(uuid) from public,anon;
grant execute on function public.pricing_credit_status(uuid) to authenticated;

-- Existing status RPC gains the new model flag and configuration allowance counts.
create or replace function public.plan_limit_status(p_workspace_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare tier text; key text; cap integer; used integer; limits jsonb:='{}';
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace_id) then raise exception 'plan_limit_status: not a member of this workspace' using errcode='42501'; end if;
  tier:=coalesce(public.workspace_effective_plan(p_workspace_id),'free');
  for key in select distinct k from (select jsonb_object_keys(counts) k from public.pricing_plan_policy where public.four_plan_enabled() and plan=tier union all select kind from public.plan_limit_rules where not public.four_plan_enabled()) q loop
    cap:=public.workspace_plan_limit(p_workspace_id,key); if cap is null then continue; end if;
    used:=public.plan_limit_used(p_workspace_id,key);
    limits:=limits||jsonb_build_object(key,jsonb_build_object('limit',cap,'used',used,'over',used>cap,'can_create',used<cap));
  end loop;
  return jsonb_build_object('plan',tier,'enforced',public.four_plan_enabled() or (select enforce from public.plan_enforcement_controls),'four_plan_enabled',public.four_plan_enabled(),'limits',limits);
end $$;

create or replace function public.get_space_plan(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.workspace_plans; g record;
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace) then raise exception 'not_authorized' using errcode='42501'; end if;
  select * into p from public.workspace_plans where workspace_id=p_workspace;
  select f.plan,f.expires_at,f.source into g from public.workspace_free_access(p_workspace) f order by public.plan_rank(f.plan) desc,f.expires_at desc nulls first limit 1;
  return jsonb_build_object('plan',coalesce(public.workspace_effective_plan(p_workspace),'free'),'stored_plan',coalesce(p.plan,'free'),'trial_ends_at',p.trial_ends_at,'granted_plan',g.plan,'grant_expires_at',g.expires_at,'grant_source',g.source,'four_plan_enabled',public.four_plan_enabled());
end $$;

create function public.pricing_report_schedule_allowed(p_workspace uuid,p_local_date date) returns boolean language sql stable security definer set search_path='' as $$
  select not public.four_plan_enabled() or case coalesce(public.workspace_effective_plan(p_workspace),'free')
    when 'free' then false when 'personal_plus' then extract(isodow from p_local_date)=7 else true end;
$$;
revoke all on function public.pricing_report_schedule_allowed(uuid,date) from public,anon,authenticated;
grant execute on function public.pricing_report_schedule_allowed(uuid,date) to service_role;

create function public.pricing_bill_document_gate() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if public.four_plan_enabled() and coalesce(public.workspace_effective_plan(new.workspace_id),'free') not in ('household','business') then
    raise exception 'plan_feature_unavailable:bill_documents' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function public.pricing_bill_document_gate() from public,anon,authenticated;
create trigger pricing_bill_document_create before insert on public.bill_documents for each row execute function public.pricing_bill_document_gate();

-- New purchases are monthly/yearly. Existing weekly product IDs remain valid for restores.
create function public.pricing_intent_gate() returns trigger language plpgsql security definer set search_path='' as $$
declare plan_code text; billing_interval text; space_kind text;
begin
  if not public.four_plan_enabled() then return new; end if;
  select p.plan_code,p.billing_interval,w.kind into plan_code,billing_interval,space_kind from public.subscription_products p cross join public.workspaces w where p.id=new.product_id and w.id=new.workspace_id;
  if billing_interval='weekly' then raise exception 'plan_product_unavailable' using errcode='23514'; end if;
  if (plan_code='business' and space_kind<>'organization') or (plan_code='vip' and space_kind='organization') then
    raise exception 'plan_space_type_unavailable' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function public.pricing_intent_gate() from public,anon,authenticated;
create trigger pricing_new_purchase_interval before insert on public.subscription_purchase_intents for each row execute function public.pricing_intent_gate();

create function public.pricing_statement_schedule_allowed(p_schedule uuid) returns boolean language sql stable security definer set search_path='' as $$
  select not public.four_plan_enabled() or exists (
    select 1 from public.statement_schedules s where s.id=p_schedule and s.enabled
      and (public.workspace_effective_plan(s.workspace_id)<>'personal_plus' or s.cadence='monthly')
      and (select count(*) from public.statement_schedules x where x.workspace_id=s.workspace_id and x.enabled and (x.created_at,x.id)<=(s.created_at,s.id)) <= public.workspace_plan_limit(s.workspace_id,'schedules')
  );
$$;
create function public.pricing_report_email_allowed(p_preference uuid) returns boolean language sql stable security definer set search_path='' as $$
  select not public.four_plan_enabled() or exists (
    select 1 from public.report_preferences p join auth.users u on u.id=p.user_id
      where p.id=p_preference and p.email_enabled and u.email_confirmed_at is not null and lower(p.delivery_email)=lower(u.email)
      and (select count(*) from public.report_preferences x where x.workspace_id=p.workspace_id and x.email_enabled and (x.created_at,x.id)<=(p.created_at,p.id)) <= public.workspace_plan_limit(p.workspace_id,'email_recipients')
  );
$$;
revoke all on function public.pricing_statement_schedule_allowed(uuid),public.pricing_report_email_allowed(uuid) from public,anon,authenticated;
grant execute on function public.pricing_statement_schedule_allowed(uuid),public.pricing_report_email_allowed(uuid) to service_role;

create function public.pricing_business_operation_gate() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if public.four_plan_enabled() and coalesce(public.workspace_effective_plan(new.workspace_id),'free')<>'business' then
    raise exception 'plan_feature_unavailable:business_operations' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function public.pricing_business_operation_gate() from public,anon,authenticated;
create trigger pricing_supplier_create before insert on public.suppliers for each row execute function public.pricing_business_operation_gate();
create trigger pricing_business_post before insert on public.bills for each row execute function public.pricing_business_operation_gate();
create trigger pricing_business_comment before insert on public.bill_comments for each row execute function public.pricing_business_operation_gate();

-- The console exposes only coarse usage amounts; no ledger content or operation keys.
create function public.console_pricing_usage() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform public.console_assert('view_billing');
  return jsonb_build_object('enforced',public.four_plan_enabled(),'usage',(
    select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (
      select kind,status,sum(cost) as credits,count(distinct workspace_id) as spaces
      from public.pricing_credit_operations where cycle_start<=now() and cycle_end>now() group by kind,status order by kind,status
    ) t));
end $$;
revoke all on function public.console_pricing_usage() from public,anon;
grant execute on function public.console_pricing_usage() to authenticated;

-- Retain the existing billing expiry semantics and also reconcile time-expired grants.
create or replace function public.expire_verified_subscriptions() returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare sub public.verified_subscriptions; candidate record; changed integer:=0;
begin
  for candidate in select s.id,s.workspace_id,s.provider from public.verified_subscriptions s join public.subscription_provider_controls c on c.provider=s.provider
    where c.enabled and c.reconcile_entitlements and s.status in ('active','trialing','cancelled','past_due') and s.period_end<=now()
    order by s.workspace_id loop
    begin
      perform 1 from public.workspace_plans where workspace_id=candidate.workspace_id for update;
      select * into sub from public.verified_subscriptions where id=candidate.id
        and status in ('active','trialing','cancelled','past_due') and period_end<=now() for update;
      if not found then continue; end if;
      update public.verified_subscriptions set status='expired',updated_at=now() where id=sub.id;
      update public.workspace_plans set plan='free',assigned_by='billing',trial_ends_at=null
        where workspace_id=sub.workspace_id and assigned_by='billing'
          and not exists(select 1 from public.verified_subscriptions o where o.workspace_id=sub.workspace_id and o.id<>sub.id
            and o.environment='production' and o.status in ('trialing','active','cancelled') and o.period_end>now());
      insert into public.billing_audit_log(provider,original_transaction_id,action,detail)
        values(sub.provider,sub.provider_subscription_id,'expiry:expired',jsonb_build_object('previous_status',sub.status,'environment',sub.environment));
      changed:=changed+1;
    exception when others then
      insert into public.billing_audit_log(provider,original_transaction_id,action,detail)
        values(candidate.provider,null,'expiry:failed',jsonb_build_object('subscription_id',candidate.id,'sqlstate',sqlstate,'needs_review',true));
    end;
  end loop;
  perform public.pricing_reconcile_free_spaces();
  return changed;
end $$;

-- Charge successful bill extraction in the same transaction that makes its facts usable.
create function public.pricing_bill_extraction_finish() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if public.four_plan_enabled() then
    if old.status='extracting' and new.status='validating' then perform public.pricing_finish_credit(new.workspace_id,'extractions',new.id::text,true);
    elsif new.status='processing_failed' then perform public.pricing_finish_credit(new.workspace_id,'extractions',new.id::text,false); end if;
  end if;
  return new;
end $$;
revoke all on function public.pricing_bill_extraction_finish() from public,anon,authenticated;
create trigger pricing_bill_extraction_status after update of status on public.bill_documents for each row execute function public.pricing_bill_extraction_finish();

-- Time-expired billing or trial rows cannot grant premium access between expiry ticks.
create or replace function public.workspace_effective_plan(p_workspace uuid) returns text language sql stable security definer set search_path='' as $$
  select t.plan from (
    select case when public.four_plan_enabled() and (
      (p.assigned_by='trial' and p.trial_ends_at<=now()) or
      (p.assigned_by='billing' and p.plan<>'free' and not exists(select 1 from public.verified_subscriptions v where v.workspace_id=p_workspace and v.status in ('trialing','active','cancelled','past_due') and v.period_end>now()))
    ) then 'free' else p.plan end as plan from public.workspace_plans p where p.workspace_id=p_workspace
    union all select plan from public.workspace_free_access(p_workspace)
  ) t order by public.plan_rank(t.plan) desc limit 1;
$$;

drop trigger plan_limit_budgets on public.budgets;
create trigger plan_limit_budgets before insert or update of status,workspace_id on public.budgets for each row execute function public.trg_plan_limit_budgets();
drop trigger plan_limit_goals on public.financial_goals;
create trigger plan_limit_goals before insert or update of status,workspace_id on public.financial_goals for each row execute function public.trg_plan_limit_goals();

-- New household allocations belong to Personal Plus. Existing shares can be paused/revoked,
-- and ordinary ledger corrections remain available for every plan.
create function public.pricing_new_source_share() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if public.four_plan_enabled() and new.status='active' and (tg_op='INSERT' or old.status<>'active' or (old.visibility_mode='share_transactions' and new.visibility_mode='share_account') or new.workspace_id<>old.workspace_id)
      and not exists(select 1 from public.workspaces w where w.id=new.workspace_id and ((w.kind='household' and public.workspace_effective_plan(w.id)='household') or (w.kind='organization' and public.workspace_effective_plan(w.id)='business'))) then
    raise exception 'plan_feature_unavailable:household_sharing' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function public.pricing_new_source_share() from public,anon,authenticated;
create trigger pricing_source_share before insert or update on public.source_space_links for each row execute function public.pricing_new_source_share();

create function public.pricing_business_post_gate() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if public.four_plan_enabled() and new.posted_at is distinct from old.posted_at and new.posted_at is not null
      and coalesce(public.workspace_effective_plan(new.workspace_id),'free') <> 'business' then
    raise exception 'plan_feature_unavailable:business_operations' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function public.pricing_business_post_gate() from public,anon,authenticated;
create trigger pricing_business_post_update before update of posted_at on public.bills for each row execute function public.pricing_business_post_gate();

-- Prevent one Space's exhausted queue from starving eligible work in other Spaces.
create function public.pricing_extraction_capped_spaces() returns uuid[] language sql stable security definer set search_path='' as $$
  select case when not public.four_plan_enabled() then '{}'::uuid[] else coalesce(array_agg(q.workspace_id),'{}'::uuid[]) end
  from (select distinct workspace_id from public.bill_documents where status='queued') q
  cross join lateral public.pricing_credit_cycle(q.workspace_id) c
  where public.pricing_credit_cap(q.workspace_id,'extractions',c.trial)<=coalesce((select sum(o.cost) from public.pricing_credit_operations o where o.workspace_id=q.workspace_id and o.kind='extractions' and o.cycle_start=c.cycle_start and o.is_trial=c.trial and o.status in ('reserved','committed')),0);
$$;
revoke all on function public.pricing_extraction_capped_spaces() from public,anon,authenticated;
grant execute on function public.pricing_extraction_capped_spaces() to service_role;

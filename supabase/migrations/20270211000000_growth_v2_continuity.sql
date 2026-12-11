-- Additive continuation of #394 and #400. No live control is enabled.
alter table public.onboarding_personalization
  add column selection jsonb,
  add column selection_source text not null default 'recommended'
    check (selection_source in ('explicit','marketing','recommended')),
  add column analytics_consent boolean not null default false,
  add column paywall_seen_at timestamptz;

-- Enforce the actual published vocabulary, including JSON scalar types.
create function public.validate_growth_answers(p_answers jsonb) returns void
language plpgsql set search_path = public, pg_temp as $$
declare k text; v jsonb; item jsonb; allowed text[];
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then raise exception 'invalid_answers' using errcode='22023'; end if;
  for k,v in select * from jsonb_each(p_answers) loop
    if k='intent' then
      if jsonb_typeof(v) <> 'string' or v #>> '{}' not in ('personal_finances','understand_spending','household','business','multiple_wallets','build_habits') then
        raise exception 'invalid_intent' using errcode='22023'; end if;
    else
      allowed := case k
        when 'challenges' then array['where_money_goes','momo_tracking','multiple_accounts','stay_in_budget','save_consistently','recurring_expenses','separate_business','shared_finances']
        when 'goals' then array['spend_intentionally','save_more','understand_patterns','organise_accounts','household_expenses','prepare_future','business_organisation']
        when 'habits' then array['momo_messages','bank_app','notes_spreadsheet','other_app','manual_records','no_tracking']
        when 'providers' then array['mtn_momo','airtel_money','bank','cash','other'] else null end;
      if allowed is null or jsonb_typeof(v) <> 'array' then raise exception 'invalid_answer_key' using errcode='22023'; end if;
      if jsonb_array_length(v)>12 then raise exception 'too_many_answers' using errcode='22023'; end if;
      for item in select * from jsonb_array_elements(v) loop
        if jsonb_typeof(item) <> 'string' or not ((item #>> '{}') = any(allowed)) then raise exception 'invalid_answer_value' using errcode='22023'; end if;
      end loop;
    end if;
  end loop;
end $$;
revoke all on function public.validate_growth_answers(jsonb) from public, anon, authenticated;

create function public.save_onboarding_growth(p_flow_version integer, p_answers jsonb, p_acquisition jsonb,
  p_selection jsonb, p_source text, p_expected_user uuid, p_consent boolean default false) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare uid uuid := auth.uid(); product text;
begin
  if uid is null then raise exception 'not_authenticated' using errcode='28000'; end if;
  if p_expected_user is distinct from uid then raise exception 'account_changed' using errcode='42501'; end if;
  perform public.validate_growth_answers(p_answers);
  if p_source is null or p_source not in ('explicit','marketing','recommended') then raise exception 'invalid_source' using errcode='22023'; end if;
  if p_selection is not null and p_selection <> 'null'::jsonb then
    if jsonb_typeof(p_selection) <> 'object' or p_selection - 'plan' - 'interval' <> '{}'::jsonb
      or jsonb_typeof(p_selection->'plan') is distinct from 'string'
      or jsonb_typeof(p_selection->'interval') is distinct from 'string' then raise exception 'invalid_selection' using errcode='22023'; end if;
    product := (p_selection->>'plan') || '_' || (p_selection->>'interval');
    if not exists(select 1 from public.subscription_products where id=product) then raise exception 'invalid_product' using errcode='22023'; end if;
  end if;
  perform public.save_onboarding_personalization(p_flow_version,p_answers,p_acquisition);
  update public.onboarding_personalization set selection=nullif(p_selection,'null'::jsonb),
    selection_source=p_source, analytics_consent=coalesce(p_consent,false) where user_id=uid;
  -- Reuse legacy setup's intent; never overwrite completed account setup.
  if p_answers ? 'intent' and exists(select 1 from public.profiles where id=uid and onboarding_step<>'completed') then
    perform public.set_onboarding_intent(case p_answers->>'intent' when 'household' then 'household' when 'business' then 'business' else 'personal' end);
  end if;
  if not coalesce(p_consent,false) then delete from public.growth_events where user_id=uid; end if;
end $$;
revoke all on function public.save_onboarding_growth(integer,jsonb,jsonb,jsonb,text,uuid,boolean) from public,anon;
grant execute on function public.save_onboarding_growth(integer,jsonb,jsonb,jsonb,text,uuid,boolean) to authenticated;

create function public.complete_growth_paywall(p_expected_user uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode='28000'; end if;
  if p_expected_user is distinct from auth.uid() then raise exception 'account_changed' using errcode='42501'; end if;
  update public.onboarding_personalization set paywall_seen_at=coalesce(paywall_seen_at,now()) where user_id=auth.uid();
end $$;
revoke all on function public.complete_growth_paywall(uuid) from public,anon;
grant execute on function public.complete_growth_paywall(uuid) to authenticated;

-- Consent-gated, first-party measurement. No arbitrary properties or anonymous identifiers.
create table public.growth_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id text not null check (event_id ~ '^[A-Za-z0-9_.:-]{1,100}$'),
  event text not null,
  flow_version integer not null check (flow_version between 1 and 1000),
  props jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  primary key(user_id,event_id)
);
create index growth_events_occurred on public.growth_events(occurred_at);
alter table public.growth_events enable row level security;
revoke all on public.growth_events from anon,authenticated;

create function public.record_growth_events(p_events jsonb, p_expected_user uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare e jsonb; k text; v jsonb; uid uuid:=auth.uid();
begin
  if uid is null then raise exception 'not_authenticated' using errcode='28000'; end if;
  if p_expected_user is distinct from uid then raise exception 'account_changed' using errcode='42501'; end if;
  -- Serialize collection with profile updates and consent withdrawal.
  perform 1 from public.onboarding_personalization where user_id=uid for update;
  if not exists(select 1 from public.onboarding_personalization where user_id=uid and analytics_consent) then return; end if;
  if jsonb_typeof(p_events) is distinct from 'array' then raise exception 'invalid_events' using errcode='22023'; end if;
  if jsonb_array_length(p_events)>50 then raise exception 'too_many_events' using errcode='22023'; end if;
  -- Bound abuse by authenticated callers; retries are idempotent.
  if (select count(*) from public.growth_events where user_id=uid and occurred_at>now()-interval '1 hour')>=500 then return; end if;
  for e in select * from jsonb_array_elements(p_events) loop
    if e->>'event' is null or e->>'event' not in ('app_opened','experiment_exposed','onboarding_started','onboarding_step_viewed','onboarding_step_completed','onboarding_step_skipped','onboarding_resumed','onboarding_completed','registration_started','registration_completed','verification_completed','recommendation_displayed','recommended_plan_selected','alternative_plan_selected','paywall_viewed','paywall_plan_selected','paywall_interval_selected','paywall_dismissed')
      or jsonb_typeof(e->'props') is distinct from 'object'
      or jsonb_typeof(e->'eventId') is distinct from 'string'
      or not (e->>'eventId' ~ '^[A-Za-z0-9_.:-]{1,100}$')
      or jsonb_typeof(e->'flow') is distinct from 'number' then raise exception 'invalid_event' using errcode='22023'; end if;
    for k,v in select * from jsonb_each(e->'props') loop
      if k not in ('step','plan','interval','context','platform','intent','source','experiment','variant','configuration') or jsonb_typeof(v) <> 'string'
        or not (v #>> '{}' ~ '^[a-z_][a-z0-9_]{0,39}$') then raise exception 'invalid_event_property' using errcode='22023'; end if;
    end loop;
    insert into public.growth_events(user_id,event_id,event,flow_version,props)
      values(uid,e->>'eventId',e->>'event',(e->>'flow')::integer,e->'props') on conflict do nothing;
  end loop;
end $$;
revoke all on function public.record_growth_events(jsonb,uuid) from public,anon;
grant execute on function public.record_growth_events(jsonb,uuid) to authenticated;

create function public.console_growth_overview() returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
begin
  perform public.console_assert('view_aggregate_metrics');
  return jsonb_build_object('window_days',30,'consented_profiles',
    (select count(*) from public.onboarding_personalization where analytics_consent),
    'events',(select coalesce(jsonb_agg(to_jsonb(s)),'[]') from (
      select event,count(*) as events,count(distinct user_id) as users from public.growth_events
      where occurred_at>=now()-interval '30 days' group by event order by event) s),
    'selection',(select coalesce(jsonb_agg(to_jsonb(s)),'[]') from (
      select selection->>'plan' as plan, selection->>'interval' as interval,count(*) as users
      from public.onboarding_personalization where analytics_consent and selection is not null group by 1,2) s));
end $$;
revoke all on function public.console_growth_overview() from public,anon;
grant execute on function public.console_growth_overview() to authenticated;

-- The legacy three-argument writer gets the same vocabulary checks as the new writer.
create function public.trg_growth_validate() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin perform public.validate_growth_answers(new.answers); return new; end $$;
revoke all on function public.trg_growth_validate() from public,anon,authenticated;
create trigger growth_answers_valid before insert or update of answers on public.onboarding_personalization
  for each row execute function public.trg_growth_validate();

-- Approved Business allowance includes the owner. Both pending invites and active members
-- are guarded; accepting an invite rechecks active capacity under the same row lock.
alter table public.plan_limit_rules drop constraint plan_limit_rules_kind_check;
alter table public.plan_limit_rules add constraint plan_limit_rules_kind_check
  check(kind in ('wallets','budgets','goals','members'));
insert into public.plan_limit_rules(plan,kind,max_count) values('business','members',3);

create function public.trg_business_member_limit() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare tier text; cap integer; used integer;
begin
  if auth.uid() is null or not (select enforce from public.plan_enforcement_controls) then return new; end if;
  if tg_table_name='workspace_invites' then
    if new.status <> 'pending' or new.expires_at<=now() then return new; end if;
    if tg_op='UPDATE' and old.status='pending' and old.workspace_id=new.workspace_id and old.expires_at>now() then return new; end if;
  else
    if new.status <> 'active' then return new; end if;
    if tg_op='UPDATE' and old.status='active' and old.workspace_id=new.workspace_id then return new; end if;
  end if;
  select plan into tier from public.workspace_plans where workspace_id=new.workspace_id for update;
  select max_count into cap from public.plan_limit_rules where plan=tier and kind='members';
  if cap is null then return new; end if;
  select count(*) into used from public.workspace_memberships where workspace_id=new.workspace_id and status='active';
  if tg_table_name='workspace_invites' then
    used := used + (select count(*) from public.workspace_invites where workspace_id=new.workspace_id and status='pending' and expires_at>now() and id<>new.id);
  end if;
  if used>=cap then raise exception 'plan_limit_reached:members' using errcode='23514',detail='Business allows three people, including the owner. Existing members remain available.'; end if;
  return new;
end $$;
revoke all on function public.trg_business_member_limit() from public,anon,authenticated;
create trigger business_members_limit before insert or update on public.workspace_memberships
  for each row execute function public.trg_business_member_limit();
create trigger business_invites_limit before insert or update on public.workspace_invites
  for each row execute function public.trg_business_member_limit();

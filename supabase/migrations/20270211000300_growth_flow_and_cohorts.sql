-- Reuse the same immutable draft/approval/activation boundary for optional question order.
-- Required identity, intent, verification and paywall stages cannot be removed or reordered.
alter table public.growth_presentations add column question_order text[] not null
  default array['challenges','goals','habits','providers']
  check(cardinality(question_order)=4 and question_order @> array['challenges','goals','habits','providers']
    and question_order <@ array['challenges','goals','habits','providers']);
grant select on public.growth_presentations to service_role;

create function public.console_create_growth_flow(p_name text,p_percent integer,p_order text[]) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare result uuid; r text;
begin
  r:=public.console_assert('manage_growth_presentation');
  if p_order is null or cardinality(p_order)<>4 or not (p_order @> array['challenges','goals','habits','providers'])
    or not (p_order <@ array['challenges','goals','habits','providers']) then raise exception 'invalid_question_order' using errcode='22023'; end if;
  result:=public.console_create_growth_presentation(p_name,p_percent);
  update public.growth_presentations set question_order=p_order where id=result;
  perform public.console_audit_internal(r,'growth.flow.drafted','growth_presentation',result::text,'success',jsonb_build_object('question_order',p_order));
  return result;
end $$;
revoke all on function public.console_create_growth_flow(text,integer,text[]) from public,anon;
grant execute on function public.console_create_growth_flow(text,integer,text[]) to authenticated;

create or replace function public.console_growth_presentations() returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
begin
  perform public.console_assert('view_aggregate_metrics');
  return (select coalesce(jsonb_agg(to_jsonb(s)),'[]') from
    (select id,name,treatment_percent,question_order,status,created_at from public.growth_presentations order by created_at desc) s);
end $$;

-- First measured start defines a consenting cohort. Results never infer purchases.
-- Seven-day completion and D1/D7/D30 app-open retention use only mature denominators.
create function public.console_growth_cohorts() returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
declare result jsonb;
begin
  perform public.console_assert('view_aggregate_metrics');
  with starts as (
    select user_id,min(occurred_at) as started from public.growth_events where event='onboarding_started' group by user_id
  ), cohorts as (
    select s.*,exists(select 1 from public.growth_events e where e.user_id=s.user_id and e.event='onboarding_completed' and e.occurred_at between s.started and s.started+interval '7 days') as completed,
      exists(select 1 from public.growth_events e where e.user_id=s.user_id and e.event='paywall_viewed' and e.occurred_at between s.started and s.started+interval '7 days') as paywall
    from starts s where started>=now()-interval '90 days'
  )
  select jsonb_build_object('observation_days',90,'completion_window_days',7,
    'mature_completion_users',count(*) filter(where started<=now()-interval '7 days'),
    'completed_users',count(*) filter(where started<=now()-interval '7 days' and completed),
    'paywall_users',count(*) filter(where started<=now()-interval '7 days' and paywall),
    'retention',coalesce((select jsonb_agg(to_jsonb(r)) from (
      select d.day,count(c.user_id) filter(where c.started<=now()-make_interval(days=>d.day+1)) as eligible,
        count(c.user_id) filter(where c.started<=now()-make_interval(days=>d.day+1) and exists(select 1 from public.growth_events e
          where e.user_id=c.user_id and e.event='app_opened' and e.occurred_at>=c.started+make_interval(days=>d.day)
            and e.occurred_at<c.started+make_interval(days=>d.day+1))) as returned
      from (values(1),(7),(30)) d(day) left join cohorts c on true group by d.day order by d.day) r),'[]')) into result from cohorts;
  return result;
end $$;
revoke all on function public.console_growth_cohorts() from public,anon;
grant execute on function public.console_growth_cohorts() to authenticated;

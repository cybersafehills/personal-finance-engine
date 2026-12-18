-- Onboarding answers: at most three challenges, goals and habits are kept, and an aggregate
-- view of what people say for the owner's console.
--
-- 1. Three answers, kept quietly. trim_growth_answers(answers) keeps the first three (in the
--    order sent) of challenges, goals and habits; anything else is returned as it came.
--    trg_growth_validate, the BEFORE INSERT OR UPDATE OF answers trigger on
--    onboarding_personalization (20270211000000), is replaced with the same name and
--    attributes: it now trims, then validates as before. Both writers pass through it
--    (save_onboarding_growth reaches the row through save_onboarding_personalization), so an
--    older app build that sends four or more is saved with its first three, never refused.
--    validate_growth_answers keeps its 20270211000000 body, re-issued here unchanged so a
--    database that ran an earlier draft of this file (which refused a fourth answer) is put
--    back: providers (and any list) still refuse more than twelve with 'too_many_answers'. The trigger fires only when answers are written, so a row
--    saved earlier with more than three is not rewritten here; it is trimmed when next saved.
--    MAX_CHOICES in web/shared/growth-flow.ts is the same three.
--
-- 2. console_onboarding_answer_insights(p_days) counts, for each question and option, how
--    many people chose it. Only rows with analytics_consent = true (what the consent checkbox
--    covers) updated in the window, and with at least one answer, count (someone who skipped
--    every question can still agree to measurement on the account step; they answered nothing). A count under three is never returned (people and
--    share are null). Intent takes one answer per person, so its counts add up to the
--    respondents: when exactly one intent is hidden the next-smallest is hidden too, so the
--    hidden count cannot be worked out by subtraction. (The other questions take several
--    answers each, so their counts do not add up to anything and need no such step.) With
--    fewer than three respondents nothing is shown. Gated like console_growth_overview.
--
-- 3. console_onboarding_skip_funnel(p_days) counts, from the consented growth_events, how
--    many people left with "Skip to sign-up" from each screen that offers it, the welcome and
--    the example (event onboarding_step_skipped, step 'intro_from_<screen>'; any other screen
--    is ignored), and how many answered them
--    all (onboarding_step_completed, step 'intro'). The app sends both once the person agrees
--    on the account step, so these are people who agreed. Distinct people, the same window
--    and floor of three as above; each person leaves the questions one way, so the counts add
--    up like intent's and the same rule applies: when exactly one is hidden, the next-smallest
--    is hidden too. No total is returned. Gated like the insights.
--
-- Every statement is create-or-replace, so the file can be applied again safely.

create or replace function public.trim_growth_answers(p_answers jsonb) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select case when p_answers is null or jsonb_typeof(p_answers) <> 'object' then p_answers
    else p_answers || coalesce((
      select jsonb_object_agg(k, (select jsonb_agg(e order by n) from jsonb_array_elements(p_answers->k) with ordinality t(e, n) where n <= 3))
      from unnest(array['challenges','goals','habits']) k
      -- case, not and: SQL may test both sides, and a non-array has no length (the validator refuses it).
      where case when jsonb_typeof(p_answers->k) = 'array' then jsonb_array_length(p_answers->k) > 3 else false end
    ), '{}'::jsonb) end
$$;
revoke all on function public.trim_growth_answers(jsonb) from public, anon, authenticated;

-- Unchanged from 20270211000000 (see 1 above).
create or replace function public.validate_growth_answers(p_answers jsonb) returns void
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

create or replace function public.trg_growth_validate() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  new.answers := public.trim_growth_answers(new.answers);
  perform public.validate_growth_answers(new.answers);
  return new;
end $$;
revoke all on function public.trg_growth_validate() from public,anon,authenticated;

create or replace function public.console_onboarding_answer_insights(p_days integer default 90) returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
declare
  v_days integer := coalesce(p_days, 90);
  v_respondents bigint;
  v_questions jsonb;
begin
  perform public.console_assert('view_aggregate_metrics');
  if v_days < 1 or v_days > 730 then raise exception 'invalid_days' using errcode='22023'; end if;

  select count(*) into v_respondents from public.onboarding_personalization
  where analytics_consent and updated_at >= now() - make_interval(days => v_days)
    and jsonb_typeof(answers) = 'object' and answers <> '{}'::jsonb;

  with answered as (
    select user_id, answers from public.onboarding_personalization
    where analytics_consent and updated_at >= now() - make_interval(days => v_days)
      and jsonb_typeof(answers) = 'object' and answers <> '{}'::jsonb
  ), vocab(question, q_order, option_id, o_order) as (
    select 'intent', 1, o, n from unnest(array['personal_finances','understand_spending','household','business','multiple_wallets','build_habits']) with ordinality t(o,n)
    union all select 'challenges', 2, o, n from unnest(array['where_money_goes','momo_tracking','multiple_accounts','stay_in_budget','save_consistently','recurring_expenses','separate_business','shared_finances']) with ordinality t(o,n)
    union all select 'goals', 3, o, n from unnest(array['spend_intentionally','save_more','understand_patterns','organise_accounts','household_expenses','prepare_future','business_organisation']) with ordinality t(o,n)
    union all select 'habits', 4, o, n from unnest(array['momo_messages','bank_app','notes_spreadsheet','other_app','manual_records','no_tracking']) with ordinality t(o,n)
    union all select 'providers', 5, o, n from unnest(array['mtn_momo','airtel_money','bank','cash','other']) with ordinality t(o,n)
  ), picks as (
    select user_id, 'intent'::text as question, answers->>'intent' as option_id from answered where jsonb_typeof(answers->'intent') = 'string'
    union all
    select a.user_id, k.key, e.value from answered a
      cross join unnest(array['challenges','goals','habits','providers']) k(key)
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(a.answers->k.key) = 'array' then a.answers->k.key else '[]'::jsonb end) e(value)
  ), counted as (
    select v.question, v.q_order, v.option_id, v.o_order, count(distinct p.user_id) as people
    from vocab v left join picks p on p.question = v.question and p.option_id = v.option_id
    group by 1,2,3,4
  ), ranked as (
    select c.*,
      row_number() over (partition by question order by people, o_order) as rk,
      count(*) filter (where people < 3) over (partition by question) as small_n,
      max(people) filter (where people < 3) over (partition by question) as small_max
    from counted c
  ), shown as (
    select question, q_order, option_id, o_order,
      case when v_respondents < 3 or people < 3 or (question = 'intent' and small_n = 1 and small_max > 0 and rk = 2) then null else people end as people
    from ranked
  )
  select coalesce(jsonb_agg(jsonb_build_object('question', question, 'options', options) order by q_order), '[]'::jsonb)
  into v_questions
  from (
    select question, q_order, jsonb_agg(jsonb_build_object('id', option_id, 'people', people,
      'share', case when people is null then null else round(people::numeric / v_respondents, 4) end) order by o_order) as options
    from shown group by question, q_order
  ) q;

  return jsonb_build_object('window_days', v_days, 'minimum_count', 3,
    'respondents', case when v_respondents < 3 then null else v_respondents end,
    'questions', v_questions);
end $$;
revoke all on function public.console_onboarding_answer_insights(integer) from public,anon;
grant execute on function public.console_onboarding_answer_insights(integer) to authenticated;

create or replace function public.console_onboarding_skip_funnel(p_days integer default 90) returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
declare
  v_days integer := coalesce(p_days, 90);
  v_rows jsonb;
begin
  perform public.console_assert('view_aggregate_metrics');
  if v_days < 1 or v_days > 730 then raise exception 'invalid_days' using errcode='22023'; end if;

  with exits(way, w_order) as (
    select 'completed', 0
    union all select s, n from unnest(array['welcome','value']) with ordinality t(s,n)
  ), seen as (
    select user_id, case when event = 'onboarding_step_completed' then 'completed' else substr(props->>'step', 12) end as way
    from public.growth_events
    where occurred_at >= now() - make_interval(days => v_days)
      and ((event = 'onboarding_step_completed' and props->>'step' = 'intro')
        or (event = 'onboarding_step_skipped' and props->>'step' like 'intro\_from\_%'))
  ), counted as (
    select e.way, e.w_order, count(distinct s.user_id) as people
    from exits e left join seen s on s.way = e.way group by 1,2
  ), ranked as (
    select c.*,
      row_number() over (order by people, w_order) as rk,
      count(*) filter (where people < 3) over () as small_n,
      max(people) filter (where people < 3) over () as small_max
    from counted c
  )
  select jsonb_agg(jsonb_build_object('way', way,
    'people', case when people < 3 or (small_n = 1 and small_max > 0 and rk = 2) then null else people end) order by w_order)
  into v_rows from ranked;

  return jsonb_build_object('window_days', v_days, 'minimum_count', 3,
    'completed', (select x->'people' from jsonb_array_elements(v_rows) x where x->>'way' = 'completed'),
    'skips', coalesce((select jsonb_agg(jsonb_build_object('screen', x->>'way', 'people', x->'people') order by n)
      from jsonb_array_elements(v_rows) with ordinality t(x, n) where x->>'way' <> 'completed'), '[]'::jsonb));
end $$;
revoke all on function public.console_onboarding_skip_funnel(integer) from public,anon;
grant execute on function public.console_onboarding_skip_funnel(integer) to authenticated;

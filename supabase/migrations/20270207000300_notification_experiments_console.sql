-- OneLedger notifications, phase 2: console governance for experiments.
--
-- Experiments already exist in the database (deterministic assignment, a control
-- group that is sent nothing). This adds the Owner Console RPCs to create them,
-- start/stop them, and read their results.
--
--   * Same permission as campaign management (manage_notification_campaigns).
--   * An experiment may only use templates of its own campaign, and may only be
--     STARTED when every variant template is approved (so it cannot route around
--     the four-eyes approval of copy).
--   * One running experiment per campaign.
--   * Results are counts per variant: assigned, created, read. A read is observed
--     in the app; it does not prove the notification caused anything.

create function public.console_notification_experiments()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.console_assert('view_notification_analytics');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'experiment_key', e.experiment_key,
      'campaign_key', e.campaign_key,
      'hypothesis', e.hypothesis,
      'primary_metric', e.primary_metric,
      'guardrails', e.guardrails,
      'control_pct', e.control_pct,
      'status', e.status,
      'variants', e.variants,
      'started_at', e.started_at,
      'ended_at', e.ended_at,
      'results', coalesce((
        select jsonb_agg(jsonb_build_object(
          'variant', a.variant,
          'assigned', a.assigned,
          'created', coalesce(n.created, 0),
          'read', coalesce(n.read, 0)) order by a.variant)
        from (select variant, count(*) as assigned
              from public.notification_experiment_assignments
              where experiment_key = e.experiment_key group by variant) a
        left join (
          select t.template_key, count(*) as created, count(x.read_at) as read
          from public.notifications x
          join public.notification_templates t on t.id = x.template_id
          where x.campaign_key = e.campaign_key and x.channel = 'in_app'
            and x.created_at >= coalesce(e.started_at, e.created_at)
          group by t.template_key) n on n.template_key = a.variant), '[]'::jsonb)
    ) order by e.created_at desc)
    from public.notification_experiments e), '[]'::jsonb);
end;
$$;

create function public.console_notification_experiment_save(
  p_experiment_key text,
  p_campaign_key text,
  p_hypothesis text,
  p_primary_metric text,
  p_guardrails text,
  p_control_pct integer,
  p_variants jsonb
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  e public.notification_experiments;
  v jsonb;
  v_n integer;
begin
  v_role := public.console_assert('manage_notification_campaigns');
  if not exists (select 1 from public.notification_campaigns where campaign_key = p_campaign_key) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_variants is null or jsonb_typeof(p_variants) <> 'array'
     or jsonb_array_length(p_variants) not between 1 and 5 then
    raise exception 'invalid_variants' using errcode = '22023';
  end if;
  v_n := 0;
  for v in select * from jsonb_array_elements(p_variants) loop
    v_n := v_n + 1;
    if jsonb_typeof(v) <> 'object'
       or not exists (select 1 from public.notification_templates t
                      where t.campaign_key = p_campaign_key and t.template_key = v ->> 'template_key')
       or coalesce((v ->> 'weight')::numeric, 1) <= 0 then
      raise exception 'invalid_variants' using errcode = '22023';
    end if;
  end loop;

  select * into e from public.notification_experiments where experiment_key = p_experiment_key for update;
  if found then
    if e.status <> 'draft' then
      raise exception 'invalid_transition' using errcode = '22023';
    end if;
    update public.notification_experiments set
      campaign_key = p_campaign_key, hypothesis = p_hypothesis, primary_metric = p_primary_metric,
      guardrails = p_guardrails, control_pct = coalesce(p_control_pct, 10), variants = p_variants
    where experiment_key = p_experiment_key;
  else
    insert into public.notification_experiments
      (experiment_key, campaign_key, hypothesis, primary_metric, guardrails, control_pct, variants, created_by)
    values
      (p_experiment_key, p_campaign_key, p_hypothesis, p_primary_metric, p_guardrails,
       coalesce(p_control_pct, 10), p_variants, auth.uid());
  end if;
  perform public.console_audit_internal(v_role, 'notification.experiment.saved', 'notification_experiment',
    p_experiment_key, 'success', jsonb_build_object('campaign_key', p_campaign_key, 'variants', v_n));
  return p_experiment_key;
end;
$$;

create function public.console_notification_experiment_set_status(p_experiment_key text, p_status text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  e public.notification_experiments;
  v jsonb;
begin
  v_role := public.console_assert('manage_notification_campaigns');
  select * into e from public.notification_experiments where experiment_key = p_experiment_key for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not (
       (e.status = 'draft'   and p_status = 'running')
    or (e.status = 'running' and p_status in ('stopped', 'completed'))) then
    raise exception 'invalid_transition' using errcode = '22023';
  end if;
  if p_status = 'running' then
    for v in select * from jsonb_array_elements(e.variants) loop
      if not exists (select 1 from public.notification_templates t
                     where t.campaign_key = e.campaign_key and t.template_key = v ->> 'template_key'
                       and t.status = 'approved') then
        raise exception 'template_not_approved' using errcode = '22023';
      end if;
    end loop;
    if exists (select 1 from public.notification_experiments x
               where x.campaign_key = e.campaign_key and x.status = 'running') then
      raise exception 'experiment_already_running' using errcode = '22023';
    end if;
  end if;
  update public.notification_experiments set
    status = p_status,
    started_at = case when p_status = 'running' then now() else started_at end,
    ended_at = case when p_status in ('stopped', 'completed') then now() else ended_at end
  where experiment_key = p_experiment_key;
  perform public.console_audit_internal(v_role, 'notification.experiment.' || p_status, 'notification_experiment',
    p_experiment_key, 'success', jsonb_build_object('from', e.status));
  return p_status;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'console_notification_experiments()',
    'console_notification_experiment_save(text,text,text,text,text,integer,jsonb)',
    'console_notification_experiment_set_status(text,text)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

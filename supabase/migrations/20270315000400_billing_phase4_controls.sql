-- Commercial Phase 4: a second sandbox boundary, allowlist guard, unresolved-event escalation and a
-- restricted read-only sandbox view for the console. DARK and additive:
--   * nothing here enables a provider, publishes a price, enforces an entitlement or schedules a worker;
--   * the only behaviour change is stricter: sandbox events are refused until a new database switch is turned on.
--
--  1. subscription_provider_controls.allow_sandbox (default false) and the check inside the apply function.
--     The allowlist (billing_sandbox_spaces) stays, but it is no longer the ONLY database boundary.
--  2. billing_sandbox_spaces: a Space with production billing history can never be allowlisted, and every
--     add/remove is written to billing_audit_log (masked reference only).
--  3. billing_parked_events escalation: open events are flagged after 30 days and need a documented
--     retention-and-resolution review after 90 days. Nothing is ever deleted or scrubbed by this.
--  4. console_billing_review_queue shows the escalation state; console_billing_sandbox_spaces is a new
--     read-only, masked, audited view.

-- 1. Sandbox master switch --------------------------------------------------------------------------
alter table public.subscription_provider_controls add column allow_sandbox boolean not null default false;
comment on column public.subscription_provider_controls.allow_sandbox is
  'Second database boundary for sandbox billing. Off by default and in production. Turn on only while App Review or QA needs it, together with billing_sandbox_spaces.';

create or replace function public.apply_verified_subscription_event(p_intent uuid,p_provider text,p_event_id text,
  p_subscription_ref text,p_product text,p_status text,p_period_end timestamptz,p_occurred_at timestamptz,p_environment text) returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare intent public.subscription_purchase_intents; sub public.verified_subscriptions; tier text; sid uuid; commercial text; trial_user uuid;
begin
  if p_environment is null or p_environment not in ('production','sandbox') then raise exception 'invalid_event' using errcode='22023'; end if;
  if not exists(select 1 from public.subscription_provider_controls where provider=p_provider and enabled) then raise exception 'billing_unavailable' using errcode='55000'; end if;
  -- Independent second boundary (Phase 4): sandbox is refused unless this provider's database switch is on,
  -- whatever the web environment says and whatever the allowlist holds.
  if p_environment='sandbox' and not exists(select 1 from public.subscription_provider_controls where provider=p_provider and allow_sandbox) then
    raise exception 'sandbox_disabled' using errcode='55000'; end if;
  if p_status is null or p_status not in ('trialing','active','pending','past_due','cancelled','expired','refunded','revoked')
    or p_occurred_at is null or p_occurred_at>now()+interval '5 minutes'
    or p_event_id is null or length(p_event_id) not between 1 and 200
    or p_subscription_ref is null or length(p_subscription_ref) not between 1 and 200 then raise exception 'invalid_event' using errcode='22023'; end if;
  if p_status in ('active','trialing','cancelled','past_due') and p_period_end is null then raise exception 'missing_period' using errcode='22023'; end if;
  select * into intent from public.subscription_purchase_intents where id=p_intent and provider=p_provider;
  if not found then raise exception 'unknown_purchase_intent' using errcode='22023'; end if;
  perform 1 from public.workspace_plans where workspace_id=intent.workspace_id for update;
  if p_environment='sandbox' and not exists(select 1 from public.billing_sandbox_spaces where workspace_id=intent.workspace_id) then
    raise exception 'sandbox_space_not_allowed' using errcode='42501';
  end if;
  -- A sandbox event never touches a Space that holds a live production subscription.
  if p_environment='sandbox' and exists(select 1 from public.verified_subscriptions where workspace_id=intent.workspace_id
      and environment='production' and status in ('trialing','active','past_due','cancelled')) then
    raise exception 'environment_mismatch' using errcode='42501';
  end if;
  if exists(select 1 from public.subscription_provider_events where provider=p_provider and event_id=p_event_id) then return 'duplicate'; end if;
  select * into sub from public.verified_subscriptions where provider=p_provider and provider_subscription_id=p_subscription_ref for update;
  if found then
    if sub.environment<>p_environment then raise exception 'environment_mismatch' using errcode='42501'; end if;
    if sub.workspace_id<>intent.workspace_id or sub.user_id<>intent.user_id then raise exception 'subscription_ownership_conflict' using errcode='42501'; end if;
  elsif intent.expires_at<now() or intent.product_id<>p_product then raise exception 'purchase_intent_expired_or_mismatched' using errcode='22023'; end if;
  if not exists(select 1 from public.workspace_memberships where workspace_id=intent.workspace_id and user_id=intent.user_id and status='active' and role='owner') then raise exception 'owner_required' using errcode='42501'; end if;
  select plan_code into commercial from public.subscription_products where id=p_product;
  if commercial is null then raise exception 'unknown_product' using errcode='22023'; end if;
  if p_status='trialing' and commercial='business' then raise exception 'business_trial_not_allowed' using errcode='22023'; end if;
  if sub.id is not null and p_occurred_at<=sub.provider_occurred_at then
    insert into public.subscription_provider_events(provider,event_id,subscription_id,outcome,environment) values(p_provider,p_event_id,sub.id,'stale',p_environment); return 'stale';
  end if;
  if p_environment='production' then
    if p_status='trialing' and exists(select 1 from public.subscription_trial_history where user_id=intent.user_id and subscription_id is distinct from sub.id) then raise exception 'trial_already_used' using errcode='23514'; end if;
    if p_status='trialing' and sub.id is not null and sub.status<>'trialing' then raise exception 'trial_already_used' using errcode='23514'; end if;
  end if;
  insert into public.verified_subscriptions(user_id,workspace_id,product_id,provider,provider_subscription_id,status,period_end,provider_occurred_at,environment)
    values(intent.user_id,intent.workspace_id,p_product,p_provider,p_subscription_ref,p_status,p_period_end,p_occurred_at,p_environment)
    on conflict(provider,provider_subscription_id) do update set product_id=excluded.product_id,status=excluded.status,
      period_end=excluded.period_end,provider_occurred_at=excluded.provider_occurred_at,updated_at=now() returning id into sid;
  if p_status='trialing' and p_environment='production' then
    insert into public.subscription_trial_history(user_id,subscription_id) values(intent.user_id,sid)
      on conflict(user_id) do update set subscription_id=excluded.subscription_id
        where public.subscription_trial_history.subscription_id=excluded.subscription_id
      returning user_id into trial_user;
    if trial_user is null then raise exception 'trial_already_used' using errcode='23514'; end if;
  end if;
  insert into public.subscription_provider_events(provider,event_id,subscription_id,outcome,environment) values(p_provider,p_event_id,sid,'applied',p_environment);
  if (select reconcile_entitlements from public.subscription_provider_controls where provider=p_provider) then
    tier := case commercial when 'personal' then 'personal_plus' when 'vip' then 'household' else 'business' end;
    if p_status not in ('active','trialing','cancelled') or p_period_end<=now() then tier:='free'; end if;
    update public.workspace_plans set plan=tier,assigned_by='billing',
      trial_ends_at=case when p_status='trialing' then p_period_end else null end where workspace_id=intent.workspace_id;
  end if;
  return 'applied';
end $$;
revoke all on function public.apply_verified_subscription_event(uuid,text,text,text,text,text,timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function public.apply_verified_subscription_event(uuid,text,text,text,text,text,timestamptz,timestamptz,text) to service_role;

-- 2. Allowlist guard and audit ----------------------------------------------------------------------
create function public.billing_sandbox_space_guard() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.verified_subscriptions where workspace_id = new.workspace_id and environment = 'production') then
      raise exception 'space_has_production_billing' using errcode = '23514';
    end if;
    insert into public.billing_audit_log(provider, original_transaction_id, action, detail)
      values ('apple', null, 'sandbox_allowlist:added', jsonb_build_object('space_ref', '...' || right(new.workspace_id::text, 4)));
    return new;
  end if;
  insert into public.billing_audit_log(provider, original_transaction_id, action, detail)
    values ('apple', null, 'sandbox_allowlist:removed', jsonb_build_object('space_ref', '...' || right(old.workspace_id::text, 4)));
  return old;
end $$;
revoke all on function public.billing_sandbox_space_guard() from public, anon, authenticated;
create trigger billing_sandbox_spaces_guard before insert or delete on public.billing_sandbox_spaces
  for each row execute function public.billing_sandbox_space_guard();

-- 3. Unresolved-event escalation ----------------------------------------------------------------------
alter table public.billing_parked_events
  add column flagged_at timestamptz,
  add column review_required_at timestamptz,
  add column review_decision text check (review_decision is null or review_decision in ('retain_open','resolve_manually','contact_provider','legal_hold')),
  add column reviewed_at timestamptz,
  add column review_note text check (review_note is null or length(review_note) <= 500);
comment on column public.billing_parked_events.flagged_at is 'Set once when an event has been open for 30 days.';
comment on column public.billing_parked_events.review_required_at is 'Set once when an event has been open for 90 days. A review decision made after this point clears the requirement.';

-- Idempotent: stamps each event once and writes one audit row per stamp. Never deletes, scrubs or resolves anything.
create function public.billing_escalate_unresolved(p_flag_after interval default interval '30 days', p_review_after interval default interval '90 days')
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare flagged integer; required integer;
begin
  if p_flag_after < interval '7 days' or p_review_after <= p_flag_after then raise exception 'invalid_escalation_window' using errcode = '22023'; end if;
  with f as (
    update public.billing_parked_events set flagged_at = now()
     where status = 'open' and flagged_at is null and created_at < now() - p_flag_after
    returning provider, original_transaction_id, id, created_at),
  a as (
    insert into public.billing_audit_log(provider, original_transaction_id, action, detail)
      select provider, original_transaction_id, 'escalation:flagged', jsonb_build_object('parked_id', id, 'age_days', extract(day from now() - created_at)::int, 'needs_review', true) from f
    returning 1)
  select count(*) into flagged from f;
  with r as (
    update public.billing_parked_events set review_required_at = now()
     where status = 'open' and review_required_at is null and created_at < now() - p_review_after
    returning provider, original_transaction_id, id, created_at),
  a as (
    insert into public.billing_audit_log(provider, original_transaction_id, action, detail)
      select provider, original_transaction_id, 'escalation:review_required', jsonb_build_object('parked_id', id, 'age_days', extract(day from now() - created_at)::int, 'needs_review', true) from r
    returning 1)
  select count(*) into required from r;
  return jsonb_build_object('flagged', flagged, 'review_required', required);
end $$;
revoke all on function public.billing_escalate_unresolved(interval, interval) from public, anon, authenticated;
grant execute on function public.billing_escalate_unresolved(interval, interval) to service_role;

-- Records a human decision. Only for an open event that has been flagged. It changes no payload and no status:
-- resolving still goes through billing_resolve_parked_event after the payload is re-applied or judged unrecoverable.
create function public.billing_record_review(p_id bigint, p_decision text, p_note text) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare ev public.billing_parked_events;
begin
  if p_decision is null or p_decision not in ('retain_open','resolve_manually','contact_provider','legal_hold') then raise exception 'invalid_review_decision' using errcode = '22023'; end if;
  if p_note is null or length(btrim(p_note)) < 10 or length(p_note) > 500 then raise exception 'review_note_required' using errcode = '22023'; end if;
  select * into ev from public.billing_parked_events where id = p_id for update;
  if not found or ev.status <> 'open' then raise exception 'event_not_open' using errcode = '22023'; end if;
  if ev.flagged_at is null then raise exception 'event_not_flagged' using errcode = '22023'; end if;
  update public.billing_parked_events set review_decision = p_decision, review_note = p_note, reviewed_at = now() where id = p_id;
  insert into public.billing_audit_log(provider, original_transaction_id, action, detail)
    values (ev.provider, ev.original_transaction_id, 'escalation:reviewed', jsonb_build_object('parked_id', p_id, 'decision', p_decision));
end $$;
revoke all on function public.billing_record_review(bigint, text, text) from public, anon, authenticated;
grant execute on function public.billing_record_review(bigint, text, text) to service_role;

-- 4. Console ---------------------------------------------------------------------------------------------
-- Same body as 20270315000300, plus the escalation state per event and a count summary. Still masked, no payloads.
create or replace function public.console_billing_review_queue(p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
declare n integer := least(greatest(coalesce(p_limit,50),1),200);
begin
  perform public.console_assert('view_billing');
  return jsonb_build_object(
    'parked', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select id,provider,kind,reason,attempts,last_reason,created_at,
             extract(day from now()-created_at)::int as age_days,
             case when review_required_at is not null and (reviewed_at is null or reviewed_at < review_required_at) then 'review_required'
                  when flagged_at is not null then 'flagged' else null end as escalation,
             review_decision,reviewed_at,
             case when original_transaction_id is null then null else '...'||right(original_transaction_id,4) end as subscription_ref
      from public.billing_parked_events where status='open' order by id desc limit n) x),
    'escalation_counts', jsonb_build_object(
      'flagged', (select count(*) from public.billing_parked_events where status='open' and flagged_at is not null),
      'review_required', (select count(*) from public.billing_parked_events where status='open' and review_required_at is not null and (reviewed_at is null or reviewed_at < review_required_at))),
    'flagged', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select at,provider,action,detail->>'trial_conflict' as trial_conflict,
             case when original_transaction_id is null then null else '...'||right(original_transaction_id,4) end as subscription_ref
      from public.billing_audit_log where detail->>'needs_review'='true' order by id desc limit n) x));
end $$;

-- Read-only view of the sandbox boundary. Masked references, no payloads, no write path. Reads are audited
-- because the allowlist is security configuration. Changes are made by the service role only.
create function public.console_billing_sandbox_spaces() returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_role text; v_result jsonb;
begin
  v_role := public.console_assert('view_billing');
  v_result := jsonb_build_object(
    'sandbox_enabled', coalesce((select allow_sandbox from public.subscription_provider_controls where provider = 'apple'), false),
    'spaces', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select '...'||right(s.workspace_id::text,4) as space_ref, s.note, s.added_at,
             exists(select 1 from public.verified_subscriptions v where v.workspace_id=s.workspace_id and v.environment='production'
                      and v.status in ('trialing','active','past_due','cancelled')) as holds_production_subscription,
             (select count(*) from public.verified_subscriptions v where v.workspace_id=s.workspace_id and v.environment='sandbox') as sandbox_subscriptions
      from public.billing_sandbox_spaces s order by s.added_at desc limit 100) x),
    'recent_changes', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select at, action, detail->>'space_ref' as space_ref from public.billing_audit_log
      where action like 'sandbox_allowlist:%' order by id desc limit 20) x),
    'access', 'read only; the allowlist and the switch are changed by the service role only');
  perform public.console_audit_internal(v_role, 'billing.sandbox_spaces_read', 'billing_sandbox', null, 'success', '{}'::jsonb);
  return v_result;
end $$;
revoke all on function public.console_billing_sandbox_spaces() from public, anon;
grant execute on function public.console_billing_sandbox_spaces() to authenticated;

-- Billing recovery, duplicate-purchase guard, hardened expiry and console reads.
-- Layered on the Growth V2 boundary (20270211000100) and 20270315000000. DARK:
-- every provider is still off in subscription_provider_controls; nothing here
-- grants access, charges, refunds or edits an entitlement by hand.
--
--  1. billing_parked_events   verified provider payloads that could not be applied
--                             (kept so a valid paid transaction is never discarded)
--  2. create_subscription_intent  refuses BEFORE purchase when the Space is already
--                             subscribed (same product, or another provider)
--  3. expire_verified_subscriptions  per-row failure isolation + audit
--  4. console reads under a new view_billing permission (aggregate, masked, no payloads)

-- 1. Parked events ---------------------------------------------------------------------------
create table public.billing_parked_events (
  id bigint generated always as identity primary key,
  provider text not null check (provider in ('apple','google','irembo')),
  event_id text not null check (length(event_id) between 1 and 200),
  original_transaction_id text,
  reason text not null,
  kind text not null check (kind in ('notification','client_transaction')),
  signed_payload text not null check (length(signed_payload) <= 65536),
  status text not null default 'open' check (status in ('open','resolved')),
  resolution text check (resolution is null or resolution in ('applied','stale','duplicate')),
  attempts integer not null default 0,
  last_reason text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (provider, event_id)
);
create index billing_parked_events_open_idx on public.billing_parked_events (id) where status = 'open';
alter table public.billing_parked_events enable row level security;
revoke all on public.billing_parked_events from anon, authenticated, service_role;
grant select, insert, update on public.billing_parked_events to service_role;
grant usage on sequence public.billing_parked_events_id_seq to service_role;
create trigger billing_parked_events_no_delete before delete on public.billing_parked_events
  for each row execute function public.console_append_only();
create trigger billing_parked_events_no_truncate before truncate on public.billing_parked_events
  for each statement execute function public.console_append_only();
comment on table public.billing_parked_events is
  'Verified provider payloads that could not be applied (unknown intent, ownership conflict, duplicate subscription for a Space...). Never deleted. Re-applied only through the same verification pipeline; there is no manual entitlement edit.';

create function public.billing_park_event(p_provider text, p_event_id text, p_original_transaction_id text, p_reason text, p_kind text, p_signed_payload text)
  returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.billing_parked_events (provider, event_id, original_transaction_id, reason, kind, signed_payload)
  values (p_provider, p_event_id, p_original_transaction_id, p_reason, p_kind, p_signed_payload)
  on conflict (provider, event_id) do nothing;
$$;
create function public.billing_open_parked_events(p_limit integer)
  returns table (id bigint, provider text, event_id text, original_transaction_id text, reason text, kind text, signed_payload text)
  language sql security definer set search_path = public, pg_temp stable as $$
  select p.id, p.provider, p.event_id, p.original_transaction_id, p.reason, p.kind, p.signed_payload
  from public.billing_parked_events p where p.status = 'open' order by p.id limit least(greatest(coalesce(p_limit, 25), 1), 100);
$$;
create function public.billing_resolve_parked_event(p_id bigint, p_resolution text)
  returns void language sql security definer set search_path = public, pg_temp as $$
  update public.billing_parked_events set status = 'resolved', resolution = p_resolution, resolved_at = now()
  where id = p_id and status = 'open';
$$;
create function public.billing_note_parked_attempt(p_id bigint, p_reason text)
  returns void language sql security definer set search_path = public, pg_temp as $$
  update public.billing_parked_events set attempts = attempts + 1, last_reason = left(p_reason, 200) where id = p_id and status = 'open';
$$;
revoke all on function public.billing_park_event(text, text, text, text, text, text),
  public.billing_open_parked_events(integer), public.billing_resolve_parked_event(bigint, text),
  public.billing_note_parked_attempt(bigint, text) from public, anon, authenticated;
grant execute on function public.billing_park_event(text, text, text, text, text, text),
  public.billing_open_parked_events(integer), public.billing_resolve_parked_event(bigint, text),
  public.billing_note_parked_attempt(bigint, text) to service_role;

-- 2. Duplicate-purchase guard ----------------------------------------------------------------
-- Body is 20270211000100's, plus the guard. A change of plan within the same provider is
-- allowed (Apple moves the same subscription between products in its group); buying again
-- while already subscribed, or from a second provider, is refused before any purchase.
create or replace function public.create_subscription_intent(p_workspace uuid,p_product text,p_provider text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare result uuid; cur public.verified_subscriptions;
begin
  if auth.uid() is null or not public.is_workspace_member(p_workspace,'owner') then raise exception 'owner_required' using errcode='42501'; end if;
  if not exists(select 1 from public.subscription_provider_controls where provider=p_provider and enabled) then raise exception 'billing_unavailable' using errcode='55000'; end if;
  if not exists(select 1 from public.subscription_products where id=p_product) then raise exception 'invalid_product' using errcode='22023'; end if;
  -- Serialize with provider events for this Space, then look for a live subscription.
  perform 1 from public.workspace_plans where workspace_id=p_workspace for update;
  select * into cur from public.verified_subscriptions
    where workspace_id=p_workspace and status in ('trialing','active','past_due','cancelled')
    order by updated_at desc limit 1;
  if found then
    if cur.provider<>p_provider then raise exception 'space_already_subscribed_elsewhere' using errcode='23505'; end if;
    if cur.product_id=p_product and cur.status in ('trialing','active','past_due') then raise exception 'already_subscribed' using errcode='23505'; end if;
  end if;
  insert into public.subscription_purchase_intents(user_id,workspace_id,product_id,provider)
    values(auth.uid(),p_workspace,p_product,p_provider) returning id into result;
  return result;
end $$;

-- 3. Expiry with failure isolation and audit -------------------------------------------------
-- Same selection and locking as 20270211000100; one failing Space no longer aborts the batch.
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
        where workspace_id=sub.workspace_id and assigned_by='billing';
      insert into public.billing_audit_log(provider,original_transaction_id,action,detail)
        values(sub.provider,sub.provider_subscription_id,'expiry:expired',jsonb_build_object('previous_status',sub.status));
      changed:=changed+1;
    exception when others then
      insert into public.billing_audit_log(provider,original_transaction_id,action,detail)
        values(candidate.provider,null,'expiry:failed',jsonb_build_object('subscription_id',candidate.id,'sqlstate',sqlstate,'needs_review',true));
    end;
  end loop;
  return changed;
end $$;

-- 4. Console reads ---------------------------------------------------------------------------
insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'view_billing'), ('platform_admin', 'view_billing'), ('finance_admin', 'view_billing')
on conflict do nothing;

-- Counts and an estimate of recurring revenue at LIST price (not proceeds, not tax, not refunds).
create function public.console_billing_overview() returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
begin
  perform public.console_assert('view_billing');
  return jsonb_build_object(
    'by_status', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select provider,status,count(*) as subscriptions from public.verified_subscriptions group by 1,2 order by 1,2) x),
    'trials_active', (select count(*) from public.verified_subscriptions where status='trialing' and period_end>now()),
    'expiring_7d', (select count(*) from public.verified_subscriptions where status in ('active','trialing','cancelled') and period_end between now() and now()+interval '7 days'),
    'by_product', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select product_id,count(*) as subscriptions from public.verified_subscriptions where status in ('active','trialing','cancelled') group by 1 order by 1) x),
    'estimated_monthly_recurring_rwf', (select coalesce(sum(case p.billing_interval when 'weekly' then v.amount_rwf*52.0/12 when 'yearly' then v.amount_rwf/12.0 else v.amount_rwf end),0)::bigint
      from public.verified_subscriptions s join public.subscription_products p on p.id=s.product_id
      join lateral (select amount_rwf from public.subscription_price_versions pv where pv.product_id=s.product_id and pv.publication_status='published' and pv.effective_from<=now() order by pv.effective_from desc,pv.version desc limit 1) v on true
      where s.status in ('active','cancelled')),
    'revenue_basis', 'list price of currently paid subscriptions, normalised to a month; excludes trials, tax, store fees and refunds');
end $$;

-- Operator review queue: parked payloads and flagged audit rows. Ids are masked; payloads never leave the database.
create function public.console_billing_review_queue(p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
declare n integer := least(greatest(coalesce(p_limit,50),1),200);
begin
  perform public.console_assert('view_billing');
  return jsonb_build_object(
    'parked', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select id,provider,kind,reason,attempts,last_reason,created_at,
             case when original_transaction_id is null then null else '...'||right(original_transaction_id,4) end as subscription_ref
      from public.billing_parked_events where status='open' order by id desc limit n) x),
    'flagged', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select at,provider,action,detail->>'trial_conflict' as trial_conflict,
             case when original_transaction_id is null then null else '...'||right(original_transaction_id,4) end as subscription_ref
      from public.billing_audit_log where detail->>'needs_review'='true' order by id desc limit n) x));
end $$;

-- Lifecycle and payment activity: ledger entries, refunds/revocations, failures and event outcomes.
create function public.console_billing_activity(p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
declare n integer := least(greatest(coalesce(p_limit,50),1),200);
begin
  perform public.console_assert('view_billing');
  return jsonb_build_object(
    'transactions', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select recorded_at,provider,kind,product_key,environment,period_end,'...'||right(original_transaction_id,4) as subscription_ref
      from public.billing_transactions order by recorded_at desc limit n) x),
    'refunds_and_revocations', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select recorded_at,provider,kind,product_key,'...'||right(original_transaction_id,4) as subscription_ref
      from public.billing_transactions where kind in ('refund','revoke') order by recorded_at desc limit n) x),
    'payment_failures', (select count(*) from public.verified_subscriptions where status='past_due'),
    'event_outcomes', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select provider,outcome,count(*) as events from public.subscription_provider_events group by 1,2) x),
    'audit_actions', (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select action,count(*) as occurrences from public.billing_audit_log where at>now()-interval '30 days' group by 1 order by 2 desc limit 30) x));
end $$;
revoke all on function public.console_billing_overview(), public.console_billing_review_queue(integer), public.console_billing_activity(integer) from public, anon;
grant execute on function public.console_billing_overview(), public.console_billing_review_queue(integer), public.console_billing_activity(integer) to authenticated;

-- Two-step verification covers every table (20270312000000).
select public.enforce_session_assurance_on('public.billing_parked_events');

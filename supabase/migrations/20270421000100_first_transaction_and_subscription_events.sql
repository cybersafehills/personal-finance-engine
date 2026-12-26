-- Two missing measurements for people who agreed to usage sharing: their first
-- transaction, and the start of a trial or paid subscription.
--
--   first_transaction_recorded  once per person, when the first record on an account they
--                               own arrives (typed, captured or imported)
--   trial_started               a store-verified free trial begins
--   subscription_started        a store-verified subscription is paid and active
--
-- They are written here, by the database, and NOT added to record_growth_events' list:
-- an app must not be able to claim a purchase or a record. No amount, name, account or
-- transaction id is stored; the plan and billing interval are, for the two billing events.
--
-- Consent is read under the same row lock as record_growth_events and withdrawal
-- (save_onboarding_growth deletes a person's events), so nothing is left behind after
-- someone turns usage sharing off. Measurement never blocks a payment or a record: any
-- failure is a warning. Sandbox purchases are not counted.
--
-- ROLLBACK: drop both triggers and the three functions.

-- True when the person currently agrees, holding their row until the transaction ends.
create function public.growth_consent_locked(p_user uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.onboarding_personalization
    where user_id = p_user and analytics_consent for share;
  return found;
end $$;
revoke all on function public.growth_consent_locked(uuid) from public, anon, authenticated, service_role;

create function public.trg_growth_first_transaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  begin
    -- A captured or imported record belongs to the account's owner; a typed one to whoever typed it.
    -- A wallet added by hand may have no source: in a Personal Space its owner is the Space's.
    select coalesce(new.record_created_by_user_id, auth.uid(), s.owner_user_id,
        case when w.kind = 'personal' then w.created_by end) into v_user
      from public.accounts a join public.workspaces w on w.id = a.workspace_id
      left join public.financial_sources s on s.id = a.financial_source_id
      where a.id = new.account_id;
    if v_user is null
      or not exists (select 1 from public.onboarding_personalization
        where user_id = v_user and analytics_consent)
      or exists (select 1 from public.growth_events
        where user_id = v_user and event_id = 'server:first_transaction')
      -- Someone who agrees later, or agrees again, already had their first. Rows of the same
      -- import share created_at, so only strictly earlier ones count.
      or exists (select 1 from public.financial_sources s
        join public.accounts a on a.financial_source_id = s.id
        join public.transactions t on t.account_id = a.id
        where s.owner_user_id = v_user and t.created_at < new.created_at)
      or exists (select 1 from public.workspaces w
        join public.accounts a on a.workspace_id = w.id and a.financial_source_id is null
        join public.transactions t on t.account_id = a.id
        where w.kind = 'personal' and w.created_by = v_user and t.created_at < new.created_at)
      or not public.growth_consent_locked(v_user)
    then return null; end if;
    insert into public.growth_events (user_id, event_id, event, flow_version)
      values (v_user, 'server:first_transaction', 'first_transaction_recorded', 1)
      on conflict do nothing;
  exception when others then
    raise warning 'growth first transaction skipped: %', sqlstate;
  end;
  return null;
end $$;
revoke all on function public.trg_growth_first_transaction() from public, anon, authenticated;
create trigger growth_first_transaction after insert on public.transactions
  for each row when (new.account_id is not null)
  execute function public.trg_growth_first_transaction();

create function public.trg_growth_subscription() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_event text := case new.status when 'trialing' then 'trial_started' else 'subscription_started' end;
begin
  begin
    if not public.growth_consent_locked(new.user_id) then return null; end if;
    -- One of each per subscription: renewals and repeated store messages change nothing.
    insert into public.growth_events (user_id, event_id, event, flow_version, props)
      select new.user_id, 'server:' || v_event || ':' || new.id::text, v_event, 1,
        jsonb_build_object('plan', p.plan_code, 'interval', p.billing_interval)
      from public.subscription_products p where p.id = new.product_id
      on conflict do nothing;
  exception when others then
    raise warning 'growth subscription skipped: %', sqlstate;
  end;
  return null;
end $$;
revoke all on function public.trg_growth_subscription() from public, anon, authenticated;
create trigger growth_subscription_inserted after insert on public.verified_subscriptions
  for each row when (new.environment = 'production' and new.status in ('trialing', 'active'))
  execute function public.trg_growth_subscription();
create trigger growth_subscription_updated after update of status on public.verified_subscriptions
  for each row when (new.environment = 'production' and new.status in ('trialing', 'active')
    and new.status is distinct from old.status)
  execute function public.trg_growth_subscription();

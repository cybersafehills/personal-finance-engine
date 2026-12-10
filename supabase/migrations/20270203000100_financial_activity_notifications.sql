-- Extend the existing preference-gated inbox/outbox. No scheduler or provider
-- settlement path is added. Payloads never contain money, contacts or link tokens.
create or replace function public.notification_event_catalog()
returns table (
  event_key text,
  label text,
  default_in_app boolean,
  default_email boolean,
  security_notable boolean
)
language sql
stable
as $$
  select *
  from (
    values
      ('transaction.large',       'Large transactions',           true,  false, false),
      ('budget.threshold_75',     'A budget reaches 75%',         false, false, false),
      ('budget.threshold_90',     'A budget reaches 90%',         true,  false, false),
      ('budget.exceeded',         'A budget is exceeded',         true,  true,  false),
      ('goal.contribution',       'A goal contribution is added', true,  false, false),
      ('member.joined',           'A member joins',               true,  true,  true),
      ('member.removed',          'A member is removed',          true,  true,  true),
      ('owner.transferred',       'Ownership is transferred',     true,  true,  true),
      ('source.sharing_changed',  'An account''s sharing changes', true, true,  true),
      ('report.weekly',           'Weekly summary',               false, true,  false),
      ('report.monthly',          'Monthly report',               false, true,  false),
      ('report.daily',            'Daily summary',                false, false, false),
      ('insight.forecast_update', 'Forecast & spending insights', true,  false, false),
      ('payment_request.activity', 'Payment request updates', true, false, false),
      ('referral.activity', 'Referral review updates', true, false, false)
  ) as c(event_key, label, default_in_app, default_email, security_notable);
$$;

-- notification_default_enabled() keeps its own hardcoded in_app list
-- (inlined so should_notify() needs no nested EXECUTE grant). It must
-- learn the new event too, or should_notify() returns false and
-- enqueue_notification() writes nothing.
create or replace function public.notification_default_enabled(
  p_event_key text,
  p_channel text
)
returns boolean
language sql
immutable
as $$
  select case
    when public.notification_event_is_security_notable(p_event_key) then true
    when p_channel = 'in_app' then p_event_key in (
      'transaction.large', 'budget.threshold_90', 'budget.exceeded',
      'goal.contribution', 'insight.forecast_update', 'payment_request.activity', 'referral.activity'
    )
    when p_channel = 'email' then p_event_key in (
      'budget.exceeded', 'report.weekly', 'report.monthly'
    )
    else false
  end;
$$;


create function public.notify_financial_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.payment_requests%rowtype;
  a public.referral_attributions%rowtype;
  v_user uuid;
  v_workspace uuid;
  v_body text;
begin
  if tg_table_name = 'payment_request_events' then
    if new.event_type not in ('cancelled', 'marked_paid_by_owner', 'matched') then return new; end if;
    select * into r from public.payment_requests where id = new.payment_request_id;
    if not found then return new; end if;
    v_body := case new.event_type
      when 'cancelled' then 'A payment request was cancelled.'
      when 'marked_paid_by_owner' then 'A request was marked paid by its owner. This is not verified payment confirmation.'
      else 'An incoming ledger transaction was manually linked to a request. This is not provider confirmation.' end;
    perform public.enqueue_notification(r.workspace_id, array[r.created_by], null,
      'payment_request.activity', 'Payment request updated', v_body,
      'payment_request', r.id, jsonb_build_object('event_id', new.id));
  elsif tg_table_name = 'referral_events' then
    if new.event_type = 'attributed' then return new; end if;
    select * into a from public.referral_attributions where id = new.attribution_id;
    if not found then return new; end if;
    -- Each participant gets only a generic update in their own personal Space.
    -- No invitee identifier, campaign code or financial benefit appears in it.
    foreach v_user in array array[a.referrer_id, a.invitee_id] loop
      select id into v_workspace from public.workspaces where kind = 'personal' and created_by = v_user order by created_at, id limit 1;
      if v_workspace is not null then
        perform public.enqueue_notification(v_workspace, array[v_user], null,
          'referral.activity', 'Referral activity updated',
          'A referral review changed. Open referrals for your current status. Rewards remain unavailable.',
          'referral', null, jsonb_build_object('event_id', new.id));
      end if;
    end loop;
  end if;
  return new;
end; $$;
revoke all on function public.notify_financial_activity() from public, anon, authenticated;
create trigger notify_payment_request_activity after insert on public.payment_request_events
  for each row execute function public.notify_financial_activity();
create trigger notify_referral_activity after insert on public.referral_events
  for each row execute function public.notify_financial_activity();

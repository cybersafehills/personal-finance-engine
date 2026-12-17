-- Reuse the existing 10-minute payment expiry tick; no new schedule is created.
alter table public.payment_request_events drop constraint payment_request_events_event_type_check;
alter table public.payment_request_events add constraint payment_request_events_event_type_check
  check (event_type in ('created','cancelled','marked_paid_by_owner','matched','reminder_due','expired_notice'));
create unique index payment_request_notice_once on public.payment_request_events(payment_request_id,event_type)
  where event_type in ('reminder_due','expired_notice');
create index payment_requests_open_expiry on public.payment_requests(expires_at,id) where status='open';

create function public.sweep_payment_request_notices(p_limit integer default 100, p_workspaces uuid[] default null)
returns integer language plpgsql security definer set search_path = public as $$
declare r public.payment_requests%rowtype; v_type text; v_count integer := 0;
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then raise exception 'invalid_limit' using errcode='22023'; end if;
  for r in select q.* from public.payment_requests q
    where q.status='open' and q.expires_at <= now()+interval '24 hours'
      and q.expires_at >= now()-interval '1 day'
      and (q.expires_at <= now() or q.created_at <= now()-interval '1 hour')
      and (p_workspaces is null or q.workspace_id=any(p_workspaces))
      and not exists(select 1 from public.payment_request_events e where e.payment_request_id=q.id
        and e.event_type=case when q.expires_at <= now() then 'expired_notice' else 'reminder_due' end)
    order by q.expires_at,q.id limit p_limit for update skip locked
  loop
    v_type := case when r.expires_at <= now() then 'expired_notice' else 'reminder_due' end;
    insert into public.payment_request_events(workspace_id,payment_request_id,event_type)
      values(r.workspace_id,r.id,v_type);
    v_count := v_count+1;
  end loop;
  return v_count;
end; $$;
revoke all on function public.sweep_payment_request_notices(integer,uuid[]) from public, anon, authenticated;
grant execute on function public.sweep_payment_request_notices(integer,uuid[]) to service_role;

create or replace function public.notify_financial_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.payment_requests%rowtype;
  a public.referral_attributions%rowtype;
  v_user uuid;
  v_workspace uuid;
  v_body text;
begin
  if tg_table_name = 'payment_request_events' then
    if new.event_type not in ('cancelled', 'marked_paid_by_owner', 'matched', 'reminder_due', 'expired_notice') then return new; end if;
    select * into r from public.payment_requests where id = new.payment_request_id;
    if not found then return new; end if;
    v_body := case new.event_type
      when 'reminder_due' then 'An open payment request expires within 24 hours. Review it before sharing a reminder.'
      when 'expired_notice' then 'A payment request expired. Opening its link can no longer initiate a payment.'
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

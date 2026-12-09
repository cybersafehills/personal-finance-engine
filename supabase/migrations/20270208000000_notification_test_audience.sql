-- OneLedger notifications: a 'test_users' audience.
--
-- Lets an Owner prove a campaign end to end in production on a short,
-- named list of accounts, without enabling it for anyone else. The list is a
-- table with no client access; it is edited with SQL by an operator, and
-- membership is the only thing the audience checks. Everything else (the
-- master switch, four-eyes template approval, quiet hours, caps, opt-out)
-- still applies to those users exactly as to everyone else.

create table public.notification_test_recipients (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);

comment on table public.notification_test_recipients is
  'Accounts that the test_users notification audience resolves to. No client access; operators edit it with SQL.';

alter table public.notification_test_recipients enable row level security;
revoke all on table public.notification_test_recipients from public, anon, authenticated;
grant select, insert, update, delete on table public.notification_test_recipients to service_role;

alter table public.notification_campaigns drop constraint notification_campaigns_audience_check;
alter table public.notification_campaigns add constraint notification_campaigns_audience_check
  check (audience in ('everyone', 'not_activated', 'inactive_14d', 'inactive_30d', 'spending_up', 'test_users'));

create or replace function public.notification_user_in_audience(
  p_user_id uuid,
  p_audience text,
  p_now timestamptz default now()
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_last timestamptz;
  v_ws uuid;
  v_recent numeric;
  v_prior numeric;
  v_weeks_with_spend integer;
  v_count integer;
begin
  if p_audience is null or p_audience = 'everyone' then
    return true;
  end if;
  if p_audience = 'test_users' then
    return exists (select 1 from public.notification_test_recipients r where r.user_id = p_user_id);
  end if;
  if p_audience = 'not_activated' then
    return not exists (
      select 1
      from public.workspaces w
      join public.transactions t on t.workspace_id = w.id
      where w.kind = 'personal' and w.created_by = p_user_id);
  end if;
  if p_audience in ('inactive_14d', 'inactive_30d') then
    select coalesce(u.last_sign_in_at, u.created_at) into v_last from auth.users u where u.id = p_user_id;
    if v_last is null then
      return false;
    end if;
    return v_last <= p_now - make_interval(days => case p_audience when 'inactive_14d' then 14 else 30 end);
  end if;
  if p_audience = 'spending_up' then
    select w.id into v_ws from public.workspaces w
    where w.kind = 'personal' and w.created_by = p_user_id limit 1;
    if v_ws is null then
      return false;
    end if;
    select
      coalesce(sum(t.amount_rwf) filter (where t.occurred_at > p_now - interval '7 days'), 0),
      coalesce(sum(t.amount_rwf) filter (where t.occurred_at <= p_now - interval '7 days'), 0),
      count(distinct ((extract(epoch from (p_now - t.occurred_at)) / 604800)::integer))
        filter (where t.occurred_at <= p_now - interval '7 days'),
      count(*)
    into v_recent, v_prior, v_weeks_with_spend, v_count
    from public.transactions t
    where t.workspace_id = v_ws and t.direction = 'out' and t.status = 'success'
      and t.occurred_at > p_now - interval '35 days' and t.occurred_at <= p_now;
    if v_count < 10 or v_weeks_with_spend < 3 then
      return false;
    end if;
    return v_recent >= (v_prior / 4.0) * 1.3 and v_recent - (v_prior / 4.0) >= 10000;
  end if;
  return false;
end;
$$;

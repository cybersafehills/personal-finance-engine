-- Recurring payments: money that goes out (rent, school fees, CANAL+) or comes
-- in (salary) on a schedule the person declares. Tester feedback asked for "a
-- recurring payment mechanism"; until now the app could only GUESS monthly
-- patterns after the fact (web/lib/recurring-payments.ts).
--
-- NON-CUSTODIAL, like the rest of Pay: OneLedger never moves money. A recurring
-- payment is a reminder plus a schedule. Later PRs add the reminder, a
-- one-tap prepared payment, and matching an arriving MoMo message; this one
-- stores the schedule and lets the person mark an occurrence paid or skipped.
--
-- THE SCHEDULE. Occurrence k is computed from the ANCHOR, never from the
-- previous due date, so a payment on the 31st is due on the 31st, the 28th or
-- 29th in February, the 30th in April, and back on the 31st in May (stepping
-- from the previous date would drift to the 28th for ever). Weekly steps
-- 7*interval days; monthly and yearly use Postgres's month arithmetic, which
-- clamps to the month's last day. web/shared/recurrence.ts is the same rule in
-- TypeScript, and the migration tests hold the two to the same cases.
--
-- Writes are ordinary RLS (member or above of the Space), like accounts and
-- budgets. Erasure: rows cascade with their Space; created_by is SET NULL like
-- every shared-ledger row; a deleted account or transaction only clears the link.
--
-- Dark until RECURRING_PAYMENTS_ENABLED is set (web + mobile config).
--
-- ROLLBACK: drop function public.advance_recurring_payment(uuid, date, text);
--           drop function public.recurring_next_due(date, text, integer, date);
--           drop function public.recurring_occurrence(date, text, integer, integer);
--           drop table public.recurring_payments;

create table public.recurring_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid,
  name text not null check (length(trim(both from name)) between 1 and 80),
  direction text not null default 'out' check (direction in ('out', 'in')),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'RWF' check (currency = upper(currency)),
  -- "About this much": usage-based bills (water, electricity) vary a little.
  amount_varies boolean not null default false,
  counterparty_name text check (counterparty_name is null or length(counterparty_name) <= 120),
  category text check (category is null or length(category) <= 80),
  cadence text not null check (cadence in ('weekly', 'monthly', 'yearly')),
  interval_count smallint not null default 1 check (interval_count between 1 and 12),
  anchor_date date not null,
  next_due_date date not null,
  ends_on date,
  reminder_days_before smallint not null default 1 check (reminder_days_before between 0 and 7),
  status text not null default 'active' check (status in ('active', 'paused', 'ended')),
  source text not null default 'manual' check (source in ('manual', 'transaction', 'detected')),
  source_transaction_id uuid,
  last_settled_on date,
  last_settled_action text check (last_settled_action is null or last_settled_action in ('paid', 'skipped')),
  note text check (note is null or length(note) <= 500),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recurring_payments_next_after_anchor check (next_due_date >= anchor_date),
  constraint recurring_payments_ends_after_anchor check (ends_on is null or ends_on >= anchor_date),
  constraint recurring_payments_settled_pair
    check ((last_settled_on is null) = (last_settled_action is null)),
  constraint recurring_payments_account_same_workspace
    foreign key (workspace_id, account_id)
    references public.accounts (workspace_id, id) on delete set null (account_id),
  constraint recurring_payments_source_txn_same_workspace
    foreign key (workspace_id, source_transaction_id)
    references public.transactions (workspace_id, id) on delete set null (source_transaction_id)
);

comment on table public.recurring_payments is
  'Declared recurring payments and income (schedule + reminder settings). Non-custodial: never initiates a payment. next_due_date advances only through advance_recurring_payment(), from the anchor (see 20270320000000).';

create trigger set_recurring_payments_updated_at
  before update on public.recurring_payments
  for each row execute function public.set_updated_at();

create index idx_recurring_payments_workspace_due
  on public.recurring_payments (workspace_id, status, next_due_date);
create index idx_recurring_payments_account
  on public.recurring_payments (account_id) where account_id is not null;
create index idx_recurring_payments_source_txn
  on public.recurring_payments (source_transaction_id) where source_transaction_id is not null;

alter table public.recurring_payments enable row level security;

create policy recurring_payments_select_member on public.recurring_payments
  for select to authenticated
  using (public.is_workspace_member(workspace_id));
create policy recurring_payments_insert_member on public.recurring_payments
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id, 'member') and created_by = (select auth.uid()));
create policy recurring_payments_update_member on public.recurring_payments
  for update to authenticated
  using (public.is_workspace_member(workspace_id, 'member'))
  with check (public.is_workspace_member(workspace_id, 'member'));
create policy recurring_payments_delete_member on public.recurring_payments
  for delete to authenticated
  using (public.is_workspace_member(workspace_id, 'member'));
select public.enforce_session_assurance_on('public.recurring_payments');

revoke all on public.recurring_payments from anon, authenticated;
grant select, insert, delete on public.recurring_payments to authenticated;
-- Column-level: a row may not move to another Space, nor change who made it or
-- when (a table-wide UPDATE grant would cover every column).
grant update (
  account_id, name, direction, amount_minor, currency, amount_varies, counterparty_name,
  category, cadence, interval_count, anchor_date, next_due_date, ends_on,
  reminder_days_before, status, last_settled_on, last_settled_action, note
) on public.recurring_payments to authenticated;
grant all on public.recurring_payments to service_role;

-- ---------------------------------------------------------------------------
-- The schedule (mirrored by web/shared/recurrence.ts)
-- ---------------------------------------------------------------------------

-- Occurrence k (k >= 0) of a schedule: always measured from the anchor.
create function public.recurring_occurrence(
  p_anchor date, p_cadence text, p_interval integer, p_k integer
) returns date
language sql immutable strict set search_path = pg_catalog as $$
  select case p_cadence
    when 'weekly'  then p_anchor + (7 * p_interval * p_k)
    when 'monthly' then (p_anchor + make_interval(months => p_interval * p_k))::date
    when 'yearly'  then (p_anchor + make_interval(years => p_interval * p_k))::date
  end;
$$;

-- The first occurrence strictly after p_after (the anchor itself when p_after is before it).
create function public.recurring_next_due(
  p_anchor date, p_cadence text, p_interval integer, p_after date
) returns date
language plpgsql immutable strict set search_path = pg_catalog, public as $$
declare
  k integer;
  d date;
begin
  if p_cadence not in ('weekly', 'monthly', 'yearly') or p_interval < 1 then
    raise exception 'invalid_schedule' using errcode = '22023';
  end if;
  if p_after < p_anchor then
    return p_anchor;
  end if;
  -- Start one step before the estimate, then walk forward: clamped months can
  -- land a day short, never more than one step.
  k := greatest(0, (case p_cadence
    when 'weekly' then (p_after - p_anchor) / (7 * p_interval)
    when 'monthly' then ((extract(year from p_after) - extract(year from p_anchor)) * 12
                         + extract(month from p_after) - extract(month from p_anchor))::integer / p_interval
    else (extract(year from p_after) - extract(year from p_anchor))::integer / p_interval
  end) - 1);
  loop
    d := public.recurring_occurrence(p_anchor, p_cadence, p_interval, k);
    exit when d > p_after;
    k := k + 1;
  end loop;
  return d;
end;
$$;

-- "Paid" or "Skip this one": moves the payment to its next occurrence. Idempotent:
-- p_from is the due date the person was looking at, so a double tap, or a
-- second phone, finds the payment already moved on and changes nothing.
-- Runs as the caller, under the table's RLS (member or above). Returns the
-- payment's next due date after the call.
create function public.advance_recurring_payment(
  p_id uuid, p_from date, p_action text default 'paid'
) returns date
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  r public.recurring_payments%rowtype;
  v_next date;
begin
  if p_action not in ('paid', 'skipped') then
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  select * into r from public.recurring_payments where id = p_id for update;
  if not found or not public.is_workspace_member(r.workspace_id, 'member') then
    raise exception 'recurring_payment_not_found' using errcode = 'P0002';
  end if;
  if r.next_due_date <> p_from or r.status <> 'active' then
    return r.next_due_date;
  end if;
  v_next := public.recurring_next_due(r.anchor_date, r.cadence, r.interval_count, r.next_due_date);
  update public.recurring_payments
     set next_due_date = v_next,
         last_settled_on = p_from,
         last_settled_action = p_action,
         status = case when r.ends_on is not null and v_next > r.ends_on then 'ended' else status end
   where id = p_id;
  return v_next;
end;
$$;

revoke all on function public.recurring_occurrence(date, text, integer, integer) from public, anon;
revoke all on function public.recurring_next_due(date, text, integer, date) from public, anon;
revoke all on function public.advance_recurring_payment(uuid, date, text) from public, anon;
grant execute on function public.recurring_occurrence(date, text, integer, integer) to authenticated, service_role;
grant execute on function public.recurring_next_due(date, text, integer, date) to authenticated, service_role;
grant execute on function public.advance_recurring_payment(uuid, date, text) to authenticated, service_role;

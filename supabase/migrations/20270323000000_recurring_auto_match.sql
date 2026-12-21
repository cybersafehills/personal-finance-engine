-- Recurring payments, part 4: a payment that arrives settles its due date.
--
-- When a successful transaction lands that is plainly this month's rent (same
-- payee, same amount, same direction, around the due date), the recurring
-- payment is marked paid on its own, its reminder is withdrawn (the trigger in
-- 20270322000000), and the forecast stops counting it.
--
-- Rules, all needed:
--   * the transaction just became successful (inserted as success, or moved to
--     success); a re-import that rewrites an already-successful row does nothing;
--   * it goes the same way (out / in), in RWF, on the payment's wallet when it has one;
--   * it was made within 5 days either side of the due date (3 for a weekly one, so
--     it can never reach the next week's), after the date last settled, and after the
--     moment it was last settled (a person who tapped Paid before the message
--     arrived is not settled twice);
--   * the payee is the same:
--       - made from a transaction: the same number/code and type as that transaction
--         (read from it at match time; no number is copied onto the recurring row),
--       - otherwise: the same payee name (case and spaces ignored); a row without a
--         payee name is never matched;
--   * the amount is the same (the amount without the fee, as "Make this repeat"
--     copies it); "about this much" rows allow 15%;
--   * in a household, the payment's creator can see the transaction (never settle one
--     person's plan from another member's private money);
--   * exactly one recurring payment fits. Two that fit settle neither: a person decides.
--   * one transaction settles one due date, once.
--
-- A matched transaction that is later reversed or fails makes that date due again.
-- A wrong match is undone with undo_recurring_match(). Matching must never stop a
-- transaction being saved: the trigger swallows its own errors.
--
-- No switch: this is live as soon as it is deployed, for every recurring payment
-- with a payee (rows exist only where RECURRING_PAYMENTS_ENABLED let someone create them).
--
-- ROLLBACK: drop trigger match_recurring_payment_insert on public.transactions;
--           drop trigger match_recurring_payment_update on public.transactions;
--           drop function public.match_recurring_payment();
--           drop function public.undo_recurring_match(uuid);
--           drop trigger stamp_recurring_settled_by on public.recurring_payments;
--           drop function public.stamp_recurring_settled_by();
--           alter table public.recurring_payments
--             drop column last_settled_transaction_id, drop column last_settled_by,
--             drop column last_settled_at;

alter table public.recurring_payments
  add column last_settled_transaction_id uuid,
  add column last_settled_by text check (last_settled_by is null or last_settled_by in ('person', 'match')),
  add column last_settled_at timestamptz,
  add constraint recurring_payments_settled_txn_same_workspace
    foreign key (workspace_id, last_settled_transaction_id)
    references public.transactions (workspace_id, id) on delete set null (last_settled_transaction_id);

comment on column public.recurring_payments.last_settled_transaction_id is
  'The transaction that settled the last due date, when it was matched automatically (20270323000000).';
comment on column public.recurring_payments.last_settled_by is
  'person = marked paid/skipped by someone; match = settled by an arriving transaction.';
comment on column public.recurring_payments.last_settled_at is
  'When the last due date was settled. A payment made before this cannot settle the next one.';

create index recurring_payments_match_idx
  on public.recurring_payments (workspace_id, direction, next_due_date)
  where status = 'active';
create index recurring_payments_settled_txn_idx
  on public.recurring_payments (workspace_id, last_settled_transaction_id)
  where last_settled_transaction_id is not null;

-- Who settled it, and when. People (phone, browser, advance_recurring_payment)
-- have no right to write these columns (the update grant lists columns; an
-- insert has them cleared here), so a match can't be faked: whenever the settled
-- date changes and it isn't the matcher writing a new transaction, it was a person.
create function public.stamp_recurring_settled_by()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.last_settled_by := case when new.last_settled_on is null then null else 'person' end;
    new.last_settled_transaction_id := null;
    new.last_settled_at := case when new.last_settled_on is null then null else now() end;
    return new;
  end if;
  if new.last_settled_on is distinct from old.last_settled_on then
    if new.last_settled_on is null then
      new.last_settled_by := null;
      new.last_settled_transaction_id := null;
      new.last_settled_at := null;
    else
      if not (new.last_settled_by = 'match'
              and new.last_settled_transaction_id is not null
              and new.last_settled_transaction_id is distinct from old.last_settled_transaction_id) then
        new.last_settled_by := 'person';
        new.last_settled_transaction_id := null;
      end if;
      new.last_settled_at := now();
    end if;
  else
    new.last_settled_by := old.last_settled_by;
    new.last_settled_transaction_id := old.last_settled_transaction_id;
    new.last_settled_at := old.last_settled_at;
  end if;
  return new;
end;
$$;
comment on function public.stamp_recurring_settled_by() is
  'Trigger: records whether a person or an arriving payment settled the last due date, and when (20270323000000).';
revoke all on function public.stamp_recurring_settled_by() from public, anon, authenticated;

create trigger stamp_recurring_settled_by
  before insert or update on public.recurring_payments
  for each row execute function public.stamp_recurring_settled_by();

-- The days either side of a due date a payment may fall: never half the gap to the next one.
create function public.recurring_match_window(p_cadence text, p_interval integer)
returns integer
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when p_cadence = 'weekly' then least(5, (7 * p_interval - 1) / 2) else 5 end;
$$;
revoke all on function public.recurring_match_window(text, integer) from public, anon, authenticated;

create function public.match_recurring_payment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_day date;
  v_household boolean;
  v_ids uuid[];
  v_dues date[];
  r public.recurring_payments%rowtype;
  v_next date;
begin
  begin
    -- A matched payment that is reversed or fails: its date is due again, unless
    -- the schedule has moved on since.
    if tg_op = 'UPDATE' and old.status = 'success' and new.status in ('reversed', 'failed') then
      for r in
        select * from public.recurring_payments
         where workspace_id = new.workspace_id
           and last_settled_transaction_id = new.id
           and last_settled_by = 'match'
         for update
      loop
        if r.last_settled_on is not null
           and r.next_due_date = public.recurring_next_due(r.anchor_date, r.cadence, r.interval_count, r.last_settled_on) then
          update public.recurring_payments
             set next_due_date = r.last_settled_on,
                 status = case when r.status = 'ended' then 'active' else r.status end,
                 last_settled_on = null,
                 last_settled_action = null
           where id = r.id;
        end if;
      end loop;
      return null;
    end if;

    if new.status <> 'success' or new.direction not in ('in', 'out') or new.workspace_id is null then
      return null;
    end if;
    -- Already settled something.
    if exists (select 1 from public.recurring_payments
                where workspace_id = new.workspace_id and last_settled_transaction_id = new.id) then
      return null;
    end if;
    v_day := (new.occurred_at at time zone 'Africa/Kigali')::date;
    v_household := coalesce((select kind = 'household' from public.workspaces where id = new.workspace_id), false);

    select array_agg(rp.id), array_agg(rp.next_due_date) into v_ids, v_dues
      from public.recurring_payments rp
      left join public.transactions st on st.id = rp.source_transaction_id
     where rp.workspace_id = new.workspace_id
       and rp.status = 'active'
       and rp.direction = new.direction
       and rp.currency = 'RWF'
       and (rp.account_id is null or rp.account_id = new.account_id)
       and rp.source_transaction_id is distinct from new.id
       and abs(v_day - rp.next_due_date) <= public.recurring_match_window(rp.cadence, rp.interval_count)
       and (rp.last_settled_on is null or v_day > rp.last_settled_on)
       and (rp.last_settled_at is null or new.occurred_at > rp.last_settled_at)
       and (
         case when rp.amount_varies
              then abs(new.amount_rwf - rp.amount_minor) * 100 <= greatest(new.amount_rwf, rp.amount_minor) * 15
              else new.amount_rwf = rp.amount_minor
         end
       )
       and (
         case when st.id is not null and nullif(trim(st.counterparty_reference), '') is not null
              then st.counterparty_reference = new.counterparty_reference
                   and st.transaction_type = new.transaction_type
              else nullif(trim(rp.counterparty_name), '') is not null
                   and lower(trim(rp.counterparty_name)) = lower(trim(coalesce(new.counterparty_name, '')))
         end
       )
       and (
         not v_household
         or (rp.created_by is not null
             and public.recurring_attachments_visible_to(rp.created_by, rp.workspace_id, null, new.id))
       );

    if coalesce(array_length(v_ids, 1), 0) <> 1 then
      return null;
    end if;

    select * into r from public.recurring_payments where id = v_ids[1] for update;
    -- Someone (or another payment) got there first.
    if r.status <> 'active' or r.next_due_date <> v_dues[1] then
      return null;
    end if;
    v_next := public.recurring_next_due(r.anchor_date, r.cadence, r.interval_count, r.next_due_date);
    update public.recurring_payments
       set next_due_date = v_next,
           last_settled_on = r.next_due_date,
           last_settled_action = 'paid',
           last_settled_by = 'match',
           last_settled_transaction_id = new.id,
           status = case when r.ends_on is not null and v_next > r.ends_on then 'ended' else status end
     where id = r.id;
  exception when others then
    raise warning 'match_recurring_payment skipped for %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

comment on function public.match_recurring_payment() is
  'Trigger: settles the one recurring payment an arriving successful transaction plainly pays, and reopens it if that payment is reversed (see 20270323000000). Never blocks the transaction.';
revoke all on function public.match_recurring_payment() from public, anon, authenticated;

create trigger match_recurring_payment_insert
  after insert on public.transactions
  for each row
  when (new.status = 'success')
  execute function public.match_recurring_payment();

-- Only a real change of status: a re-import that rewrites 'success' over
-- 'success' does nothing (so "That wasn't it" sticks).
create trigger match_recurring_payment_update
  after update of status on public.transactions
  for each row
  when (old.status is distinct from new.status
        and (new.status = 'success' or (old.status = 'success' and new.status in ('reversed', 'failed'))))
  execute function public.match_recurring_payment();

-- "That wasn't it": put the due date back to the one the match settled.
create function public.undo_recurring_match(p_id uuid)
returns date
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  r public.recurring_payments%rowtype;
begin
  select * into r from public.recurring_payments where id = p_id for update;
  if not found or not public.is_workspace_member(r.workspace_id, 'member') then
    raise exception 'recurring_payment_not_found' using errcode = 'P0002';
  end if;
  -- Only an automatic match, and only while the schedule is where the match left it.
  if r.last_settled_by is distinct from 'match' or r.last_settled_on is null
     or r.next_due_date <> public.recurring_next_due(r.anchor_date, r.cadence, r.interval_count, r.last_settled_on) then
    return r.next_due_date;
  end if;
  update public.recurring_payments
     set next_due_date = r.last_settled_on,
         status = case when r.status = 'ended' then 'active' else r.status end,
         last_settled_on = null,
         last_settled_action = null
   where id = p_id;
  return r.last_settled_on;
end;
$$;

comment on function public.undo_recurring_match(uuid) is
  'Undo an automatic match: the settled due date is due again. Under the table''s row policies (security invoker).';
revoke all on function public.undo_recurring_match(uuid) from public, anon;
grant execute on function public.undo_recurring_match(uuid) to authenticated, service_role;

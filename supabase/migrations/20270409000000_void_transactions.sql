-- Void a wrong transaction, with history, and put it back (OL-IOS-006).
--
-- Nothing is ever deleted: the row keeps its amount, direction, date and names,
-- and is marked with who voided it, when and why. space_audit_events keeps every
-- void and every restore, including ones that were later undone.
--
-- HOW IT LEAVES EVERY TOTAL. A void reuses the two states every reader already
-- leaves out, instead of asking each of them (and app versions already on
-- people's phones) to learn a new column:
--   * the accounting state: status and settlement_state 'reversed', no effect;
--   * the "merged" state used for duplicates, with no transaction to point at.
-- Some readers look only at the first (alerts, recurring payments, bill
-- matching), some only at the second (exports, the developer API, connected
-- workbooks, an older app's balance), so both are needed. An older phone that
-- keeps a local copy removes the row, exactly as it does for a merged duplicate.
-- voided_at is what tells a void from a real merge or a real reversal.
--
-- Additive: new nullable columns, one check widened, two functions, two triggers.
--
-- ROLLBACK: restore every voided row first (the snapshot holds what it needs):
--   select id from public.transactions where voided_at is not null;
-- then drop the functions, the trigger and the columns, and put
-- transactions_merged_consistent back as in 20260921000000.

alter table public.transactions
  add column voided_at timestamptz,
  add column voided_by uuid references auth.users (id) on delete set null,
  add column void_reason text
    constraint transactions_void_reason_known
    check (void_reason is null or void_reason in ('wrong_details', 'entered_twice', 'did_not_happen', 'other')),
  add column void_snapshot jsonb;

comment on column public.transactions.voided_at is
  'Set while a person has voided this transaction: kept as history, left out of every total. Written only by void_transaction() and restore_transaction().';
comment on column public.transactions.voided_by is
  'Who voided it. NULL once that person''s account is erased.';
comment on column public.transactions.void_reason is
  'wrong_details | entered_twice | did_not_happen | other.';
comment on column public.transactions.void_snapshot is
  'What restore_transaction() puts back: the accounting and duplicate state before the void, plus the transfer link and goal contribution that were taken off with it.';
comment on column public.transactions.dedupe_state is
  'unique | possible_duplicate (surfaced for review) | confirmed_duplicate | merged (left out of every total: superseded by merged_into_transaction_id, or voided when voided_at is set; the row is kept for evidence).';

alter table public.transactions drop constraint transactions_merged_consistent;
alter table public.transactions
  add constraint transactions_merged_consistent check (
    (dedupe_state = 'merged') = (merged_into_transaction_id is not null or voided_at is not null)
  ),
  add constraint transactions_voided_consistent check (
    case when voided_at is null
      then voided_by is null and void_reason is null and void_snapshot is null
      else void_reason is not null
        and void_snapshot is not null
        and merged_into_transaction_id is null
        and status = 'reversed'
        and settlement_state is not distinct from 'reversed'
    end
  );

create index idx_transactions_voided
  on public.transactions (workspace_id, voided_at desc) where voided_at is not null;

-- A voided row stays voided, and stays as it was, whatever else writes to it (a
-- late import, a correction from a provider, an older app). SECURITY INVOKER on
-- purpose: current_user is what tells a direct client write from the functions.
create function public.guard_voided_transaction()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and (
       new.voided_at is distinct from old.voided_at
    or new.voided_by is distinct from old.voided_by
    or new.void_reason is distinct from old.void_reason
    or new.void_snapshot is distinct from old.void_snapshot
  ) then
    raise exception 'permission denied: void a transaction with void_transaction()'
      using errcode = 'insufficient_privilege';
  end if;

  if old.voided_at is not null and new.voided_at is not null then
    new.status := old.status;
    new.settlement_state := old.settlement_state;
    new.principal_effect_rwf := old.principal_effect_rwf;
    new.fee_effect_rwf := old.fee_effect_rwf;
    new.affects_balance := old.affects_balance;
    new.effect_reason := old.effect_reason;
    new.direction := old.direction;
    new.currency := old.currency;
    new.amount_rwf := old.amount_rwf;
    new.fee_rwf := old.fee_rwf;
    new.dedupe_state := old.dedupe_state;
    new.merged_into_transaction_id := old.merged_into_transaction_id;
  end if;

  -- Folding a live payment into a voided one would make it vanish.
  if new.merged_into_transaction_id is not null
     and new.merged_into_transaction_id is distinct from old.merged_into_transaction_id
     and exists (select 1 from public.transactions c
                  where c.id = new.merged_into_transaction_id and c.voided_at is not null) then
    raise exception 'transaction_voided: put the other transaction back first'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
comment on function public.guard_voided_transaction() is
  'Trigger: keeps a voided transaction voided and unchanged, and stops signed-in clients writing the void columns directly (20270409000000).';
revoke all on function public.guard_voided_transaction() from public, anon, authenticated;

create trigger guard_voided_transaction
  before update on public.transactions
  for each row execute function public.guard_voided_transaction();

-- A voided payment cannot be half of a move between own wallets: the live half
-- would stop counting as spending or income with nothing on the other side.
-- The row lock makes a link and a void sent at the same moment take turns.
create function public.guard_transfer_link_not_voided()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'linked' then
    perform 1 from public.transactions
      where id in (new.out_transaction_id, new.in_transaction_id)
      order by id for share;
    if exists (select 1 from public.transactions
                where id in (new.out_transaction_id, new.in_transaction_id)
                  and workspace_id = new.workspace_id and voided_at is not null) then
      raise exception 'transaction_voided: put the transaction back first'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
comment on function public.guard_transfer_link_not_voided() is
  'Trigger: refuses to link a voided transaction as half of an own-wallet move (20270409000000).';
revoke all on function public.guard_transfer_link_not_voided() from public, anon, authenticated;

create trigger guard_transfer_link_not_voided
  before insert on public.transfer_links
  for each row execute function public.guard_transfer_link_not_voided();

-- ---------------------------------------------------------------------------
-- void_transaction: anyone who may write to the transaction (the same rule as
-- its update policy). Safe to repeat: a second call changes and records nothing.
-- ---------------------------------------------------------------------------
create function public.void_transaction(p_transaction_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.transactions%rowtype;
  v_link public.transfer_links%rowtype;
  v_gift public.goal_contributions%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_reason is null or p_reason not in ('wrong_details', 'entered_twice', 'did_not_happen', 'other') then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;

  select * into t from public.transactions where id = p_transaction_id for update;
  -- One answer for "no such transaction" and "not yours".
  if not found or t.workspace_id is null
     or not public.is_workspace_member(t.workspace_id, 'member')
     or not public.can_view_source_in_space(t.financial_source_id, t.workspace_id) then
    raise exception 'transaction_not_found' using errcode = 'P0002';
  end if;

  if t.voided_at is not null then
    return jsonb_build_object('status', 'voided', 'changed', false, 'voided_at', t.voided_at);
  end if;
  if t.dedupe_state = 'merged' then
    raise exception 'already_merged' using errcode = 'check_violation';
  end if;

  -- A payment that proves something else happened stays: voiding it would leave a
  -- "paid" payment, request or bill with no money behind it.
  if exists (select 1 from public.payment_intents i where i.linked_transaction_id = t.id)
     or exists (select 1 from public.payment_reconciliations r where r.transaction_id = t.id and r.status = 'linked')
     or exists (select 1 from public.payment_requests q where q.matched_transaction_id = t.id) then
    raise exception 'linked_to_payment' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.bill_transaction_links b where b.transaction_id = t.id) then
    raise exception 'linked_to_bill' using errcode = 'check_violation';
  end if;

  -- The other half of a move between own wallets is an ordinary payment again,
  -- and money counted towards a goal is no longer there. Both are kept in the
  -- snapshot so putting the transaction back brings them back.
  delete from public.transfer_links
   where status = 'linked' and (out_transaction_id = t.id or in_transaction_id = t.id)
   returning * into v_link;
  delete from public.goal_contributions where transaction_id = t.id returning * into v_gift;

  update public.transactions
     set voided_at = now(),
         voided_by = auth.uid(),
         void_reason = p_reason,
         void_snapshot = jsonb_build_object(
             'status', t.status,
             'settlement_state', t.settlement_state,
             'principal_effect_rwf', t.principal_effect_rwf,
             'fee_effect_rwf', t.fee_effect_rwf,
             'affects_balance', t.affects_balance,
             'effect_reason', t.effect_reason,
             'dedupe_state', t.dedupe_state)
           || case when v_link.id is null then '{}'::jsonb else jsonb_build_object('transfer_link', to_jsonb(v_link)) end
           || case when v_gift.id is null then '{}'::jsonb else jsonb_build_object('goal_contribution', to_jsonb(v_gift)) end,
         status = 'reversed',
         settlement_state = 'reversed',
         principal_effect_rwf = 0,
         fee_effect_rwf = 0,
         affects_balance = false,
         effect_reason = 'voided_by_person',
         dedupe_state = 'merged'
   where id = t.id
   returning * into t;

  -- No amount: household admins read this log whether or not they see the account.
  perform public.record_space_audit_event(
    t.workspace_id, 'transaction.voided', 'transaction', t.id,
    null, jsonb_build_object('reason', p_reason));

  return jsonb_build_object('status', 'voided', 'changed', true, 'voided_at', t.voided_at);
end;
$$;
comment on function public.void_transaction(uuid, text) is
  'Voids a transaction the caller may write to: kept with who, when and why, left out of every total. Idempotent. Refuses merged rows (already_merged) and rows tied to a payment, request or bill (linked_to_payment, linked_to_bill).';
revoke all on function public.void_transaction(uuid, text) from public, anon;
grant execute on function public.void_transaction(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- restore_transaction: puts back exactly what the void took away.
-- ---------------------------------------------------------------------------
create function public.restore_transaction(p_transaction_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.transactions%rowtype;
  s jsonb;
  v_reason text;
  v_link public.transfer_links%rowtype;
  v_other uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select * into t from public.transactions where id = p_transaction_id for update;
  if not found or t.workspace_id is null
     or not public.is_workspace_member(t.workspace_id, 'member')
     or not public.can_view_source_in_space(t.financial_source_id, t.workspace_id) then
    raise exception 'transaction_not_found' using errcode = 'P0002';
  end if;
  if t.voided_at is null then
    return jsonb_build_object('status', 'active', 'changed', false);
  end if;
  s := t.void_snapshot;
  v_reason := t.void_reason;

  update public.transactions
     set voided_at = null,
         voided_by = null,
         void_reason = null,
         void_snapshot = null,
         status = s ->> 'status',
         settlement_state = s ->> 'settlement_state',
         principal_effect_rwf = (s ->> 'principal_effect_rwf')::bigint,
         fee_effect_rwf = (s ->> 'fee_effect_rwf')::bigint,
         affects_balance = (s ->> 'affects_balance')::boolean,
         effect_reason = s ->> 'effect_reason',
         dedupe_state = s ->> 'dedupe_state'
   where id = t.id;

  if s ? 'transfer_link' then
    v_link := jsonb_populate_record(null::public.transfer_links, s -> 'transfer_link');
    v_other := case when v_link.out_transaction_id = t.id then v_link.in_transaction_id else v_link.out_transaction_id end;
    if exists (select 1 from public.transactions o where o.id = v_other and o.voided_at is not null) then
      -- Both halves were voided: whichever comes back last brings the link.
      update public.transactions
         set void_snapshot = void_snapshot || jsonb_build_object('transfer_link', s -> 'transfer_link')
       where id = v_other;
    else
      insert into public.transfer_links
      select v_link.* where exists (
        select 1 from public.transactions o where o.id = v_other and o.dedupe_state <> 'merged')
      on conflict do nothing;
    end if;
  end if;

  if s ? 'goal_contribution' then
    insert into public.goal_contributions
    select g.* from jsonb_populate_record(null::public.goal_contributions, s -> 'goal_contribution') g
     where exists (select 1 from public.financial_goals f where f.id = g.goal_id)
    on conflict do nothing;
  end if;

  perform public.record_space_audit_event(
    t.workspace_id, 'transaction.restored', 'transaction', t.id,
    jsonb_build_object('reason', v_reason, 'voided_at', t.voided_at, 'voided_by', t.voided_by), null);

  return jsonb_build_object('status', 'active', 'changed', true);
end;
$$;
comment on function public.restore_transaction(uuid) is
  'Undoes void_transaction(): the transaction counts again exactly as before. Same permission as voiding. Idempotent.';
revoke all on function public.restore_transaction(uuid) from public, anon;
grant execute on function public.restore_transaction(uuid) to authenticated;

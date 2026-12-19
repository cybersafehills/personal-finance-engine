-- Recurring payments in a household: private stays private. And a reminder is
-- withdrawn once it no longer applies. (Follows 20270320000000 and 20270321000000.)
--
-- 1. VISIBILITY. The read rule asked only "are you a member of this Space?",
--    which in a household is wider than the rule on the money underneath
--    (can_view_source_in_space). Same fix as household statements
--    (20270220000000). In a HOUSEHOLD a recurring payment is now visible to:
--      - the person who set it up, while they are an active member;
--      - otherwise, only when every money source it is tied to (its wallet, and
--        the transaction it was made from) is one the member can see: they own
--        it, or it is actively shared into the household (share_transactions or
--        share_account). One tied to nothing is a household plan, and every
--        member sees it.
--    Changing or deleting one needs the same visibility plus member rights.
--    Tying one to a wallet or a transaction needs the person doing it to be
--    able to see that money (the composite foreign keys check the Space, not
--    who may see it). That is checked only when the tie CHANGES (trigger), so
--    a creator whose shared wallet is later unshared can still mark it Paid.
--    When a private tie is lost (its transaction is deleted), the payment
--    becomes private to its creator rather than a household-wide plan
--    (private_to_creator). Personal and organization Spaces are unchanged.
--
-- 2. REMINDERS FOLLOW VISIBILITY. The daily sweep tells the creator, or, when
--    they have left, the owners who can see the payment, never an owner who
--    can't (run_recurring_payment_reminders re-issued from 20270321000000).
--
-- 3. WITHDRAWAL. "Rent is due today" is taken out of the inbox once it is
--    marked Paid or skipped, its date moves, or it is paused, ended or deleted
--    (trigger below). A push already shown cannot be recalled; nothing else is.
--
-- ROLLBACK: drop trigger withdraw_recurring_reminders on public.recurring_payments;
--           drop trigger guard_recurring_ties on public.recurring_payments;
--           drop function public.guard_recurring_ties();
--           alter table public.recurring_payments drop column private_to_creator;
--           drop function public.withdraw_recurring_reminders();
--           restore the four recurring_payments_* policies of 20270320000000;
--           re-issue run_recurring_payment_reminders from 20270321000000;
--           drop function public.can_view_recurring_payment(uuid, uuid, uuid, uuid);
--           drop function public.recurring_payment_visible_to(uuid, uuid, uuid, uuid, uuid, boolean);
--           drop function public.recurring_attachments_visible_to(uuid, uuid, uuid, uuid);

alter table public.recurring_payments
  add column private_to_creator boolean not null default false;
comment on column public.recurring_payments.private_to_creator is
  'Household only: set when a private wallet or transaction tie is lost, so the payment stays visible to its creator alone. Set by guard_recurring_ties(), never by a client.';

-- ---------------------------------------------------------------------------
-- Visibility, for an explicit person (the sweep has no auth.uid()).
-- Internal: not callable by signed-in users, so no one can ask what someone
-- else may see.
-- ---------------------------------------------------------------------------
create function public.recurring_attachments_visible_to(
  p_user uuid,
  p_workspace_id uuid,
  p_account_id uuid,
  p_source_transaction_id uuid
)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  with src as (
    select a.financial_source_id as id
      from public.accounts a
     where p_account_id is not null and a.id = p_account_id and a.workspace_id = p_workspace_id
    union all
    select t.financial_source_id
      from public.transactions t
     where p_source_transaction_id is not null and t.id = p_source_transaction_id and t.workspace_id = p_workspace_id
  )
  select
    coalesce((select kind from public.workspaces where id = p_workspace_id), '') <> 'household'
    -- Tied to nothing: a household plan, seen by every member. (The foreign keys
    -- null a tie when its wallet or transaction is deleted.)
    or not exists (select 1 from src)
    -- Tied: every source must be one p_user can see; a wallet or transaction
    -- with no known source counts as private.
    or not exists (
      select 1 from src
       where src.id is null
          or not (
            exists (select 1 from public.financial_sources s where s.id = src.id and s.owner_user_id = p_user)
            or exists (
              select 1 from public.source_space_links l
               where l.financial_source_id = src.id
                 and l.workspace_id = p_workspace_id
                 and l.status = 'active'
                 and l.visibility_mode in ('share_transactions', 'share_account')
            )
          )
    );
$$;
comment on function public.recurring_attachments_visible_to(uuid, uuid, uuid, uuid) is
  'Internal: in a household, can p_user see every money source a recurring payment is tied to (its wallet and its source transaction)? A tie with no known source counts as private. True outside households and when tied to nothing.';
revoke all on function public.recurring_attachments_visible_to(uuid, uuid, uuid, uuid) from public, anon, authenticated;

create function public.recurring_payment_visible_to(
  p_user uuid,
  p_workspace_id uuid,
  p_account_id uuid,
  p_source_transaction_id uuid,
  p_created_by uuid,
  p_private_to_creator boolean default false
)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select
    p_user is not null
    and exists (
      select 1 from public.workspace_memberships m
       where m.workspace_id = p_workspace_id and m.user_id = p_user and m.status = 'active'
    )
    and (
      p_created_by = p_user
      or (
        not (p_private_to_creator
             and coalesce((select kind from public.workspaces where id = p_workspace_id), '') = 'household')
        and public.recurring_attachments_visible_to(p_user, p_workspace_id, p_account_id, p_source_transaction_id)
      )
    );
$$;
comment on function public.recurring_payment_visible_to(uuid, uuid, uuid, uuid, uuid, boolean) is
  'Internal: may p_user see this recurring payment? An active member, and in a household its creator or someone who can see every money source it is tied to.';
revoke all on function public.recurring_payment_visible_to(uuid, uuid, uuid, uuid, uuid, boolean) from public, anon, authenticated;

-- The signed-in person's version, for the row policies.
create function public.can_view_recurring_payment(
  p_workspace_id uuid,
  p_account_id uuid,
  p_source_transaction_id uuid,
  p_created_by uuid,
  p_private_to_creator boolean
)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.recurring_payment_visible_to((select auth.uid()), p_workspace_id, p_account_id,
                                             p_source_transaction_id, p_created_by, p_private_to_creator);
$$;
comment on function public.can_view_recurring_payment(uuid, uuid, uuid, uuid, boolean) is
  'Authorization primitive (row policies): may auth.uid() see this recurring payment. Household-aware; see 20270322000000.';
revoke all on function public.can_view_recurring_payment(uuid, uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.can_view_recurring_payment(uuid, uuid, uuid, uuid, boolean) to authenticated, service_role;

-- Ties are checked when they change, and a lost private tie keeps the payment private.
create function public.guard_recurring_ties()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_acct_changed boolean := tg_op = 'INSERT' or new.account_id is distinct from old.account_id;
  v_txn_changed boolean := tg_op = 'INSERT' or new.source_transaction_id is distinct from old.source_transaction_id;
  v_household boolean;
begin
  if not v_acct_changed and not v_txn_changed then
    return new;
  end if;
  -- A person tying it to NEW money must be able to see that money. Only the tie
  -- that changed to a new value is checked: clearing one (a deleted wallet or
  -- transaction) never needs a check, so nobody's delete is blocked by someone
  -- else's recurring payment. A server job has no auth.uid() and is not checked.
  if v_uid is not null
     and ((v_acct_changed and new.account_id is not null) or (v_txn_changed and new.source_transaction_id is not null))
     and not public.recurring_attachments_visible_to(
           v_uid, new.workspace_id,
           case when v_acct_changed then new.account_id end,
           case when v_txn_changed then new.source_transaction_id end) then
    raise exception 'That wallet or transaction isn''t yours to use here.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    return new;
  end if;
  v_household := coalesce((select kind = 'household' from public.workspaces where id = new.workspace_id), false);
  if not v_household then
    return new;
  end if;
  -- Tied afresh to money that was checked above: visibility follows the ties again.
  if (v_acct_changed and new.account_id is not null) or (v_txn_changed and new.source_transaction_id is not null) then
    new.private_to_creator := false;
  end if;
  -- Losing a tie that not every member could see (the transaction deleted, or
  -- the wallet cleared) must not turn a private payment into a household plan.
  -- A tie that can no longer be looked up (its row is being deleted) counts as
  -- private: the cautious reading.
  if (v_acct_changed and old.account_id is not null and not exists (
        select 1 from public.accounts a
          join public.source_space_links l on l.financial_source_id = a.financial_source_id
         where a.id = old.account_id and l.workspace_id = new.workspace_id
           and l.status = 'active' and l.visibility_mode in ('share_transactions', 'share_account')))
     or (v_txn_changed and old.source_transaction_id is not null and not exists (
        select 1 from public.transactions t
          join public.source_space_links l on l.financial_source_id = t.financial_source_id
         where t.id = old.source_transaction_id and l.workspace_id = new.workspace_id
           and l.status = 'active' and l.visibility_mode in ('share_transactions', 'share_account'))) then
    new.private_to_creator := true;
  end if;
  return new;
end;
$$;
comment on function public.guard_recurring_ties() is
  'Trigger: a recurring payment may only be tied to money its editor can see; a lost private tie makes it private to its creator (households).';
revoke all on function public.guard_recurring_ties() from public, anon, authenticated;

create trigger guard_recurring_ties
  before insert or update of account_id, source_transaction_id on public.recurring_payments
  for each row execute function public.guard_recurring_ties();

-- ---------------------------------------------------------------------------
-- Row policies
-- ---------------------------------------------------------------------------
drop policy recurring_payments_select_member on public.recurring_payments;
drop policy recurring_payments_insert_member on public.recurring_payments;
drop policy recurring_payments_update_member on public.recurring_payments;
drop policy recurring_payments_delete_member on public.recurring_payments;

create policy recurring_payments_select_visible on public.recurring_payments
  for select to authenticated
  using (
    public.is_workspace_member(workspace_id)
    and public.can_view_recurring_payment(workspace_id, account_id, source_transaction_id, created_by, private_to_creator)
  );
create policy recurring_payments_insert_member on public.recurring_payments
  for insert to authenticated
  with check (
    public.is_workspace_member(workspace_id, 'member')
    and created_by = (select auth.uid())
    and not private_to_creator
  );
create policy recurring_payments_update_visible on public.recurring_payments
  for update to authenticated
  using (
    public.is_workspace_member(workspace_id, 'member')
    and public.can_view_recurring_payment(workspace_id, account_id, source_transaction_id, created_by, private_to_creator)
  )
  with check (public.is_workspace_member(workspace_id, 'member'));
create policy recurring_payments_delete_visible on public.recurring_payments
  for delete to authenticated
  using (
    public.is_workspace_member(workspace_id, 'member')
    and public.can_view_recurring_payment(workspace_id, account_id, source_transaction_id, created_by, private_to_creator)
  );

-- ---------------------------------------------------------------------------
-- Reminders: re-issued from 20270321000000. Only the recipient choice changes:
-- the creator if they can still act on it; else the owners who can see it.
-- ---------------------------------------------------------------------------
create or replace function public.run_recurring_payment_reminders(
  p_now timestamptz default now(),
  p_workspaces uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (p_now at time zone 'Africa/Kigali')::date;
  r record;
  v_days integer;
  v_stage text;
  v_title text;
  v_body text;
  v_users uuid[];
  v_sent integer := 0;
  v_checked integer := 0;
begin
  for r in
    select rp.id, rp.workspace_id, rp.name, rp.direction, rp.next_due_date,
           rp.reminder_days_before, rp.created_by, rp.account_id, rp.source_transaction_id, rp.private_to_creator
    from public.recurring_payments rp
    where rp.status = 'active'
      and rp.reminder_days_before is not null
      and rp.next_due_date between v_today - 2 and v_today + rp.reminder_days_before
      and (p_workspaces is null or rp.workspace_id = any(p_workspaces))
  loop
    v_checked := v_checked + 1;
    v_days := r.next_due_date - v_today;
    v_stage := case when v_days > 0 then 'ahead' else 'due' end;

    if r.direction = 'in' then
      v_title := case
        when v_days > 1 then format('%s is expected in %s days', r.name, v_days)
        when v_days = 1 then format('%s is expected tomorrow', r.name)
        when v_days = 0 then format('%s is expected today', r.name)
        else format('%s was expected %s', r.name, case when v_days = -1 then 'yesterday' else -v_days || ' days ago' end)
      end;
      v_body := 'Mark it received in OneLedger once it arrives.';
    else
      v_title := case
        when v_days > 1 then format('%s is due in %s days', r.name, v_days)
        when v_days = 1 then format('%s is due tomorrow', r.name)
        when v_days = 0 then format('%s is due today', r.name)
        else format('%s was due %s', r.name, case when v_days = -1 then 'yesterday' else -v_days || ' days ago' end)
      end;
      v_body := 'Open OneLedger to pay it now, or mark it paid.';
    end if;

    select array[m.user_id] into v_users
    from public.workspace_memberships m
    where m.workspace_id = r.workspace_id and m.user_id = r.created_by
      and m.status = 'active' and m.role in ('owner', 'admin', 'member');
    if v_users is null then
      select array_agg(m.user_id) into v_users
      from public.workspace_memberships m
      where m.workspace_id = r.workspace_id and m.status = 'active' and m.role = 'owner'
        and public.recurring_payment_visible_to(m.user_id, r.workspace_id, r.account_id, r.source_transaction_id,
                                            r.created_by, r.private_to_creator);
    end if;
    continue when v_users is null;

    v_sent := v_sent + public.enqueue_notification_once(
      r.workspace_id, v_users, 'recurring.due', v_title, v_body,
      'recurring_payment', r.id,
      'recurring:' || r.id || ':' || r.next_due_date || ':' || v_stage,
      jsonb_build_object('stage', v_stage, 'due_date', r.next_due_date),
      null
    );
  end loop;
  return jsonb_build_object('today', v_today, 'checked', v_checked, 'sent', v_sent);
end;
$$;
revoke all on function public.run_recurring_payment_reminders(timestamptz, uuid[]) from public, anon, authenticated;
grant execute on function public.run_recurring_payment_reminders(timestamptz, uuid[]) to service_role;

-- ---------------------------------------------------------------------------
-- Withdraw reminders that no longer apply
-- ---------------------------------------------------------------------------
create function public.withdraw_recurring_reminders()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE'
     or new.next_due_date is distinct from old.next_due_date
     or new.status <> 'active'
     or new.reminder_days_before is null then
    delete from public.notifications n
     where n.event_key = 'recurring.due'
       and n.resource_type = 'recurring_payment'
       and n.resource_id = old.id;
  end if;
  return null;
end;
$$;
comment on function public.withdraw_recurring_reminders() is
  'Trigger: takes a recurring payment''s due reminders out of the inbox once it is paid or skipped (its date moves), paused, ended, set to no reminders, or deleted.';
revoke all on function public.withdraw_recurring_reminders() from public, anon, authenticated;

create trigger withdraw_recurring_reminders
  after update of next_due_date, status, reminder_days_before or delete on public.recurring_payments
  for each row execute function public.withdraw_recurring_reminders();

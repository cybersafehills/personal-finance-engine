-- "Check this": a message that almost certainly moved the person's money, but
-- that OneLedger could not read with certainty. The person says what it was.
--
-- * Never a transaction, a balance or a report figure until they answer.
-- * Only the person whose phone sent it can see it: the text shows a balance,
--   which other members of a shared Space may not be allowed to see.
-- * No table access for the app at all; only the three functions below.
-- * The message readers decide WHAT deserves a question
--   (functions/_shared/message-reader/triage.ts). open_message_check decides
--   whether asking now would be a false alarm.

create table public.message_checks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  owner_user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  momo_message_id uuid not null unique references public.momo_messages (id) on delete cascade,
  reason text not null check (reason in
    ('unclear_outcome', 'money_returned', 'loan', 'unclear_details', 'which_wallet')),
  -- What could be made out. A suggestion for the form, never recorded as is.
  amount_rwf bigint check (amount_rwf > 0),
  direction text check (direction in ('in', 'out')),
  counterparty_name text,
  occurred_at timestamptz not null,
  status text not null default 'open' check (status in
    ('open', 'recorded', 'not_completed', 'not_transaction')),
  transaction_id uuid references public.transactions (id) on delete set null,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  check ((status = 'open') = (answered_at is null))
);
comment on table public.message_checks is
  'Messages the person is asked about because they could not be read with certainty. Not financial records: nothing reads them for a balance, budget, report or export.';

create index message_checks_open on public.message_checks (owner_user_id, workspace_id, created_at desc)
  where status = 'open';
create index message_checks_workspace on public.message_checks (workspace_id);
create index message_checks_account on public.message_checks (account_id);
create index message_checks_transaction on public.message_checks (transaction_id);

alter table public.message_checks enable row level security;
select public.enforce_session_assurance_on('public.message_checks');
revoke all on public.message_checks from public, anon, authenticated;
grant select, insert, update, delete on public.message_checks to service_role;

-- Already in the ledger? Two messages often report one payment. Money that came
-- back has the amount of the payment it undoes, so there the direction counts.
create or replace function public.message_check_is_recorded(
  p_workspace_id uuid, p_amount bigint, p_direction text, p_reason text, p_at timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_amount is not null and exists (
    select 1 from public.transactions t
    where t.workspace_id = p_workspace_id
      and p_amount in (t.amount_rwf, t.amount_rwf + t.fee_rwf)
      and t.occurred_at between p_at - interval '30 minutes' and p_at + interval '30 minutes'
      and t.status = 'success'
      and (p_direction is null or t.direction = p_direction)
      and (p_reason <> 'money_returned' or t.direction = 'in')
  );
$$;
revoke all on function public.message_check_is_recorded(uuid, bigint, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.message_check_is_recorded(uuid, bigint, text, text, timestamptz) to service_role;

-- Called by the message readers. Returns null when asking would be a false alarm.
create or replace function public.open_message_check(
  p_momo_message_id uuid,
  p_reason text,
  p_amount bigint default null,
  p_direction text default null,
  p_counterparty text default null,
  p_occurred_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_message public.momo_messages;
  v_account public.accounts;
  v_owner uuid;
  v_at timestamptz;
  v_id uuid;
begin
  select * into v_message from public.momo_messages where id = p_momo_message_id;
  if not found or v_message.processing_status <> 'needs_review' then return null; end if;

  select a.* into v_account
  from public.ingestion_connections c
  join public.accounts a on a.id = c.account_id
  where c.id = v_message.ingestion_connection_id
    and a.is_active and a.archived_at is null and a.workspace_id is not null;
  if not found then return null; end if;

  -- The phone's owner; for a wallet with no recorded owner, the Space's only one.
  select owner_user_id into v_owner from public.financial_sources where id = v_account.financial_source_id;
  if v_owner is null then
    select case when count(*) = 1 then (array_agg(m.user_id))[1] end into v_owner
    from public.workspace_memberships m
    where m.workspace_id = v_account.workspace_id and m.status = 'active';
  end if;
  if v_owner is null then return null; end if;

  v_at := coalesce(p_occurred_at, v_message.device_received_at, v_message.server_received_at);
  if v_at < now() - interval '3 days' or v_at > now() + interval '1 day' then return null; end if;

  -- One at a time per person, so the counts below cannot race.
  perform pg_advisory_xact_lock(hashtextextended('message_check:' || v_owner::text, 0));

  if public.message_check_is_recorded(v_account.workspace_id, p_amount, p_direction, p_reason, v_at) then
    return null;
  end if;
  if p_amount is not null and exists (
    select 1 from public.message_checks k
    where k.owner_user_id = v_owner and k.workspace_id = v_account.workspace_id
      and k.amount_rwf = p_amount and k.reason = p_reason
      and k.occurred_at between v_at - interval '30 minutes' and v_at + interval '30 minutes'
  ) then return null; end if;
  if (
    select count(*) from public.message_checks k
    where k.owner_user_id = v_owner and k.status = 'open'
      and k.created_at > now() - interval '14 days'
  ) >= 5 then return null; end if;

  insert into public.message_checks (
    workspace_id, owner_user_id, account_id, momo_message_id, reason,
    amount_rwf, direction, counterparty_name, occurred_at
  ) values (
    v_account.workspace_id, v_owner, v_account.id, p_momo_message_id, p_reason,
    p_amount, p_direction, left(nullif(btrim(p_counterparty), ''), 120), v_at
  )
  on conflict (momo_message_id) do nothing
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.open_message_check(uuid, text, bigint, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.open_message_check(uuid, text, bigint, text, text, timestamptz) to service_role;

-- The caller's own open questions in one Space, newest first. A payment that
-- was recorded meanwhile (by a later message or by hand) is no longer asked.
create or replace function public.list_message_checks(p_workspace_id uuid)
returns table (
  id uuid, account_id uuid, reason text, amount_rwf bigint, direction text,
  counterparty_name text, occurred_at timestamptz, message text
)
language sql
stable
security definer
set search_path = public
as $$
  select k.id, k.account_id, k.reason, k.amount_rwf, k.direction,
         k.counterparty_name, k.occurred_at,
         -- A prepaid token is as good as cash: long codes are never shown.
         regexp_replace(m.raw_message, '\d(?:[ -]?\d){15,}', '••••', 'g')
  from public.message_checks k
  join public.momo_messages m on m.id = k.momo_message_id
  where k.workspace_id = p_workspace_id
    and k.owner_user_id = auth.uid()
    and public.is_workspace_member(p_workspace_id, 'owner')
    and k.status = 'open'
    -- Read after all (a later rule, or a second look): it is in the ledger now.
    and m.processing_status = 'needs_review'
    and k.created_at > now() - interval '14 days'
    and not public.message_check_is_recorded(k.workspace_id, k.amount_rwf, k.direction, k.reason, k.occurred_at)
  order by k.occurred_at desc
  limit 5;
$$;
revoke all on function public.list_message_checks(uuid) from public, anon;
grant execute on function public.list_message_checks(uuid) to authenticated;

-- "It did not go through" / "It is not a transaction". Closed for good.
create or replace function public.dismiss_message_check(p_id uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_check public.message_checks;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_answer is null or p_answer not in ('not_completed', 'not_transaction') then
    raise exception 'invalid_answer';
  end if;
  select * into v_check from public.message_checks
  where id = p_id and owner_user_id = auth.uid() for update;
  if not found or not public.is_workspace_member(v_check.workspace_id, 'owner') then
    raise exception 'not_found_or_forbidden';
  end if;
  if v_check.status = p_answer then return; end if;
  if v_check.status <> 'open' then raise exception 'already_answered'; end if;
  -- Locked, so the reader cannot record the same message at the same moment.
  perform 1 from public.momo_messages
  where id = v_check.momo_message_id and processing_status = 'needs_review' for update;
  if not found then raise exception 'already_answered'; end if;
  update public.message_checks set status = p_answer, answered_at = now() where id = p_id;
  -- Not 'needs_review' any more, so the reader never takes it up again.
  update public.momo_messages set processing_status = 'rejected' where id = v_check.momo_message_id;
end;
$$;
revoke all on function public.dismiss_message_check(uuid, text) from public, anon;
grant execute on function public.dismiss_message_check(uuid, text) to authenticated;

-- "Yes, it happened": the entry the person confirmed and the answer are saved
-- together or not at all. The entry itself goes through the same audited path,
-- with the same checks and the same safe retries, as one typed by hand.
create or replace function public.record_message_check(
  p_id uuid,
  p_op_id uuid,
  p_transaction_id uuid,
  p_account_id uuid,
  p_transaction_type text,
  p_direction text,
  p_amount_minor bigint,
  p_fee_minor bigint,
  p_counterparty_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_check public.message_checks;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into v_check from public.message_checks
  where id = p_id and owner_user_id = auth.uid() for update;
  if not found or not public.is_workspace_member(v_check.workspace_id, 'owner') then
    raise exception 'not_found_or_forbidden';
  end if;
  if v_check.status = 'recorded' and v_check.transaction_id = p_transaction_id then
    return p_transaction_id;
  end if;
  if v_check.status <> 'open' then raise exception 'already_answered'; end if;
  -- Locked, so the reader cannot record the same message at the same moment.
  perform 1 from public.momo_messages
  where id = v_check.momo_message_id and processing_status = 'needs_review' for update;
  if not found then raise exception 'already_answered'; end if;
  if not exists (
    select 1 from public.accounts where id = p_account_id and workspace_id = v_check.workspace_id
  ) then raise exception 'not_found_or_forbidden'; end if;

  perform public.sync_create_manual_transaction(
    p_op_id, p_transaction_id, p_account_id, p_transaction_type, p_direction,
    p_amount_minor, p_fee_minor, least(v_check.occurred_at, now()), p_counterparty_name, null
  );
  update public.message_checks
  set status = 'recorded', answered_at = now(), transaction_id = p_transaction_id
  where id = p_id;
  update public.momo_messages set processing_status = 'processed' where id = v_check.momo_message_id;
  return p_transaction_id;
end;
$$;
revoke all on function public.record_message_check(uuid, uuid, uuid, uuid, text, text, bigint, bigint, text) from public, anon;
grant execute on function public.record_message_check(uuid, uuid, uuid, uuid, text, text, bigint, bigint, text) to authenticated;

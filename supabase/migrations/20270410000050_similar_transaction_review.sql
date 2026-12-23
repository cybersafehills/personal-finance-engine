-- One payment recorded twice from different places (OL-IOS-010).
--
-- dedupe_fingerprint only matches rows from the same source, payee and minute,
-- so a typed entry and the captured message for the same payment were both
-- counted with no question asked. After every insert, the nearest similar row
-- from a different kind of source is now offered for review. Nothing is merged
-- or dropped: two real payments of the same amount are common.
--
-- The less detailed row is the one flagged, whichever arrived first, so
-- "Merge" keeps the row with the provider's fee, balance and id:
--   captured message or card  >  statement or file import  >  typed by hand
--
-- Additive: one nullable column, one index, one trigger, and
-- space_duplicate_review re-issued with the same signature and columns.
-- Existing rows are not re-examined.
--
-- Rollback: drop triggers flag_similar_transaction, flag_similar_transaction_on_restore
-- and release_similar_on_void
-- on public.transactions; drop their two functions; re-run space_duplicate_review
-- from 20260922000000.

alter table public.transactions
  add column similar_transaction_id uuid
    references public.transactions (id) on delete set null;

comment on column public.transactions.similar_transaction_id is
  'The better-documented row this one may repeat (flag_similar_transaction). Kept after the person decides; dedupe_state says what they decided.';

create index idx_transactions_similar
  on public.transactions (similar_transaction_id)
  where similar_transaction_id is not null;

create function public.flag_similar_transaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rank int := case new.source when 'manual' then 1 when 'statement' then 2 when 'import' then 2 else 3 end;
  v_new_ref text := lower(regexp_replace(coalesce(
    case when new.source in ('statement', 'import') then new.counterparty_reference
         else new.external_transaction_id end, ''), '[^A-Za-z0-9]', '', 'g'));
  v_source_linked boolean;
  v_provider text;
  v_household boolean;
  v_other uuid;
  v_other_rank int;
  v_flagged uuid;
  v_kept uuid;
begin
  -- Two similar rows saved at the same moment must see each other. The lock is
  -- per amount, not per Space: it is held until commit, and a long statement
  -- import must not make every other payment in the Space wait for it.
  perform pg_advisory_xact_lock(hashtextextended(
    'similar:' || new.workspace_id::text || ':' || new.direction || ':' || new.currency || ':' || new.amount_rwf::text, 0));

  select a.financial_source_id is not null, a.provider, w.kind = 'household'
    into v_source_linked, v_provider, v_household
  from public.accounts a
  join public.workspaces w on w.id = new.workspace_id
  where a.id = new.account_id;

  select c.id, c.rank into v_other, v_other_rank
  from (
    select t.id, t.amount_rwf, t.occurred_at, t.counterparty_name, t.dedupe_state, t.source,
      case t.source when 'manual' then 1 when 'statement' then 2 when 'import' then 2 else 3 end as rank,
      lower(regexp_replace(coalesce(
        case when t.source in ('statement', 'import') then t.counterparty_reference
             else t.external_transaction_id end, ''), '[^A-Za-z0-9]', '', 'g')) as ref
    from public.transactions t
    join public.accounts a on a.id = t.account_id
    where t.workspace_id = new.workspace_id
      and t.id <> new.id
      and t.occurred_at between new.occurred_at - interval '3 days' and new.occurred_at + interval '3 days'
      and (
        t.account_id = new.account_id
        -- A wallet not linked to any source may be the captured one under
        -- another name. Not in a household, where wallets belong to different
        -- people and may be private.
        or (not v_household and a.provider = v_provider
            and (a.financial_source_id is null or not v_source_linked))
      )
      and t.direction = new.direction
      and t.currency = new.currency
      -- Together these also leave out rows the person has removed (voided).
      and t.status = 'success'
      and t.dedupe_state in ('unique', 'possible_duplicate')
  ) c
  cross join lateral (
    select v_new_ref <> '' and c.ref = v_new_ref and c.rank > 1 and v_rank > 1 as same_ref
  ) r
  where c.rank <> v_rank
    -- The row to be flagged must not already be waiting for an answer.
    and (c.rank > v_rank or c.dedupe_state = 'unique')
    and (
      r.same_ref
      or (
        c.amount_rwf = new.amount_rwf
        and case
          -- People type a rough time: "yesterday", or a day with no time (noon).
          when 1 in (c.rank, v_rank) then
            c.occurred_at between new.occurred_at - interval '12 hours' and new.occurred_at + interval '12 hours'
            or (c.occurred_at at time zone 'Africa/Kigali')::date = (new.occurred_at at time zone 'Africa/Kigali')::date
          -- A statement line with no time is stored at midnight UTC of its day.
          when (case when v_rank = 2 then new.occurred_at else c.occurred_at end) at time zone 'UTC'
               = date_trunc('day', (case when v_rank = 2 then new.occurred_at else c.occurred_at end) at time zone 'UTC') then
            (c.occurred_at at time zone 'Africa/Kigali')::date = (new.occurred_at at time zone 'Africa/Kigali')::date
          else
            c.occurred_at between new.occurred_at - interval '3 hours' and new.occurred_at + interval '3 hours'
        end
        -- Two different numbers of the same form are two different payments.
        and not (
          v_new_ref ~ '^[0-9]{6,}$' and c.ref ~ '^[0-9]{6,}$'
          and length(v_new_ref) = length(c.ref) and v_new_ref <> c.ref
        )
        -- One question per payment and kind of source: a second equal payment
        -- is not matched to a row that already has its counterpart.
        and not exists (
          select 1 from public.transactions x
          where x.similar_transaction_id = case when c.rank > v_rank then c.id else new.id end
            -- Really merged: a row the person removed does not count.
            and (x.dedupe_state = 'possible_duplicate' or x.merged_into_transaction_id is not null)
            and x.source = case when c.rank > v_rank then new.source else c.source end
        )
      )
    )
  order by
    r.same_ref desc,
    (lower(btrim(coalesce(c.counterparty_name, ''))) = lower(btrim(coalesce(new.counterparty_name, '')))) desc,
    abs(extract(epoch from c.occurred_at - new.occurred_at)),
    c.id
  limit 1;

  if v_other is null then
    return null;
  end if;

  if v_other_rank > v_rank then
    v_flagged := new.id;
    v_kept := v_other;
  else
    v_flagged := v_other;
    v_kept := new.id;
  end if;

  update public.transactions
  set dedupe_state = 'possible_duplicate',
      similar_transaction_id = v_kept
  where id = v_flagged;

  return null;
exception when others then
  -- Advisory only: a payment is always saved, even if this check fails.
  raise warning 'flag_similar_transaction: %', sqlstate;
  return null;
end;
$$;

comment on function public.flag_similar_transaction is
  'After insert on transactions: offers the nearest similar row from another kind of source as a possible duplicate. Same Space, same account (or an unlinked one of the same provider), direction and currency, and either the same provider reference or the same amount close in time. Never merges, drops or blocks.';

revoke all on function public.flag_similar_transaction() from public, anon, authenticated;

create trigger flag_similar_transaction
  after insert on public.transactions
  for each row
  when (new.status = 'success' and new.dedupe_state in ('unique', 'possible_duplicate')
        and new.workspace_id is not null and new.amount_rwf > 0)
  execute function public.flag_similar_transaction();

-- Putting a removed (voided) transaction back is a new arrival as far as this
-- check goes: a message for the same payment may have come in meanwhile, and
-- it could not see the removed row. Needs the void columns of 20270409000000.
create trigger flag_similar_transaction_on_restore
  after update of voided_at on public.transactions
  for each row
  when (old.voided_at is not null and new.voided_at is null
        and new.status = 'success' and new.dedupe_state in ('unique', 'possible_duplicate')
        and new.workspace_id is not null and new.amount_rwf > 0)
  execute function public.flag_similar_transaction();

-- Removing (voiding) the row a flagged one points at answers the question: the
-- flagged row is the only record left, so it stops waiting for a card that can
-- no longer be shown. Needs the void columns of 20270409000000.
create function public.release_similar_on_void()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.transactions
  set dedupe_state = 'unique'
  where similar_transaction_id = new.id
    and dedupe_state = 'possible_duplicate';
  return null;
end;
$$;

comment on function public.release_similar_on_void is
  'After a transaction is voided: rows flagged as possibly repeating it are ordinary entries again.';

revoke all on function public.release_similar_on_void() from public, anon, authenticated;

create trigger release_similar_on_void
  after update of voided_at on public.transactions
  for each row
  when (old.voided_at is null and new.voided_at is not null)
  execute function public.release_similar_on_void();

-- Same signature and columns as 20260922000000. A linked pair is returned under
-- its own key; clusters that share a fingerprint are unchanged.
create or replace function public.space_duplicate_review(
  p_workspace_id uuid
)
returns table (
  fingerprint text,
  transaction_id uuid,
  dedupe_state text,
  counterparty text,
  amount_minor bigint,
  currency text,
  direction text,
  occurred_at timestamptz,
  source text,
  financial_source_id uuid,
  category text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  with visible as (
    -- Every non-merged transaction in this Space the caller may see.
    -- can_view_source_in_space() already folds in the membership check
    -- (and, for a household, per-source visibility); the auth.uid() null
    -- branch is the service_role reconciler path.
    select t.*
    from public.transactions t
    where t.workspace_id = p_workspace_id
      and t.dedupe_state <> 'merged'
      and (
        auth.uid() is null
        or public.can_view_source_in_space(t.financial_source_id, t.workspace_id)
      )
  ),
  flagged as (
    select distinct v.dedupe_fingerprint as fp
    from visible v
    where v.dedupe_state = 'possible_duplicate'
      and v.similar_transaction_id is null
      and v.dedupe_fingerprint is not null
  ),
  pairs as (
    -- If the row it was linked to has since been merged, follow it.
    select v.id as flagged_id, kept.id as kept_id
    from visible v
    join public.transactions linked on linked.id = v.similar_transaction_id
    join visible kept on kept.id = coalesce(linked.merged_into_transaction_id, linked.id)
    where v.dedupe_state = 'possible_duplicate'
      and kept.id <> v.id
  ),
  members as (
    select v.dedupe_fingerprint as fp, v.id
    from visible v
    join flagged f on f.fp = v.dedupe_fingerprint
    union
    select 'similar:' || p.kept_id::text, p.kept_id from pairs p
    union
    select 'similar:' || p.kept_id::text, p.flagged_id from pairs p
  )
  select
    m.fp,
    v.id,
    v.dedupe_state,
    v.counterparty_name,
    v.amount_rwf,
    v.currency,
    v.direction,
    v.occurred_at,
    v.source,
    v.financial_source_id,
    v.category,
    v.created_at
  from members m
  join visible v on v.id = m.id
  order by m.fp, v.occurred_at, v.created_at;
$$;

comment on function public.space_duplicate_review is
  'Review feed for a Space''s possible-duplicate transactions the caller can see: rows sharing a fingerprint with a possible_duplicate row, and pairs linked by similar_transaction_id. Group by fingerprint to render one card per cluster. Member-gated read; merge/dismiss still need transaction.categorize.';

revoke all on function public.space_duplicate_review(uuid) from public;
grant execute on function public.space_duplicate_review(uuid) to authenticated, service_role;

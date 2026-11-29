-- Sender profile photos on payment-request transfers
-- (docs/transfer-profile-photos.md).
--
-- OneLedger moves no money (ADR 0001) and has no transfer between two of its
-- users. The one place both sides can be resolved is a payment request: the
-- request (found from its secret token's digest) names the recipient's Space,
-- the signed-in caller is the payer, and the recipient later links their own
-- incoming transaction to the request.
--
-- A link can be forwarded and "I sent it" is only a tap, so neither is enough
-- to put a face on someone's incoming money. A photo is released only when ALL
-- of these hold, evaluated again on every read:
--   * the recipient linked a settled incoming transaction to the request;
--   * exactly ONE payer has an intent for that request that is successful AND
--     verified against their own captured-message (source 'mtn_momo')
--     outgoing transaction: same amount, sent to the request's number, within five
--     minutes of the recipient's transaction;
--   * that payer chose to share, once, at hand-off, and has not revoked it;
--   * the payer still has a saved photo, an active profile and their own
--     personal Space as the sending identity.
-- Anything else yields no photo. No copy of any image is made: the current
-- avatar is read from the existing private bucket by the server, and the
-- bucket's owner-only policies are unchanged.

create table public.payment_request_payers (
  id uuid primary key default gen_random_uuid(),
  payment_request_id uuid not null references public.payment_requests (id) on delete cascade,
  payment_intent_id uuid not null references public.payment_intents (id) on delete cascade,
  payer_user_id uuid not null references auth.users (id) on delete cascade,
  -- NULL = no choice recorded yet (grants nothing). Written once, at hand-off.
  share_photo boolean,
  chosen_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint payment_request_payers_intent_unique unique (payment_intent_id),
  constraint payment_request_payers_choice_consistent check ((share_photo is null) = (chosen_at is null))
);
create index idx_payment_request_payers_request on public.payment_request_payers (payment_request_id);
create index idx_payment_request_payers_payer on public.payment_request_payers (payer_user_id);

comment on table public.payment_request_payers is
  'Which signed-in user prepared which payment intent for a payment request, and their write-once choice to share their profile photo on it. Written only by SECURITY DEFINER functions. The payer may read their own rows; the request owner has no access.';

alter table public.payment_request_payers enable row level security;
create policy payment_request_payers_select_own on public.payment_request_payers
  for select to authenticated using (payer_user_id = (select auth.uid()));
revoke all on public.payment_request_payers from public, anon, authenticated;
grant select on public.payment_request_payers to authenticated;
grant select, insert, update, delete on public.payment_request_payers to service_role;

-- ---------------------------------------------------------------------------
-- The verification rule below is only as good as the evidence it reads, and
-- `authenticated` holds table-wide UPDATE on transactions (Phase B), so a
-- member could rewrite a captured payment's number, amount, time or source
-- through the API. Direct client writes to those columns are refused. Category,
-- notes and other user fields are unaffected, and so are SECURITY DEFINER
-- functions and the service role (current_user is not the client role there).
-- No web, mobile or edge code updates these columns directly.
-- ---------------------------------------------------------------------------
create function public.guard_transaction_evidence()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and (
       new.momo_message_id is distinct from old.momo_message_id
    or new.external_transaction_id is distinct from old.external_transaction_id
    or new.workspace_id is distinct from old.workspace_id
    or new.source is distinct from old.source
    or new.direction is distinct from old.direction
    or new.status is distinct from old.status
    or new.currency is distinct from old.currency
    or new.amount_rwf is distinct from old.amount_rwf
    or new.counterparty_reference is distinct from old.counterparty_reference
    or new.occurred_at is distinct from old.occurred_at
  ) then
    raise exception 'permission denied: captured transaction evidence is read-only'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_transaction_evidence() from public, anon, authenticated;
create trigger guard_transaction_evidence
  before update on public.transactions
  for each row execute function public.guard_transaction_evidence();

-- ---------------------------------------------------------------------------
-- May this user's own photo be shown for a payment made from this Space? Only
-- their personal Space presents THEM as the sender. A household or
-- organization Space has no avatar of its own, and the operator's personal
-- photo stays private.
-- ---------------------------------------------------------------------------
create function public._payment_photo_sender_eligible(p_user_id uuid, p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    join public.workspace_memberships m
      on m.user_id = p.id and m.workspace_id = p_workspace_id
     and m.status = 'active' and m.role = 'owner'
    join public.workspaces w on w.id = m.workspace_id and w.kind = 'personal'
    where p.id = p_user_id
      and p.status = 'active'
      and p.profile_avatar->>'kind' = 'photo'
      and p.profile_avatar->>'path' ~ ('^' || p.id::text || '/[0-9a-f-]{36}[.]jpg$')
  );
$$;
revoke all on function public._payment_photo_sender_eligible(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Prepare the payer's own draft intent for a request. The recipient, amount and
-- destination come from the request row found by token digest - whatever the
-- caller put in the payload for those is overwritten. Idempotent on
-- (payer Space, key): a retry returns the same intent, even after the request
-- has closed.
-- ---------------------------------------------------------------------------
create function public.create_payment_request_intent(p_token_hash text, payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.payment_requests%rowtype;
  v_uid uuid := auth.uid();
  v_ws uuid := (payload->>'workspace_id')::uuid;
  v_key text := nullif(payload->>'idempotency_key', '');
  v_account uuid := nullif(payload->>'source_account_id', '')::uuid;
  v_existing uuid;
  v_payload jsonb;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_workspace_member(v_ws, 'member') then
    raise exception 'not_authorized: not a member of this workspace' using errcode = 'insufficient_privilege';
  end if;
  if v_key is null or length(v_key) not between 8 and 100 then
    raise exception 'idempotency_key_required' using errcode = '22023';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'payment_request_not_found' using errcode = 'P0002';
  end if;

  -- Serialises concurrent submissions for one request.
  select * into r from public.payment_requests where token_hash = p_token_hash for update;
  if not found then
    raise exception 'payment_request_not_found' using errcode = 'P0002';
  end if;

  select i.id into v_existing from public.payment_intents i
   where i.workspace_id = v_ws and i.idempotency_key = v_key;
  if found then
    if not exists (
      select 1 from public.payment_request_payers p
      where p.payment_intent_id = v_existing and p.payment_request_id = r.id and p.payer_user_id = v_uid
    ) then
      raise exception 'idempotency_conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('id', v_existing, 'existed', true);
  end if;

  if r.status <> 'open' or r.expires_at <= now() or r.currency <> 'RWF' then
    raise exception 'payment_request_unavailable' using errcode = '22023';
  end if;
  -- Anyone who belongs to the requesting Space is on the receiving side.
  if public.is_workspace_member(r.workspace_id) then
    raise exception 'own_payment_request' using errcode = '22023';
  end if;
  if v_account is not null and not exists (
    select 1 from public.accounts a
    where a.id = v_account and a.workspace_id = v_ws and a.is_active
      and public.can_view_source_in_space(a.financial_source_id, v_ws)
  ) then
    raise exception 'invalid_account' using errcode = '22023';
  end if;

  v_payload := (payload - 'trusted_recipient_id' - 'template_id' - 'budget_id' - 'category' - 'note'
                        - 'meter_number' - 'billing_reference' - 'government_reference')
    || jsonb_build_object(
      'workspace_id', v_ws,
      'idempotency_key', v_key,
      'amount_minor', r.amount_minor,
      'currency', r.currency,
      'payment_type', case r.destination_type when 'momo_phone' then 'pay_person' else 'pay_merchant' end,
      'recipient_kind', case r.destination_type when 'momo_phone' then 'phone' else 'merchant' end,
      'recipient_name', r.recipient_display,
      'recipient_msisdn_normalized', case when r.destination_type = 'momo_phone' then r.destination_value end,
      'recipient_msisdn_masked', case when r.destination_type = 'momo_phone'
         then '•••• ••• ' || right(r.destination_value, 4) end,
      'merchant_code', case when r.destination_type = 'merchant_code' then r.destination_value end,
      'source', 'assisted'
    );

  v_result := public.create_payment_intent(v_payload);
  insert into public.payment_request_payers (payment_request_id, payment_intent_id, payer_user_id)
  values (r.id, (v_result->>'id')::uuid, v_uid);

  return jsonb_build_object('id', (v_result->>'id')::uuid, 'existed', false);
end;
$$;
revoke all on function public.create_payment_request_intent(text, jsonb) from public, anon;
grant execute on function public.create_payment_request_intent(text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- What the payer's review screen may offer for an intent. NULL for anything
-- that isn't the caller's own payment-request intent. A merchant-code payment
-- can never be verified against a phone number, so it offers no sharing.
-- ---------------------------------------------------------------------------
create function public.payment_request_photo_option(p_intent_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'can_share', p.chosen_at is null
      and r.destination_type = 'momo_phone'
      and public._payment_photo_sender_eligible(p.payer_user_id, i.workspace_id),
    'choice', p.share_photo,
    'revoked', p.revoked_at is not null,
    'recipient', r.recipient_display
  )
  from public.payment_request_payers p
  join public.payment_intents i on i.id = p.payment_intent_id
  join public.payment_requests r on r.id = p.payment_request_id
  where p.payment_intent_id = p_intent_id
    and p.payer_user_id = auth.uid()
    and public.is_workspace_member(i.workspace_id, 'member');
$$;
revoke all on function public.payment_request_photo_option(uuid) from public, anon;
grant execute on function public.payment_request_photo_option(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Record the choice, once. The first call wins; later calls change nothing and
-- return what was recorded. Records false when there is no eligible photo right
-- now, or when the payment is already past hand-off, so uploading one later
-- never switches sharing on for this payment.
-- ---------------------------------------------------------------------------
create function public.set_payment_request_photo_choice(p_intent_id uuid, p_share boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.payment_request_payers%rowtype;
  v_ws uuid;
  v_dest text;
  v_state text;
  v_share boolean;
begin
  select * into v_row from public.payment_request_payers
   where payment_intent_id = p_intent_id and payer_user_id = auth.uid() for update;
  if not found then
    return null; -- not a payment-request intent of the caller's: nothing to record
  end if;
  select i.workspace_id, r.destination_type, i.state into v_ws, v_dest, v_state
    from public.payment_intents i
    join public.payment_requests r on r.id = v_row.payment_request_id
   where i.id = p_intent_id;
  if not public.is_workspace_member(v_ws, 'member') then
    raise exception 'not_authorized' using errcode = 'insufficient_privilege';
  end if;
  if v_row.chosen_at is not null then
    return v_row.share_photo;
  end if;

  -- The choice belongs to the submission: once the payment has settled or
  -- closed, a first choice can only be "no".
  v_share := coalesce(p_share, false)
    and v_state in ('draft', 'initiated', 'awaiting_verification')
    and v_dest = 'momo_phone'
    and public._payment_photo_sender_eligible(v_row.payer_user_id, v_ws);
  update public.payment_request_payers
     set share_photo = v_share, chosen_at = now()
   where id = v_row.id;
  return v_share;
end;
$$;
revoke all on function public.set_payment_request_photo_choice(uuid, boolean) from public, anon;
grant execute on function public.set_payment_request_photo_choice(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Revocation. Permanent: nothing ever clears revoked_at.
-- ---------------------------------------------------------------------------
create function public.revoke_my_shared_photos()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  update public.payment_request_payers
     set revoked_at = now()
   where payer_user_id = auth.uid() and share_photo and revoked_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.revoke_my_shared_photos() from public, anon;
grant execute on function public.revoke_my_shared_photos() to authenticated;

-- Removing the photo, or the profile stopping being active, ends every grant
-- made so far. Replacing one photo with another does not.
create function public.revoke_photo_shares_on_profile_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (old.profile_avatar->>'kind' = 'photo' and new.profile_avatar->>'kind' is distinct from 'photo')
     or (old.status = 'active' and new.status is distinct from 'active') then
    update public.payment_request_payers
       set revoked_at = now()
     where payer_user_id = new.id and share_photo and revoked_at is null;
  end if;
  return new;
end;
$$;
revoke all on function public.revoke_photo_shares_on_profile_change() from public, anon, authenticated;
create trigger revoke_photo_shares_on_profile_change
  after update of profile_avatar, status on public.profiles
  for each row execute function public.revoke_photo_shares_on_profile_change();

-- ---------------------------------------------------------------------------
-- The one place the sender is resolved. SERVICE ROLE ONLY: it returns the
-- sender's id and storage path, which must never reach a client. The caller
-- MUST first narrow p_transaction_ids to the ones the viewer can read under
-- their own RLS session (web/lib/transfer-photos). One row per incoming
-- transaction that is linked to a payment request; the sender columns are NULL
-- unless every rule in the header holds right now, so a row on its own says
-- nothing about whether an app user paid.
-- ---------------------------------------------------------------------------
create function public.payment_request_sender_photos(p_transaction_ids uuid[])
returns table (transaction_id uuid, sender_name text, avatar_path text, sender_user_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  with slots as (
    select t.id as txn_id, t.status, t.settlement_state, t.dedupe_state, t.occurred_at,
           r.id as request_id, r.amount_minor, r.destination_value
    from public.transactions t
    join public.payment_requests r
      on r.matched_transaction_id = t.id and r.workspace_id = t.workspace_id and r.status = 'matched'
    where cardinality(p_transaction_ids) <= 100
      and t.id = any (p_transaction_ids)
      and t.direction = 'in'
  ),
  claims as (
    select s.txn_id, p.payer_user_id, i.workspace_id as payer_workspace_id,
           coalesce(p.share_photo, false) and p.revoked_at is null as shares
    from slots s
    join public.payment_request_payers p on p.payment_request_id = s.request_id
    join public.payment_intents i on i.id = p.payment_intent_id
    join public.transactions paid
      on paid.id = i.linked_transaction_id and paid.workspace_id = i.workspace_id
    where s.status = 'success'
      and s.settlement_state = 'settled'
      and s.dedupe_state <> 'merged'
      and i.state = 'successful'
      and i.verified_at is not null
      and i.created_by = p.payer_user_id
      -- Allow-list: only a captured provider message counts. 'manual',
      -- 'statement' and 'import' rows are content the user can author.
      and paid.source = 'mtn_momo'
      and paid.direction = 'out'
      and paid.status = 'success'
      and paid.dedupe_state <> 'merged'
      and paid.amount_rwf = s.amount_minor
      and public.normalize_rw_msisdn(paid.counterparty_reference)
          = public.normalize_rw_msisdn(s.destination_value)
      and paid.occurred_at between s.occurred_at - interval '5 minutes'
                               and s.occurred_at + interval '5 minutes'
  ),
  sole as (
    -- Two different people with equally good evidence: show nobody. One person
    -- with several qualifying payments must have shared on every one.
    select c.txn_id,
           (array_agg(c.payer_user_id))[1] as payer_user_id,
           (array_agg(c.payer_workspace_id))[1] as payer_workspace_id
    from claims c
    group by c.txn_id
    having count(distinct c.payer_user_id) = 1
       and count(distinct c.payer_workspace_id) = 1
       and bool_and(c.shares)
  )
  select
    s.txn_id,
    case when p.id is not null then
      nullif(trim(coalesce(nullif(trim(p.display_name), ''), concat_ws(' ', p.first_name, p.last_name))), '')
    end,
    p.profile_avatar->>'path',
    p.id
  from slots s
  left join sole o on o.txn_id = s.txn_id
  left join public.profiles p
    on p.id = o.payer_user_id
   and public._payment_photo_sender_eligible(o.payer_user_id, o.payer_workspace_id);
$$;
revoke all on function public.payment_request_sender_photos(uuid[]) from public, anon, authenticated;
grant execute on function public.payment_request_sender_photos(uuid[]) to service_role;

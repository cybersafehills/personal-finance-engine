-- Purchased OneLedger Credits (consumable in-app purchases). Everything here is DARK and EMPTY.
--
-- What applying this changes for anyone today: NOTHING.
--   * credit_packs is created EMPTY. Pack sizes and prices are NOT decided by the owner
--     (docs/billing/credit-pricing-proposal.md gives an example only); no pack is seeded.
--   * credit_purchase_controls has one row per provider (apple, google, irembo), all off, sandbox off.
--   * Granting also needs credit_controls.enabled (off) and an ACTIVE pack (there are none).
--
-- Flow (Apple; Google Play and IremboPay plug into the same functions):
--   1. The app lists credit_packs_for_sale('apple') (through the server, service role).
--   2. StoreKit sells the consumable with appAccountToken = the person's auth user id.
--   3. The server verifies Apple's signed transaction (same verifier as subscriptions), checks the
--      token is the caller, then calls credit_purchase_grant. The app finishes the transaction only
--      after the server answered.
--   4. credit_purchase_grant grants ONE 'purchased' lot per (provider, transaction id): unique
--      constraint plus the lot's source_key, so replays, restores and webhook duplicates never
--      grant twice. Purchased lots never expire (credit_lot_purchased_never_expires).
--   5. A refund or revoke (App Store Server Notification) calls credit_purchase_refund: only the
--      still-unspent part of THAT lot is removed, with a matching ledger row, and the purchase is
--      flagged for owner review. A refund that arrives before the app submitted the purchase is
--      recorded first, so a later submit grants nothing. The refund policy itself is pending an owner
--      decision (docs/billing/three-plan-credits.md).
--
-- ROLLBACK (nothing else depends on these objects; no lot is created while packs are empty):
--   drop function credit_purchase_refund, credit_purchase_grant, credit_packs_for_sale;
--   drop table credit_purchases, credit_packs, credit_purchase_controls;

create table public.credit_purchase_controls (
  provider text primary key check (provider in ('apple', 'google', 'irembo')),
  enabled boolean not null default false,
  -- Sandbox / test purchases grant real credits only while this is on (App Review, internal testing).
  allow_sandbox boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.credit_purchase_controls (provider) values ('apple'), ('google'), ('irembo');
comment on table public.credit_purchase_controls is
  'Per-provider switch for selling OneLedger Credits. Service-role only. Off: no pack is offered and no purchase is granted.';

-- The pack catalogue. Product ids are the store ids (App Store Connect / Google Play product ids,
-- IremboPay item codes). EMPTY on purpose: the owner has not decided sizes or prices. A row is
-- added (inactive) once the product exists in the store, and switched on to sell it.
create table public.credit_packs (
  provider text not null references public.credit_purchase_controls (provider),
  product_id text not null check (product_id ~ '^[A-Za-z0-9._-]{3,100}$'),
  credits integer not null check (credits between 1 and 10000),
  label text not null check (char_length(label) between 3 and 80),
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (provider, product_id)
);
comment on table public.credit_packs is
  'Credit packs sold through a store. Empty until the owner decides sizes and prices. Only active packs are offered or granted. Service-role only.';

-- One row per store purchase of a pack. Unique per (provider, transaction_ref): the idempotency key.
create table public.credit_purchases (
  id uuid primary key default gen_random_uuid(),
  provider text not null references public.credit_purchase_controls (provider),
  transaction_ref text not null check (char_length(transaction_ref) between 1 and 200),
  user_id uuid references auth.users (id) on delete set null,
  product_id text not null,
  environment text not null check (environment in ('production', 'sandbox')),
  credits integer not null check (credits >= 0),
  lot_id uuid references public.credit_lots (id) on delete set null,
  status text not null check (status in ('granted', 'refunded')),
  -- Refund bookkeeping, for owner review (the refund policy is pending an owner decision):
  -- removed = unspent credits taken back; held = credits of this lot in open holds at refund time
  -- (they can come back to the person if that hold is later given back); spent = already used.
  refund_removed integer check (refund_removed is null or refund_removed >= 0),
  refund_held integer check (refund_held is null or refund_held >= 0),
  refund_spent integer check (refund_spent is null or refund_spent >= 0),
  refund_reason text check (refund_reason is null or char_length(refund_reason) <= 300),
  needs_review boolean not null default false,
  created_at timestamptz not null default now(),
  refunded_at timestamptz,
  unique (provider, transaction_ref)
);
create index idx_credit_purchases_review on public.credit_purchases (created_at) where needs_review;
create index idx_credit_purchases_user on public.credit_purchases (user_id);
comment on table public.credit_purchases is
  'Store purchases of credit packs: one per store transaction (idempotency). Refunds are recorded here with what was removed, held and spent, and flagged needs_review. Service-role only.';

alter table public.credit_purchase_controls enable row level security;
alter table public.credit_packs enable row level security;
alter table public.credit_purchases enable row level security;
revoke all on public.credit_purchase_controls, public.credit_packs, public.credit_purchases from anon, authenticated, service_role;
grant select on public.credit_purchase_controls, public.credit_packs, public.credit_purchases to service_role;
-- Switches and the catalogue are release actions done with the service role (no console button yet).
grant update (enabled, allow_sandbox, updated_at) on public.credit_purchase_controls to service_role;
grant insert, update (credits, label, active, updated_at) on public.credit_packs to service_role;
select public.enforce_session_assurance_on('public.credit_purchase_controls');
select public.enforce_session_assurance_on('public.credit_packs');
select public.enforce_session_assurance_on('public.credit_purchases');

-- What the app may offer now: active packs of one provider, only while credits and that provider's
-- purchases are on. product_ids lists every pack of the provider (active or not), so the app keeps
-- re-sending an unfinished purchase of a pack that was switched off after it was bought.
create function public.credit_packs_for_sale(p_provider text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'on', coalesce((select enabled from public.credit_controls), false)
          and coalesce((select enabled from public.credit_purchase_controls where provider = p_provider), false),
    'packs', case when coalesce((select enabled from public.credit_controls), false)
                   and coalesce((select enabled from public.credit_purchase_controls where provider = p_provider), false)
              then coalesce((select jsonb_agg(jsonb_build_object('product_id', product_id, 'credits', credits, 'label', label)
                              order by credits, product_id)
                              from public.credit_packs where provider = p_provider and active), '[]'::jsonb)
              else '[]'::jsonb end,
    'product_ids', coalesce((select jsonb_agg(product_id order by product_id) from public.credit_packs where provider = p_provider), '[]'::jsonb));
$$;

-- Grants a verified store purchase of a pack. Service role only: the caller has verified the store's
-- signature and that the purchase belongs to p_user. Answers 'granted', 'duplicate' (already granted,
-- nothing changed) or 'refunded' (the store refunded it first; nothing is granted).
-- Refuses: credits_disabled, purchases_disabled, sandbox_disabled, unknown_pack, pack_inactive,
-- belongs_to_another_account, invalid_purchase.
create function public.credit_purchase_grant(p_provider text, p_user uuid, p_product text,
  p_transaction_ref text, p_environment text, p_revoked boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_existing public.credit_purchases; v_pack public.credit_packs; v_ctl public.credit_purchase_controls; v_lot uuid;
begin
  if p_provider is null or p_user is null or p_product is null or p_environment not in ('production', 'sandbox')
    or p_transaction_ref is null or char_length(p_transaction_ref) not between 1 and 200 then
    raise exception 'invalid_purchase' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'invalid_purchase' using errcode = '22023'; end if;
  perform public.credit_lock_account(p_user);
  -- Serialise on the purchase itself as well (two people can't race for one transaction).
  perform pg_advisory_xact_lock(hashtextextended('credit_purchase:' || p_provider || ':' || p_transaction_ref, 0));
  select * into v_existing from public.credit_purchases where provider = p_provider and transaction_ref = p_transaction_ref;
  if found then
    if v_existing.user_id is not null and v_existing.user_id <> p_user then
      raise exception 'belongs_to_another_account' using errcode = '42501';
    end if;
    -- A replay changes nothing, even if the switches or the pack changed since.
    return jsonb_build_object('status', case when v_existing.status = 'granted' then 'duplicate' else 'refunded' end,
      'credits', v_existing.credits, 'balance', public.credit_available(p_user));
  end if;

  if not coalesce((select enabled from public.credit_controls), false) then raise exception 'credits_disabled' using errcode = '55000'; end if;
  select * into v_ctl from public.credit_purchase_controls where provider = p_provider;
  if not found or not v_ctl.enabled then raise exception 'purchases_disabled' using errcode = '55000'; end if;
  if p_environment = 'sandbox' and not v_ctl.allow_sandbox then raise exception 'sandbox_disabled' using errcode = '55000'; end if;
  select * into v_pack from public.credit_packs where provider = p_provider and product_id = p_product;
  if not found then raise exception 'unknown_pack' using errcode = '22023'; end if;
  if not v_pack.active then raise exception 'pack_inactive' using errcode = '55000'; end if;

  if coalesce(p_revoked, false) then
    -- Already refunded by the store when it reached us: record it so it is never granted later.
    insert into public.credit_purchases (provider, transaction_ref, user_id, product_id, environment, credits, status,
        refund_removed, refund_held, refund_spent, refund_reason, needs_review, refunded_at)
      values (p_provider, p_transaction_ref, p_user, p_product, p_environment, 0, 'refunded', 0, 0, 0, 'refunded_before_grant', false, now());
    return jsonb_build_object('status', 'refunded', 'credits', 0, 'balance', public.credit_available(p_user));
  end if;

  v_lot := public.credit_grant_internal(p_user, 'purchased', v_pack.credits, null,
    'purchase:' || p_provider || ':' || p_transaction_ref, null, 'Bought: ' || v_pack.label);
  insert into public.credit_purchases (provider, transaction_ref, user_id, product_id, environment, credits, lot_id, status)
    values (p_provider, p_transaction_ref, p_user, p_product, p_environment, v_pack.credits, v_lot, 'granted');
  return jsonb_build_object('status', 'granted', 'credits', v_pack.credits, 'balance', public.credit_available(p_user));
end $$;

-- A store refunded or revoked a pack purchase. Removes only the still-unspent part of that purchase's
-- lot (credits already spent are not clawed back; credits in an open hold are recorded, not taken),
-- writes a matching ledger row so the lot still reconciles, and flags the purchase for owner review.
-- Works whatever the switches say: a refund must always be honoured. Safe to repeat ('duplicate').
-- With no purchase on record yet, it records the refund so a later submit grants nothing ('recorded').
-- p_user may be null when the store does not say who bought it.
create function public.credit_purchase_refund(p_provider text, p_transaction_ref text, p_user uuid,
  p_product text, p_environment text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_p public.credit_purchases; v_lot public.credit_lots; v_held integer; v_remove integer;
  v_reason text := left(coalesce(nullif(btrim(p_reason), ''), 'store_refund'), 300);
begin
  if p_provider is null or p_transaction_ref is null or char_length(p_transaction_ref) not between 1 and 200
    or p_product is null or p_environment not in ('production', 'sandbox') then
    raise exception 'invalid_purchase' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('credit_purchase:' || p_provider || ':' || p_transaction_ref, 0));
  select * into v_p from public.credit_purchases where provider = p_provider and transaction_ref = p_transaction_ref for update;
  if not found then
    insert into public.credit_purchases (provider, transaction_ref, user_id, product_id, environment, credits, status,
        refund_removed, refund_held, refund_spent, refund_reason, needs_review, refunded_at)
      values (p_provider, p_transaction_ref, case when exists (select 1 from auth.users where id = p_user) then p_user end,
        p_product, p_environment, 0, 'refunded', 0, 0, 0, v_reason, true, now());
    return jsonb_build_object('status', 'recorded', 'removed', 0);
  end if;
  if v_p.status = 'refunded' then return jsonb_build_object('status', 'duplicate', 'removed', coalesce(v_p.refund_removed, 0)); end if;

  if v_p.lot_id is null or v_p.user_id is null then
    -- The lot or the account is gone (account erased): nothing left to remove, but keep the record.
    update public.credit_purchases set status = 'refunded', refunded_at = now(), refund_removed = 0, refund_held = 0,
      refund_spent = null, refund_reason = v_reason, needs_review = true where id = v_p.id;
    return jsonb_build_object('status', 'refunded', 'removed', 0);
  end if;
  perform public.credit_lock_account(v_p.user_id);
  select * into v_lot from public.credit_lots where id = v_p.lot_id for update;
  select coalesce(sum(rl.amount), 0)::integer into v_held from public.credit_reservation_lots rl
    join public.credit_reservations r on r.id = rl.reservation_id
   where rl.lot_id = v_lot.id and r.status = 'reserved';
  v_remove := v_lot.remaining;
  if v_remove > 0 then
    update public.credit_lots set remaining = remaining - v_remove where id = v_lot.id;
    insert into public.credit_ledger (user_id, lot_id, entry_type, amount, origin, actor, reason)
      values (v_p.user_id, v_lot.id, 'adjust', -v_remove, 'purchased', null, 'Refunded by the store: unspent purchased credits removed');
  end if;
  update public.credit_purchases set status = 'refunded', refunded_at = now(), refund_removed = v_remove, refund_held = v_held,
    refund_spent = greatest(v_lot.granted - v_lot.remaining - v_held, 0), refund_reason = v_reason, needs_review = true
   where id = v_p.id;
  return jsonb_build_object('status', 'refunded', 'removed', v_remove, 'held', v_held,
    'spent', greatest(v_lot.granted - v_lot.remaining - v_held, 0));
end $$;

revoke all on function public.credit_packs_for_sale(text),
  public.credit_purchase_grant(text, uuid, text, text, text, boolean),
  public.credit_purchase_refund(text, text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.credit_packs_for_sale(text),
  public.credit_purchase_grant(text, uuid, text, text, text, boolean),
  public.credit_purchase_refund(text, text, uuid, text, text, text) to service_role;

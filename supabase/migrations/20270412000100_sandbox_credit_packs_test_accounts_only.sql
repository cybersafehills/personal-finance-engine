-- A sandbox purchase of a credit pack never gives live credits (audit finding 037).
--
-- credit_purchase_grant (20270325000200) asked only whether sandbox purchases were switched on for the
-- store. While that switch is on for App Review, anyone with a sandbox Apple Account could add free
-- credits to a real OneLedger account. Subscriptions already have a second check, the list of test
-- Spaces (billing_sandbox_spaces, 20270315000200). Credit packs now use the same list.
--
-- Same body as 20270325000200, plus that one check just before the grant. Refunds, replays and
-- production purchases are unchanged. The refusal keeps the existing name `sandbox_disabled`, which
-- every live version of the website already understands. Additive: same signature and grants.

create or replace function public.credit_purchase_grant(p_provider text, p_user uuid, p_product text,
  p_transaction_ref text, p_environment text, p_revoked boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_existing public.credit_purchases; v_pack public.credit_packs; v_ctl public.credit_purchase_controls; v_lot uuid;
begin
  if p_provider is null or p_user is null or p_product is null or p_environment not in ('production', 'sandbox')
    or p_transaction_ref is null or char_length(p_transaction_ref) not between 1 and 200 then
    raise exception 'invalid_purchase' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'invalid_purchase' using errcode = '22023'; end if;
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

  -- A sandbox purchase costs nothing, and credits belong to the person, who can spend them in every Space
  -- they are in. So the buyer must be a test account: they own a Space on the sandbox list, and they are
  -- in no Space that is not on it.
  if p_environment = 'sandbox' and not (
    exists (select 1 from public.workspace_memberships m join public.billing_sandbox_spaces b on b.workspace_id = m.workspace_id
             where m.user_id = p_user and m.status = 'active' and m.role = 'owner')
    and not exists (select 1 from public.workspace_memberships m where m.user_id = p_user and m.status = 'active'
             and not exists (select 1 from public.billing_sandbox_spaces b where b.workspace_id = m.workspace_id))
  ) then
    raise exception 'sandbox_disabled' using errcode = '55000', detail = 'buyer_is_not_a_test_account';
  end if;

  v_lot := public.credit_grant_internal(p_user, 'purchased', v_pack.credits, null,
    'purchase:' || p_provider || ':' || p_transaction_ref, null, 'Bought: ' || v_pack.label);
  insert into public.credit_purchases (provider, transaction_ref, user_id, product_id, environment, credits, lot_id, status)
    values (p_provider, p_transaction_ref, p_user, p_product, p_environment, v_pack.credits, v_lot, 'granted');
  return jsonb_build_object('status', 'granted', 'credits', v_pack.credits, 'balance', public.credit_available(p_user));
end $$;

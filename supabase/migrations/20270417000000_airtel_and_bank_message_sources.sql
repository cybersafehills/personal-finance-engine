-- Airtel Money and bank messages are recorded under their own source.
--
-- Until now every captured message was stored as 'mtn_momo'. The message reader
-- (supabase/functions/_shared/message-reader) now tells providers apart, so a
-- transaction says which provider reported it. Existing rows are not changed.

alter table public.transactions
  drop constraint transactions_source_check,
  add constraint transactions_source_check
    check (source in (
      'mtn_momo', 'airtel_money', 'bank_sms',
      'bank_card', 'manual', 'statement', 'import'
    )) not valid;
alter table public.transactions validate constraint transactions_source_check;

-- Same body as 20260908000000; only the 'airtel' line changes. A payment to an
-- Airtel number can be reported by MTN (paid across networks) or by Airtel.
-- 'create or replace' keeps the existing grants (service role only).
create or replace function public.reconciliation_candidate_intents(p_transaction_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select i.id
  from public.transactions t
  join public.payment_intents i
    on i.workspace_id = t.workspace_id
   and i.state in ('initiated', 'awaiting_verification')
   and i.linked_transaction_id is null
   and i.amount_minor = t.amount_rwf
   and i.recipient_msisdn_normalized is not null
   and i.recipient_msisdn_normalized = public.normalize_rw_msisdn(t.counterparty_reference)
   and t.occurred_at >= i.created_at - interval '10 minutes'
   and t.occurred_at <= coalesce(i.expires_at, i.created_at + interval '24 hours')
   and (
     i.provider is null
     or (i.provider = 'mtn' and t.source = 'mtn_momo')
     or (i.provider = 'airtel' and t.source in ('mtn_momo', 'airtel_money'))
     or (i.provider not in ('mtn', 'airtel'))
   )
  where t.id = p_transaction_id
    and t.direction = 'out'
    and t.status = 'success'
    and t.currency = 'RWF'
    and not exists (
      select 1 from public.payment_reconciliations r
      where r.transaction_id = t.id and r.status = 'linked'
    );
$$;

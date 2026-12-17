-- Billing ledger and audit log, layered on the existing verification boundary
-- (20270211000100: subscription_provider_controls, subscription_purchase_intents,
-- verified_subscriptions, subscription_provider_events, subscription_trial_history,
-- apply_verified_subscription_event). That boundary owns subscription STATE; this
-- migration adds the two things it lacks:
--
--   billing_transactions  append-only ledger of each verified provider transaction
--   billing_audit_log     append-only record of applied events, skips and review flags
--
-- DARK. Nothing here reads a payment, grants access or enforces a limit. Both tables
-- are service_role only (RLS on, no authenticated or anon grants) and append-only,
-- including for service_role. Writes go through two service_role-only functions.

create table public.billing_transactions (
  provider text not null check (provider in ('apple','google','irembo')),
  transaction_id text not null check (length(transaction_id) between 1 and 200),
  original_transaction_id text not null check (length(original_transaction_id) between 1 and 200),
  product_key text not null references public.subscription_products (id),
  kind text not null,
  environment text not null check (environment in ('production','sandbox')),
  period_start timestamptz,
  period_end timestamptz,
  recorded_at timestamptz not null default now(),
  primary key (provider, transaction_id, kind)
);
create index billing_transactions_original_idx on public.billing_transactions (provider, original_transaction_id);

create table public.billing_audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  provider text not null,
  original_transaction_id text,
  action text not null,
  detail jsonb not null default '{}'::jsonb
);
create index billing_audit_log_review_idx on public.billing_audit_log (at desc) where (detail ->> 'needs_review') = 'true';

alter table public.billing_transactions enable row level security;
alter table public.billing_audit_log enable row level security;
revoke all on public.billing_transactions, public.billing_audit_log from anon, authenticated, service_role;
grant select, insert on public.billing_transactions, public.billing_audit_log to service_role;
grant usage on sequence public.billing_audit_log_id_seq to service_role;

create trigger billing_transactions_append_only before update or delete on public.billing_transactions
  for each row execute function public.console_append_only();
create trigger billing_transactions_no_truncate before truncate on public.billing_transactions
  for each statement execute function public.console_append_only();
create trigger billing_audit_log_append_only before update or delete on public.billing_audit_log
  for each row execute function public.console_append_only();
create trigger billing_audit_log_no_truncate before truncate on public.billing_audit_log
  for each statement execute function public.console_append_only();

comment on table public.billing_transactions is
  'Append-only ledger of verified provider transactions. Idempotent on (provider, transaction_id, kind). Not an entitlement source: verified_subscriptions is.';
comment on table public.billing_audit_log is
  'Append-only. detail.needs_review = true marks anomalies (trial conflicts, duplicate subscriptions for a Space, ownership conflicts) for an operator.';

create function public.billing_record_transaction(
  p_provider text, p_transaction_id text, p_original_transaction_id text, p_product_key text,
  p_kind text, p_environment text, p_period_start timestamptz, p_period_end timestamptz)
  returns void
  language sql
  security definer
  set search_path = public, pg_temp
as $$
  insert into public.billing_transactions
    (provider, transaction_id, original_transaction_id, product_key, kind, environment, period_start, period_end)
  values (p_provider, p_transaction_id, p_original_transaction_id, p_product_key, p_kind, p_environment, p_period_start, p_period_end)
  on conflict do nothing;
$$;
revoke all on function public.billing_record_transaction(text, text, text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.billing_record_transaction(text, text, text, text, text, text, timestamptz, timestamptz) to service_role;

create function public.billing_record_audit(p_provider text, p_original_transaction_id text, p_action text, p_detail jsonb)
  returns void
  language sql
  security definer
  set search_path = public, pg_temp
as $$
  insert into public.billing_audit_log (provider, original_transaction_id, action, detail)
  values (p_provider, p_original_transaction_id, p_action, coalesce(p_detail, '{}'::jsonb));
$$;
revoke all on function public.billing_record_audit(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.billing_record_audit(text, text, text, jsonb) to service_role;

-- Two-step verification covers every table (20270312000000).
select public.enforce_session_assurance_on('public.billing_transactions');
select public.enforce_session_assurance_on('public.billing_audit_log');

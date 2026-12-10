-- Versioned subscription price catalogue: what OneLedger's own plans cost.
--
-- It records list prices only. Nothing here collects money, grants access or
-- enforces a limit, and it is deliberately NOT linked to workspace_plans: the
-- catalogue's personal / vip / business are not the stored tiers
-- free / personal_plus / household / business (see ADR 0015; the mapping is an
-- open owner decision).
--
--   subscription_products        the things sold (plan x billing interval)
--   subscription_price_versions  every price a product has had
--
-- Rules:
--   * Both tables are append-only, including for service_role. A price change
--     is a new version; a draft is published by appending a published version.
--   * Writes come only from trusted server roles (service_role or a migration).
--     There is no write RPC and the console has no write path.
--   * Every insert writes a console_audit_events row.
--   * Reads: console_pricing_catalogue(), behind view_pricing.
--
-- marketing/src/data/plans.ts is what the website and app read today.
-- supabase/migrations/tests/pricing_catalogue.sh fails if the two differ.

create table public.subscription_products (
  id text primary key,
  plan_code text not null check (plan_code in ('personal', 'vip', 'business')),
  billing_interval text not null check (billing_interval in ('weekly', 'monthly', 'yearly')),
  created_at timestamptz not null default now(),
  unique (plan_code, billing_interval),
  constraint subscription_products_id_matches check (id = plan_code || '_' || billing_interval),
  constraint subscription_products_no_business_weekly
    check (not (plan_code = 'business' and billing_interval = 'weekly'))
);

comment on table public.subscription_products is
  'Subscription products OneLedger lists. plan_code is a commercial name, not workspace_plans.plan. Append-only; written only by trusted server roles.';

create table public.subscription_price_versions (
  product_id text not null references public.subscription_products (id),
  version integer not null check (version >= 1),
  amount_rwf integer not null check (amount_rwf > 0),
  publication_status text not null check (publication_status in ('draft', 'published')),
  effective_from timestamptz not null,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  primary key (product_id, version)
);

comment on table public.subscription_price_versions is
  'Price history per product, in whole RWF. The current price is the published version with the latest effective_from that is not in the future. Append-only.';

alter table public.subscription_products enable row level security;
alter table public.subscription_price_versions enable row level security;

-- Default privileges may already have granted ALL to service_role, and GRANT
-- does not narrow that, so revoke first.
revoke all on public.subscription_products, public.subscription_price_versions
  from anon, authenticated, service_role;
grant select, insert on public.subscription_products, public.subscription_price_versions
  to service_role;

create trigger subscription_products_append_only
  before update or delete on public.subscription_products
  for each row execute function public.console_append_only();
create trigger subscription_products_no_truncate
  before truncate on public.subscription_products
  for each statement execute function public.console_append_only();
create trigger subscription_price_versions_append_only
  before update or delete on public.subscription_price_versions
  for each row execute function public.console_append_only();
create trigger subscription_price_versions_no_truncate
  before truncate on public.subscription_price_versions
  for each statement execute function public.console_append_only();

-- Audit every write at the table, so no write path can skip it. The note is
-- free text and is not copied into the audit metadata.
create function public.subscription_catalogue_audit()
  returns trigger
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_row jsonb := to_jsonb(new);
begin
  insert into public.console_audit_events
    (actor_user_id, actor_role, action, target_type, target_id, outcome, metadata)
  values (
    auth.uid(),
    -- Inside SECURITY DEFINER current_user is the owner; the `role` setting
    -- still holds the caller's SET ROLE.
    coalesce(nullif(current_setting('role', true), 'none'), session_user),
    case tg_table_name
      when 'subscription_products' then 'pricing.product_added'
      else 'pricing.price_version_added'
    end,
    'subscription_product',
    coalesce(v_row ->> 'product_id', v_row ->> 'id'),
    'success',
    v_row - 'note' - 'created_at'
  );
  return new;
end;
$$;
revoke all on function public.subscription_catalogue_audit() from public;

create trigger subscription_products_audit
  after insert on public.subscription_products
  for each row execute function public.subscription_catalogue_audit();
create trigger subscription_price_versions_audit
  after insert on public.subscription_price_versions
  for each row execute function public.subscription_catalogue_audit();

-- ---------------------------------------------------------------------------
-- Seed (price revision of 8 December 2026)
-- ---------------------------------------------------------------------------
-- Earlier prices carry 30 November 2026, the date plans.ts first listed them.
-- That is when they were first published, not a date anyone was charged.

insert into public.subscription_products (id, plan_code, billing_interval) values
  ('personal_weekly', 'personal', 'weekly'),
  ('personal_monthly', 'personal', 'monthly'),
  ('personal_yearly', 'personal', 'yearly'),
  ('vip_weekly', 'vip', 'weekly'),
  ('vip_monthly', 'vip', 'monthly'),
  ('vip_yearly', 'vip', 'yearly'),
  ('business_monthly', 'business', 'monthly'),
  ('business_yearly', 'business', 'yearly');

insert into public.subscription_price_versions
  (product_id, version, amount_rwf, publication_status, effective_from, note) values
  ('personal_weekly',  1,   1000, 'published', '2026-12-08 00:00:00+02', null),
  ('personal_monthly', 1,   2500, 'published', '2026-11-30 00:00:00+02', 'Earlier list price. The date is when the website catalogue first listed it, not a date anyone was charged.'),
  ('personal_monthly', 2,   4000, 'published', '2026-12-08 00:00:00+02', null),
  ('personal_yearly',  1,  30000, 'published', '2026-11-30 00:00:00+02', 'Earlier list price. The date is when the website catalogue first listed it, not a date anyone was charged.'),
  ('personal_yearly',  2,  48000, 'published', '2026-12-08 00:00:00+02', null),
  ('vip_weekly',       1,   1500, 'published', '2026-12-08 00:00:00+02', null),
  ('vip_monthly',      1,   5000, 'published', '2026-11-30 00:00:00+02', 'Earlier list price. The date is when the website catalogue first listed it, not a date anyone was charged.'),
  ('vip_monthly',      2,   6000, 'published', '2026-12-08 00:00:00+02', null),
  ('vip_yearly',       1,  60000, 'published', '2026-11-30 00:00:00+02', 'Earlier list price. The date is when the website catalogue first listed it, not a date anyone was charged.'),
  ('vip_yearly',       2,  72000, 'published', '2026-12-08 00:00:00+02', null),
  ('business_monthly', 1,  10000, 'published', '2026-11-30 00:00:00+02', 'Earlier list price. The date is when the website catalogue first listed it, not a date anyone was charged.'),
  ('business_monthly', 2,  15000, 'published', '2026-12-08 00:00:00+02', null),
  ('business_yearly',  1, 120000, 'published', '2026-11-30 00:00:00+02', 'Earlier list price. The date is when the website catalogue first listed it, not a date anyone was charged.'),
  ('business_yearly',  2, 180000, 'published', '2026-12-08 00:00:00+02', null);

-- ---------------------------------------------------------------------------
-- Console read  (view_pricing)
-- ---------------------------------------------------------------------------
insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'view_pricing'),
  ('platform_admin', 'view_pricing'),
  ('finance_admin', 'view_pricing'),
  ('read_only_analyst', 'view_pricing')
on conflict do nothing;

-- Every product with its full history, newest version first. Each version's
-- state is derived here: draft | scheduled | current | superseded.
create function public.console_pricing_catalogue()
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
begin
  perform public.console_assert('view_pricing');
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'plan_code', p.plan_code,
        'billing_interval', p.billing_interval,
        'versions', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'version', v.version,
              'amount_rwf', v.amount_rwf,
              'effective_from', v.effective_from,
              'recorded_at', v.created_at,
              'note', v.note,
              'state', case
                when v.publication_status = 'draft' then 'draft'
                when v.effective_from > now() then 'scheduled'
                when v.version = (
                  select c.version from public.subscription_price_versions c
                  where c.product_id = p.id
                    and c.publication_status = 'published'
                    and c.effective_from <= now()
                  order by c.effective_from desc, c.version desc
                  limit 1
                ) then 'current'
                else 'superseded'
              end
            ) order by v.version desc)
          from public.subscription_price_versions v
          where v.product_id = p.id
        ), '[]'::jsonb)
      )
      order by array_position(array['personal', 'vip', 'business'], p.plan_code),
               array_position(array['weekly', 'monthly', 'yearly'], p.billing_interval))
    from public.subscription_products p
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.console_pricing_catalogue() from public;
grant execute on function public.console_pricing_catalogue() to authenticated;

# shellcheck shell=bash
# Sourced by run_migration_tests.sh after the Platform Console blocks: uses
# pass/fail, console_call, check_console, CON_OWNER and CON_SUPPORT.
# Disposable databases only.
echo "=== Subscription price catalogue ==="

# The seed against the catalogue the website and app read. PRICING_CATALOGUE
# overrides the path, to check another revision of plans.ts.
PRICE_DB="$(psql -d pfe_rls -t -A -c "
  select json_object_agg(product_id, amounts) from (
    select product_id, json_agg(amount_rwf order by effective_from, version) as amounts
    from public.subscription_price_versions
    where publication_status = 'published'
    group by product_id) h;")"
if PRICE_DRIFT="$(printf '%s' "$PRICE_DB" | node --experimental-strip-types "$SCRIPT_DIR/pricing_catalogue_drift.mjs" \
    "${PRICING_CATALOGUE:-$REPO_ROOT/marketing/src/data/plans.ts}" 2>&1)"; then
  pass "Pricing: seed agrees with marketing/src/data/plans.ts"
else
  fail "Pricing: seed differs from marketing/src/data/plans.ts: $PRICE_DRIFT"
fi

# The approved 8 December 2026 list, as of that day (later versions do not
# change this). Covers the new prices while plans.ts may not carry them.
PRICE_ASOF="$(psql -d pfe_rls -t -A -c "
  select string_agg(product_id || '=' || amount_rwf, ',' order by product_id collate \"C\") from (
    select distinct on (product_id) product_id, amount_rwf
    from public.subscription_price_versions
    where publication_status = 'published' and effective_from <= '2026-12-08 23:59:59+02'
    order by product_id, effective_from desc, version desc) c;")"
PRICE_WANT="business_monthly=15000,business_yearly=180000,personal_monthly=4000,personal_weekly=1000,personal_yearly=48000,vip_monthly=6000,vip_weekly=1500,vip_yearly=72000"
if [ "$PRICE_ASOF" = "$PRICE_WANT" ]; then
  pass "Pricing: eight products carry the 8 December 2026 prices"
else
  fail "Pricing: prices on 8 December 2026 are '$PRICE_ASOF'"
fi

# Annual prices approved 15 December 2026 (migration 20270315000600): ten monthly payments.
PRICE_NOW="$(psql -d pfe_rls -t -A -c "
  select string_agg(product_id || '=' || amount_rwf, ',' order by product_id collate \"C\") from (
    select distinct on (product_id) product_id, amount_rwf
    from public.subscription_price_versions
    where publication_status = 'published' and effective_from <= '2026-12-16 00:00:00+02'
    order by product_id, effective_from desc, version desc) c;")"
PRICE_NOW_WANT="business_monthly=15000,business_yearly=150000,personal_monthly=4000,personal_weekly=1000,personal_yearly=40000,vip_monthly=6000,vip_weekly=1500,vip_yearly=60000"
if [ "$PRICE_NOW" = "$PRICE_NOW_WANT" ]; then
  pass "Pricing: yearly is 40,000 / 60,000 / 150,000 from 15 December 2026, the older yearly prices stay on record"
else
  fail "Pricing: prices on 16 December 2026 are '$PRICE_NOW'"
fi

price_sql() { # price_sql <role> <sql>: stdout+stderr on one line
  psql -d pfe_rls -t -A -c "set role $1; $2" 2>&1 | tr '\n' ' '
}
PRICE_INSERT="insert into public.subscription_price_versions (product_id, version, amount_rwf, publication_status, effective_from)"

check_console "pricing: signed-in users cannot read the table" \
  "$(price_sql authenticated "select count(*) from public.subscription_price_versions;")" "permission denied"
check_console "pricing: signed-in users cannot add a price" \
  "$(price_sql authenticated "$PRICE_INSERT values ('vip_weekly', 9, 1, 'published', now());")" "permission denied"
check_console "pricing: anon cannot add a price" \
  "$(price_sql anon "$PRICE_INSERT values ('vip_weekly', 9, 1, 'published', now());")" "permission denied"
check_console "pricing: service_role cannot change a price" \
  "$(price_sql service_role "update public.subscription_price_versions set amount_rwf = 1;")" "permission denied"
check_console "pricing: service_role cannot delete a price" \
  "$(price_sql service_role "delete from public.subscription_price_versions;")" "permission denied"
check_console "pricing: even the owner role cannot rewrite history" \
  "$(psql -d pfe_rls -t -A -c "update public.subscription_price_versions set amount_rwf = 1;" 2>&1 | tr '\n' ' ')" "append-only"
check_console "pricing: a product cannot be truncated away" \
  "$(psql -d pfe_rls -t -A -c "truncate public.subscription_products cascade;" 2>&1 | tr '\n' ' ')" "append-only"
check_console "pricing: there is no Business weekly product" \
  "$(price_sql service_role "insert into public.subscription_products (id, plan_code, billing_interval) values ('business_weekly', 'business', 'weekly');")" "subscription_products_no_business_weekly"

# A scheduled change and a draft, appended by the server role.
price_sql service_role "$PRICE_INSERT values
  ('vip_weekly', 2, 1600, 'published', now() + interval '30 days'),
  ('vip_weekly', 3, 1700, 'draft', now() - interval '1 day');" >/dev/null
PRICE_AUDIT="$(psql -d pfe_rls -t -A -c "
  select count(*) from public.console_audit_events
  where action = 'pricing.price_version_added' and target_id = 'vip_weekly'
    and actor_role = 'service_role' and metadata ->> 'amount_rwf' in ('1600', '1700');")"
if [ "$PRICE_AUDIT" = "2" ]; then
  pass "Pricing: each server-role price write is audited"
else
  fail "Pricing: expected 2 audit rows for the server-role writes, got $PRICE_AUDIT"
fi

check_console "pricing: staff without view_pricing are refused" \
  "$(console_call "$CON_SUPPORT" aal2 "select public.console_pricing_catalogue();")" "not_authorized"
check_console "pricing: MFA is required" \
  "$(console_call "$CON_OWNER" aal1 "select public.console_pricing_catalogue();")" "mfa_required"
PRICE_STATES="$(console_call "$CON_OWNER" aal2 "
  select string_agg((v ->> 'version') || ':' || (v ->> 'state'), ',' order by (v ->> 'version')::int)
  from jsonb_array_elements(public.console_pricing_catalogue()) p,
       jsonb_array_elements(p -> 'versions') v
  where p ->> 'id' = 'vip_weekly';")"
check_console "pricing: a scheduled price or a draft does not replace the current one" \
  "$PRICE_STATES" "1:current,2:scheduled,3:draft"

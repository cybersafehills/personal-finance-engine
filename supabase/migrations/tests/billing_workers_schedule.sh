# shellcheck shell=bash
# Sourced by run_migration_tests.sh: uses pass/fail and pfe_rls (disposable database only).
# Runs activate_/deactivate_billing_workers.sql against a pretend pg_cron (the real one cannot load here).
echo "=== Billing workers: activation and rollback files ==="
BWS_DIR="$SCRIPT_DIR/../../scheduling"
bws_q() { psql -d pfe_rls -q -t -A -c "$1" 2>&1 || true; }
bws_run() { grep -v '^create extension' "$BWS_DIR/$1" | psql -d pfe_rls -q -t -A -v ON_ERROR_STOP=1 2>&1 || true; }
bws_expect() { if printf '%s' "$2" | grep -q -- "$3"; then pass "Billing workers: $1"; else fail "Billing workers: $1 (got: $2)"; fi; }

bws_q "create schema cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text not null, command text not null, active boolean not null default true);
create function cron.schedule(n text, s text, c text) returns bigint language sql as 'insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid';
create function cron.unschedule(n text) returns boolean language sql as 'delete from cron.job where jobname = n returning true';
insert into cron.job (jobname, schedule, command) values ('report-tick', '* * * * *', 'select 1');" >/dev/null

bws_expect "refused without the route helper" "$(bws_run activate_billing_workers.sql)" "REFUSED: public.call_report_cron_route is missing"
bws_q "create table public.bws_calls (path text); create function public.call_report_cron_route(route_path text) returns void language sql as 'insert into public.bws_calls values (route_path)';" >/dev/null
bws_q "alter table public.plan_lapse_archives rename to plan_lapse_archives_away;" >/dev/null
bws_expect "refused before the renewal migration" "$(bws_run activate_billing_workers.sql)" "REFUSED: apply migration 20270412000000"
bws_q "alter table public.plan_lapse_archives_away rename to plan_lapse_archives;" >/dev/null
bws_expect "a refusal schedules nothing" "$(bws_q "select count(*) from cron.job where jobname like 'billing-%';")" "^0$"

bws_run activate_billing_workers.sql >/dev/null
bws_run activate_billing_workers.sql >/dev/null
bws_expect "run twice, there are three jobs at the right times" \
  "$(bws_q "select string_agg(jobname || ' ' || schedule, ', ' order by jobname collate \"C\") from cron.job where jobname like 'billing-%';")" \
  '^billing-expire \*/15 \* \* \* \*, billing-reconcile 10 3 \* \* \*, billing-reprocess \*/10 \* \* \* \*$'

# Run each command exactly as the scheduler would.
bws_expect "every job's command runs" "$(bws_q "do \$\$ declare c text; begin for c in select command from cron.job where jobname like 'billing-%' loop execute c; end loop; end \$\$; select 'ran';")" "^ran$"
BWS_PATHS="$(bws_q "select path from public.bws_calls order by path collate \"C\";")"
bws_expect "the two website jobs call two routes" "$(printf '%s' "$BWS_PATHS" | tr '\n' ' ')" "^/api/cron/billing-reconcile /api/cron/billing-reprocess *$"
for p in $BWS_PATHS; do
  if [ -f "$SCRIPT_DIR/../../../web/app$p/route.ts" ]; then pass "Billing workers: $p exists in the website"; else fail "Billing workers: $p is not a route"; fi
done

bws_run deactivate_billing_workers.sql >/dev/null
bws_expect "the rollback removes them, is safe to repeat, and leaves other jobs" \
  "$(bws_run deactivate_billing_workers.sql | tail -1)/$(bws_q "select string_agg(jobname, ',') from cron.job;")" "^0/report-tick$"
bws_q "drop schema cron cascade; drop function public.call_report_cron_route(text); drop table public.bws_calls;" >/dev/null

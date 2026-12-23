-- MANUALLY APPLIED, NOT a migration (see README.md). Follow docs/billing/billing-workers-runbook.md:
-- it says when, what to check first, and how to undo. Do not run it on the live project before the
-- owner has approved billing for production.
--
-- Three jobs. Each does nothing until its own switch is on:
--   billing-expire     every 15 min     public.expire_verified_subscriptions()
--                      needs subscription_provider_controls.enabled AND .reconcile_entitlements
--   billing-reprocess  every 10 min     POST /api/cron/billing-reprocess   BILLING_REPROCESS_ENABLED=true
--   billing-reconcile  daily 03:10 UTC  POST /api/cron/billing-reconcile   BILLING_RECONCILE_ENABLED=true
--
-- billing-expire has one effect that needs no billing switch: when plan enforcement
-- (plan_enforcement_controls.four_plan_enabled) is on, it also applies the free limits to free Spaces.
--
-- Safe to run again: each job is replaced, never doubled. Overlapping ticks are safe: each Space is
-- locked, and a failure on one Space is recorded and does not stop the others.
-- Undo: deactivate_billing_workers.sql.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- One block, so a refusal schedules nothing.
do $$
begin
  if to_regclass('public.plan_lapse_archives') is null then
    raise exception 'REFUSED: apply migration 20270412000000 first, or a lapse would archive budgets and goals that renewing cannot bring back';
  end if;
  if to_regprocedure('public.call_report_cron_route(text)') is null then
    raise exception 'REFUSED: public.call_report_cron_route is missing. Run activate_report_scheduler.sql first (see README.md)';
  end if;

  perform cron.unschedule(jobname) from cron.job
   where jobname in ('billing-expire', 'billing-reprocess', 'billing-reconcile');

  perform cron.schedule('billing-expire', '*/15 * * * *',
    'select public.expire_verified_subscriptions();');
  perform cron.schedule('billing-reprocess', '*/10 * * * *',
    $job$select public.call_report_cron_route('/api/cron/billing-reprocess');$job$);
  perform cron.schedule('billing-reconcile', '10 3 * * *',
    $job$select public.call_report_cron_route('/api/cron/billing-reconcile');$job$);
end $$;

-- Must list three active jobs.
select jobname, schedule, active from cron.job where jobname like 'billing-%' order by jobname;

-- Optional, separate decision: clear RESOLVED parked payloads older than 30 days, weekly. Open ones are
-- never touched. deactivate_billing_workers.sql removes this one too.
--   select cron.schedule('billing-scrub-payloads', '20 3 * * 0', 'select public.billing_scrub_parked_payloads();');

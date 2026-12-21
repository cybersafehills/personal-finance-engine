-- One-time, MANUALLY-APPLIED activation for recurring payment reminders
-- (20270321000000_recurring_reminders.sql). Not a migration, for the same
-- reason as the other files here: pg_cron/pg_net need shared_preload_libraries,
-- which the disposable harness Postgres cannot set.
--
-- PREREQUISITES:
--   1. RECURRING_PAYMENTS_ENABLED=true in Vercel production (and, for a staged
--      beta, RECURRING_PAYMENTS_WORKSPACE_ALLOWLIST). With the flag off the
--      route answers {"skipped":"disabled"} and sends nothing, so running this
--      early is harmless.
--   2. REPORT_CRON_SECRET in Vercel and 'report_cron_secret' in this project's
--      Vault, and public.call_report_cron_route(text) installed - all from
--      activate_report_scheduler.sql. Run that first if it has not been run.
--
-- Effect: once a day at 05:00 UTC (07:00 Kigali), POST /api/cron/recurring-reminders.
-- People get "X is due in N days" (their chosen lead time) and "X is due
-- today" in their inbox; each alert is sent once, however often this runs.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'recurring-reminders',
  '0 5 * * *',
  $$select public.call_report_cron_route('/api/cron/recurring-reminders');$$
);

-- Verification:
--   select jobid, jobname, schedule, active from cron.job where jobname = 'recurring-reminders';
--   select status, return_message, start_time from cron.job_run_details
--     where jobid = (select jobid from cron.job where jobname = 'recurring-reminders')
--     order by start_time desc limit 10;
--   select count(*) from public.notifications where event_key = 'recurring.due' and created_at > now() - interval '1 day';
--
-- To deactivate:
--   select cron.unschedule('recurring-reminders');

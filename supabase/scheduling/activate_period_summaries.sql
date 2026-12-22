-- One-time, MANUALLY-APPLIED activation for the weekly and monthly summary
-- alerts (20270408000000_missing_notification_alerts.sql). Not a migration, for
-- the same reason as the other files here.
--
-- PREREQUISITES: the migration is applied, the web app containing
-- /api/cron/period-summaries is deployed, and public.call_report_cron_route(text)
-- is installed (activate_report_scheduler.sql).
--
-- Effect: daily at 06:15 UTC (08:15 Kigali). Weekly summaries go out on Monday
-- and monthly ones on the 1st, with up to two more days to catch up.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'period-summaries',
  '15 6 * * *',
  $$select public.call_report_cron_route('/api/cron/period-summaries');$$
);

-- Verification:
--   select jobname, schedule, active from cron.job where jobname = 'period-summaries';
--   select event_key, count(*) from public.notifications
--     where event_key in ('report.weekly', 'report.monthly') and created_at > now() - interval '3 days' group by 1;
--
-- To deactivate:
--   select cron.unschedule('period-summaries');

-- One-time, MANUALLY-APPLIED setup for the two-step reset notices. Not a tracked
-- migration, for the same reasons as the other files in this folder.
--
-- WHAT IT DOES: every minute, POSTs /api/cron/security-notices, which emails
-- customers about resets staff requested, approved or withdrew
-- (migration 20270228000000). Until it runs, those notices queue unsent; the
-- completion code and the "two-step is off" email are sent without it.
--
-- PREREQUISITES: the web app with that route is deployed, and
-- activate_report_scheduler.sql has been run (REPORT_CRON_SECRET in Vercel and
-- Vault, and public.call_report_cron_route()).

select cron.schedule(
  'security-notices-tick',
  '* * * * *',
  $$select public.call_report_cron_route('/api/cron/security-notices');$$
);

-- Verify:     select * from cron.job where jobname = 'security-notices-tick';
--             select count(*) from public.mfa_security_notices where sent_at is null;
-- Deactivate: select cron.unschedule('security-notices-tick');

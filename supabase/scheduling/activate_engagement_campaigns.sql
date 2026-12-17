-- MANUALLY APPLIED, ONCE, after review. NOT a tracked migration (same reasoning
-- as every other file in this directory: pg_cron needs shared_preload_libraries
-- the disposable CI Postgres lacks, and deploy-supabase.yml pushes every
-- migration unconditionally on green main).
--
-- WHAT IT DOES: every 30 minutes calls run_active_engagement_campaigns(), which
-- walks the campaigns an Owner Console user has APPROVED and TURNED ON, a few
-- bounded pages at a time, and creates in-app notifications for eligible users.
--
-- IT IS A NO-OP UNTIL ALL OF THESE ARE TRUE (each is a separate, audited step):
--   1. notification_controls 'engagement' is ON (Console > Notifications).
--   2. A campaign was approved by a SECOND person and turned on.
--   3. At least one of its templates is approved (non-English also needs a
--      confirmed translation review).
--   4. If the campaign promotes a feature (requires_capability), that
--      capability control was switched on after the feature was verified.
-- Phone delivery additionally needs 'engagement_push' ON, each user's own
-- opt-in, PUSH_NOTIFICATIONS_ENABLED=true on send-push-notifications, and
-- working FCM/APNs credentials (see docs/notifications/runbook.md).
--
-- ROLLBACK: select cron.unschedule('engagement-campaigns');
--           and/or turn the 'engagement' control OFF in the Console.

create extension if not exists pg_cron;

select cron.schedule(
  'engagement-campaigns',
  '*/30 * * * *',
  $$select public.run_active_engagement_campaigns(3, 200)$$
);

-- Optional housekeeping: keep suppression counts for 90 days.
select cron.schedule(
  'engagement-suppression-purge',
  '17 3 * * *',
  $$select public.purge_notification_suppressions(90)$$
);

-- ---------------------------------------------------------------------------
-- Trial notices (added with 20270207000400). Daily at 06:00 UTC (08:00 Kigali).
-- A no-op until the 'subscription_notifications' control is switched ON in the
-- Console. It only reads workspace_plans.trial_ends_at; it never charges,
-- renews or changes access. ROLLBACK: select cron.unschedule('trial-notifications');
-- ---------------------------------------------------------------------------
select cron.schedule(
  'trial-notifications',
  '0 6 * * *',
  $$select public.run_trial_notifications()$$
);

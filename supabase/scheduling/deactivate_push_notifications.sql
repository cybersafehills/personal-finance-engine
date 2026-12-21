-- Rollback for activate_push_notifications.sql. Safe to run at any time, and again.
-- Stops new phone alerts; in-app notifications and registered phones are untouched.
-- An alert already handed to Expo or Apple cannot be recalled.
--
-- Also turn the sender itself off, so a manual call sends nothing either:
--   supabase secrets unset PUSH_NOTIFICATIONS_ENABLED --project-ref zttxsaiywkfrbdxgzbjd

select cron.unschedule(jobname) from cron.job where jobname = 'push-notifications-tick';

-- Verify: select count(*) from cron.job where jobname = 'push-notifications-tick';   -- 0

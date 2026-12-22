-- One-time, MANUALLY-APPLIED schedule for phone push alerts (docs/mobile-push.md).
-- Not a migration, for the same reasons as the other files here (README.md).
--
-- PREREQUISITES (docs/mobile-push.md, "Turn on iPhone alerts"):
--   1. NOTIFICATION_CRON_SECRET is an Edge Function secret (32+ characters) and the
--      SAME value is in this project's Vault as 'notification_cron_secret'.
--   2. Migration 20270313000000 (push device revocation) is applied.
--
-- WHAT IT DOES: every minute, POSTs the send-push-notifications Edge Function. That
-- function sends nothing until the PUSH_NOTIFICATIONS_ENABLED=true secret is set, and
-- then only unread alerts under 24 hours old, to phones registered before the alert.
--
-- Tips and Fold's notes stay off phones: they have their own switch (engagement_push).
--
-- Idempotent: re-running replaces the job.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.call_push_sender()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'notification_cron_secret';

  if v_secret is null then
    raise notice 'notification_cron_secret not in Vault - skipping tick';
    return;
  end if;

  perform net.http_post(
    url := 'https://zttxsaiywkfrbdxgzbjd.supabase.co/functions/v1/send-push-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-notification-cron-secret', v_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
end;
$$;

-- Supabase grants new functions to the client roles by default, so name them too.
revoke all on function public.call_push_sender() from public, anon, authenticated;

select cron.unschedule(jobname) from cron.job where jobname = 'push-notifications-tick';
select cron.schedule('push-notifications-tick', '* * * * *', $$select public.call_push_sender();$$);

-- Verify (after a minute or two; the job run only proves the request was queued, the
-- response proves it was accepted):
--   select jobname, schedule, active from cron.job where jobname = 'push-notifications-tick';
--   select status_code, content, created from net._http_response
--     where content like '%deadTokens%' or status_code <> 200 order by created desc limit 5;
--   200 with "enabled":false -> scheduled, PUSH_NOTIFICATIONS_ENABLED not set yet
--   200 with "enabled":true  -> sending
--   401                      -> the Vault and Edge Function secrets differ
-- Deactivate: run deactivate_push_notifications.sql.

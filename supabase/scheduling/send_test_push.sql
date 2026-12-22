-- Sends ONE test alert to ONE account, to prove phone alerts work (docs/mobile-push.md).
-- Run by hand in the Supabase SQL editor after replacing the address below. Turn Phone
-- alerts on in the app FIRST: an alert older than the phone's registration is never pushed.
--
-- It uses the real path (enqueue_notification_once), as a forecast update: in the inbox at
-- once, on the phone within about a minute, and tapping it opens the forecast. It obeys that
-- person's quiet hours (21:00 to 07:00 by default). Nobody else is notified.

select public.enqueue_notification_once(
  w.id, array[u.id], 'insight.forecast_update',
  'Phone alerts are working', 'This is a test from OneLedger.',
  'forecast', null, 'push-test-' || extract(epoch from now())::bigint
) as notifications_written   -- 1 = sent. 0 = that person turned forecast updates off. No row = wrong address.
from auth.users u
join lateral (
  select id from public.workspaces
  where kind = 'personal' and created_by = u.id order by created_at, id limit 1
) w on true
where u.email = lower('<your OneLedger email>');

-- Did it go? push_sent_at is filled once Expo accepts it:
--   select title, push_attempts, push_sent_at, read_at from public.notifications
--     where dedupe_key like 'push-test-%' order by created_at desc limit 3;

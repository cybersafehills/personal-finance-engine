-- One-time, MANUALLY-APPLIED activation of the referral sweep. Not a migration: pg_cron needs
-- shared_preload_libraries, which the disposable test Postgres cannot set (see README.md).
--
-- Without it friends are still counted when either person opens Invite friends, or when staff press
-- "Check now" in the console. With it, they are counted, told, and paid on their own, and days saved
-- behind a paid plan start by themselves when that plan ends.
--
-- PREREQUISITE: migration 20270317000000 is applied. Run before the first campaign starts.

create extension if not exists pg_cron;

select cron.schedule('referral-sweep', '*/15 * * * *', $$select public.sweep_referrals(500);$$);

-- Verify:     select jobname, schedule, active from cron.job where jobname = 'referral-sweep';
-- Deactivate: select cron.unschedule('referral-sweep');

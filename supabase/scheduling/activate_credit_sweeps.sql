-- One-time, MANUALLY-APPLIED activation of the two OneLedger Credits sweeps. Not a migration:
-- pg_cron needs shared_preload_libraries, which the disposable test Postgres cannot set (see
-- README.md).
--
-- WHO RUNS IT AND WHEN: the Platform Owner (or whoever holds the production SQL editor), by hand in
-- the Supabase SQL editor for the linked project, once, AFTER migration 20270325000000 is applied
-- and BEFORE credits are switched on (credit_controls.enabled = true and CREDITS_ENABLED=true).
-- It is safe to run earlier: with credits off there are no holds or lots, so both sweeps find
-- nothing and change nothing.
--
-- WHAT IT DOES (both functions are in 20270325000000, service role / postgres only, idempotent):
--   credit-hold-release-tick  every 15 min  public.credit_release_stale()
--     Gives back credit holds left open by a crashed request (older than an hour), and holds for a
--     queued delivery (large statements) that no worker settled within 7 days. Without it a crashed
--     request keeps those credits held until someone runs the function by hand.
--   credit-lot-expiry-tick    daily 02:10 UTC  public.credit_expire_lots()
--     Writes an 'expire' ledger row for each promotional/referral lot past its expiry and sets its
--     remaining to 0, so the person's history explains where the credits went. Purchased credits
--     never expire (check constraint), so they are never touched. Without it expired credits are
--     already unspendable (credit_available ignores them); only the history row is missing.
--
-- Neither calls the web app, so no REPORT_CRON_SECRET or Vault entry is needed.
--
-- Idempotent: re-running replaces the two jobs (unschedule only when they exist, then schedule).

create extension if not exists pg_cron;

select cron.unschedule(jobname) from cron.job
 where jobname in ('credit-hold-release-tick', 'credit-lot-expiry-tick');

select cron.schedule('credit-hold-release-tick', '*/15 * * * *', $$select public.credit_release_stale();$$);
select cron.schedule('credit-lot-expiry-tick', '10 2 * * *', $$select public.credit_expire_lots();$$);

-- Verify:
--   select jobid, jobname, schedule, active from cron.job where jobname like 'credit-%';
--   select jobname, status, return_message, start_time from cron.job_run_details d
--     join cron.job j using (jobid) where j.jobname like 'credit-%' order by start_time desc limit 20;
--   select count(*) from public.credit_reservations where status = 'reserved' and not awaiting_delivery
--     and created_at < now() - interval '1 hour';   -- should stay 0 once the tick runs
-- Deactivate: run deactivate_credit_sweeps.sql.

-- Rollback for activate_credit_sweeps.sql. Safe to run at any time, and again: it unschedules
-- only the credit jobs that exist. No credit data is touched - holds stay as they are and expired
-- lots simply get no 'expire' history row until the sweeps run again (expired credits are already
-- unspendable). Leaves pg_cron and the two functions in place; reactivating is re-running
-- activate_credit_sweeps.sql.
--
-- WHO RUNS IT: the Platform Owner, by hand in the Supabase SQL editor, e.g. if a sweep misbehaves.

select cron.unschedule(jobname) from cron.job
 where jobname in ('credit-hold-release-tick', 'credit-lot-expiry-tick');

-- Verify: select count(*) from cron.job where jobname like 'credit-%';   -- 0

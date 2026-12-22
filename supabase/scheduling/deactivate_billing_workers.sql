-- Rollback for activate_billing_workers.sql. Run by hand, at any time, and again if you like: it only
-- unschedules the billing jobs that exist. It changes no subscription, plan, budget or payment record.
-- What it does not undo: Spaces a finished run already moved to Free. See
-- docs/billing/billing-workers-runbook.md, "Undo".

select cron.unschedule(jobname) from cron.job
 where jobname in ('billing-expire', 'billing-reprocess', 'billing-reconcile', 'billing-scrub-payloads');

-- Must be 0.
select count(*) as billing_jobs_left from cron.job where jobname like 'billing-%';

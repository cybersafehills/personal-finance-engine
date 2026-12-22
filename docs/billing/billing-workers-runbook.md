# Billing workers: rehearse, turn on, check, undo

Files: `supabase/scheduling/activate_billing_workers.sql` and `supabase/scheduling/deactivate_billing_workers.sql`.
Nothing here has been run on the live project. The owner runs it, by hand.

| Job | When (UTC) | What it does | Switch |
| --- | --- | --- | --- |
| `billing-expire` | every 15 minutes | Ends plans whose paid time is over, and moves the Space to Free | `subscription_provider_controls`: `enabled` and `reconcile_entitlements` |
| `billing-reprocess` | every 10 minutes | Tries again to apply Apple messages that were kept aside | `BILLING_REPROCESS_ENABLED=true` |
| `billing-reconcile` | daily 03:10 | Compares our records with Apple's. Reports only, changes no plan | `BILLING_RECONCILE_ENABLED=true` |

Without `billing-expire`, a missed Apple "expired" message leaves the paid plan on the Space's record. While plan enforcement is off, the Space then keeps that plan with no end date.

## 1. Rehearse

- [ ] On this computer: `bash supabase/migrations/tests/run_migration_tests.sh`. The "Billing workers" tests run both files against a pretend scheduler.
- [ ] On staging, if there is one: do sections 2 to 5 there first.

## 2. Check before turning on

- [ ] Migration `20270412000000` is live. The file refuses without it: it is what lets a renewal bring budgets and goals back.
- [ ] `REPORT_CRON_SECRET` in Vercel production is the same value as `report_cron_secret` in the Supabase Vault. Do not print either one. The report jobs already use this pair, so if they work, it is right.
- [ ] `APPLE_ROOT_CA_PEM` is set (reprocess and reconcile), and `APPLE_IAP_KEY_P8`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID` (reconcile).
- [ ] Look at what the **first** `billing-expire` run would touch. Counts only:

```sql
select s.environment, s.status, count(*)
  from public.verified_subscriptions s
  join public.subscription_provider_controls c on c.provider = s.provider
 where c.enabled and c.reconcile_entitlements
   and s.status in ('active', 'trialing', 'cancelled', 'past_due') and s.period_end <= now()
 group by 1, 2 order by 1, 2;

select four_plan_enabled from public.plan_enforcement_controls;
```

If the first query shows more than you expect, stop and look at why Apple's messages were missed. If the second says `true`, the run also applies the free limits to every free Space.

## 3. Turn on

1. [ ] Leave `BILLING_REPROCESS_ENABLED` and `BILLING_RECONCILE_ENABLED` unset for now.
2. [ ] Run `activate_billing_workers.sql` in the Supabase SQL editor. It must list three active jobs.
3. [ ] Wait 15 minutes and do section 4. Both routes should answer `{"skipped":"disabled"}`.
4. [ ] Set `BILLING_REPROCESS_ENABLED=true`, deploy, check again.
5. [ ] Set `BILLING_RECONCILE_ENABLED=true`, deploy, check again after 03:10 UTC.

## 4. Check

```sql
-- Did the jobs run?
select j.jobname, d.status, d.return_message, d.start_time
  from cron.job_run_details d join cron.job j using (jobid)
 where j.jobname like 'billing-%' order by d.start_time desc limit 20;

-- What did the website answer? pg_net keeps answers for a few hours, from all jobs together.
select status_code, left(content, 200), created from net._http_response order by created desc limit 20;

-- What did expiry do, and what needs a person?
select action, count(*) from public.billing_audit_log
 where at > now() - interval '1 day' group by 1 order by 1;
```

| Answer | Meaning |
| --- | --- |
| `{"skipped":"disabled"}` | The switch for that job is off. |
| `{"skipped":"not_configured"}` | An Apple setting is missing. |
| 401 | The secret in Vercel and the one in the Vault differ. |
| 200 with counts | Working. |

"succeeded" in `cron.job_run_details` only means the request was sent for the two website jobs. The website's answer is the real result. Actions `expiry:failed` and `reconcile:...` need a person to look.

## 5. Undo

1. Run `deactivate_billing_workers.sql`. It must say 0 jobs left. Safe at any time.
2. Set `BILLING_REPROCESS_ENABLED` and `BILLING_RECONCILE_ENABLED` to `false` and deploy.

This stops new runs. It does not give a plan back to a Space that a run already ended. The usual cause of a wrong ending is a renewal message from Apple that we missed. Then do not edit the plan by hand: ask the person to use Restore in the app. It sends us Apple's newer payment, which puts the plan back and reopens the budgets and goals. Restore changes nothing when Apple has no newer payment than the one we already used; look at the case by hand.

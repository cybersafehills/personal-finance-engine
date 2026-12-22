# Scheduled Financial Reporting: scheduler activation

This directory holds the pg_cron setup for the Daily Financial Report
engine's automatic generation/delivery ticks (Phase F). **Nothing here is
applied automatically.** It is deliberately kept out of
`supabase/migrations/` and is not run by CI or `deploy-supabase.yml`.

## Why this isn't a normal migration

`pg_cron` and `pg_net` require `shared_preload_libraries` set at Postgres
server startup - something only the Supabase platform itself can
configure for a project's actual database. The disposable Postgres this
repo's `supabase/migrations/tests/run_migration_tests.sh` spawns (and the
`postgres:17` service container CI uses) is a vanilla server with no such
preload, so `create extension pg_cron;` fails there. If this were a
tracked migration:

- `run_migration_tests.sh`'s full-chain test would break locally and in
  CI for everyone, not just for reporting work.
- `deploy-supabase.yml` pushes every migration unconditionally once CI is
  green on `main` - scheduling would activate in production the moment
  this branch merges, before the required manual Vault secret (below)
  could ever be set up first.

Keeping it as a standalone, manually-reviewed SQL file avoids both
problems and matches the master prompt's own requirement that scheduler
activation be a separate, deliberate, explicitly-approved production
step (not bundled into the schema/code merge).

## Rollout sequence

1. Everything in `web/app/api/cron/*` and `web/lib/report-generation.ts` /
   `report-delivery.ts` must already be deployed and working - verify by
   calling both routes manually with `REPORT_CRON_SECRET` first (see
   below).
2. Set `REPORT_CRON_SECRET` in Vercel's **production** environment
   variables (`openssl rand -hex 32` for the value).
3. In the Supabase SQL editor for the linked project, store the exact
   same value in Vault:
   ```sql
   select vault.create_secret(
     '<paste the exact REPORT_CRON_SECRET value here>',
     'report_cron_secret',
     'Shared secret for the report-generation/delivery cron routes'
   );
   ```
   Never commit the real secret value to any file, including this one.
4. Run `activate_report_scheduler.sql` once, in full, in the SQL editor.
   It already targets the confirmed production URL
   (`https://www.oneledger.me` - see `SITE_URL` in
   `web/.env.local.example` and `supabase/config.toml`'s own
   `site_url`); only change it there first if that domain ever changes.
5. Verify (see below).

## Manual verification before activating pg_cron

Call each route directly first, so a scheduling problem and a
generation/delivery problem are never debugged at the same time:

```bash
curl -X POST https://www.oneledger.me/api/cron/generate-reports \
  -H "x-report-cron-secret: <the REPORT_CRON_SECRET value>"

curl -X POST https://www.oneledger.me/api/cron/deliver-reports \
  -H "x-report-cron-secret: <the REPORT_CRON_SECRET value>"

# Device pairing v2 cleanup (ADR 0008): flips lapsed `pending` pairing
# sessions to `expired`. Redemption already refuses a stale token, so this
# is housekeeping. Idempotent; returns {"expired":<n>}.
curl -X POST https://www.oneledger.me/api/cron/expire-pairing-sessions \
  -H "x-report-cron-secret: <the REPORT_CRON_SECRET value>"

# Raw-events processor (ADR 0009 / docs/ingestion-pipeline.md): a Supabase
# EDGE FUNCTION (not an /api/cron route). Normalizes captured evidence
# into transactions. Idempotent; returns {"claimed":n,"processed":...}.
# A no-op until DEVICE_PAIRING_V2=enabled AND RAW_EVENTS_PROCESSOR_SECRET
# are set. Schedule via activate_raw_events_processor.sql (1-minute cron).
curl -X POST https://zttxsaiywkfrbdxgzbjd.supabase.co/functions/v1/process-raw-events \
  -H "x-processor-secret: <the RAW_EVENTS_PROCESSOR_SECRET value>"
```

Both are safe to call at any time, any number of times - every candidate
is independently idempotent. With zero users opted into
`report_preferences.daily_report_enabled`/`email_enabled`, both currently
return `{"candidatesEvaluated":0,...}` and do nothing else.

## Verifying pg_cron after activation

```sql
select jobid, jobname, schedule, active from cron.job;
select * from cron.job_run_details order by start_time desc limit 20;
```

## Rollback

Run `deactivate_report_scheduler.sql`. This unschedules both ticks
immediately without touching any report data - reports already
generated/delivered are unaffected, and no report generates automatically
again until `activate_report_scheduler.sql` is re-run. It does not drop
the `pg_cron`/`pg_net` extensions or the `call_report_cron_route()`
function, so reactivating later is just re-running the two
`cron.schedule(...)` calls.

## Operational notes

- Generation and delivery are two independent jobs/ticks, matching
  `report_runs`/`report_deliveries`' own separation - a delivery problem
  never blocks generation, and vice versa.
- Precision guarantee: due work is discovered within 5 minutes of a
  user's configured local generation/delivery time, not exact-minute
  (master prompt §12).
- `call_report_cron_route()` is `SECURITY DEFINER`, owned by `postgres`
  (this project's convention for application-owned objects -
  `supabase/migrations/README.md`), and has no privileges granted to
  `anon`/`authenticated` - only `cron.schedule`'s own job execution ever
  calls it.

## Account erasure tick (`activate_account_deletions.sql`)

Separate file, same shape: a once-daily job (`account-deletion-tick`,
`15 3 * * *`) that POSTs `/api/cron/process-account-deletions`, reusing
the same `call_report_cron_route()` helper and `report_cron_secret` Vault
entry. Drains `account_deletion_requests` past their 30-day grace window
via `execute_account_deletion()` (ADR 0016 section 3, migration
`20261203000000`).

Two independent switches, by design:

- `ACCOUNT_DELETION_ENABLED` (Vercel prod) — users can *schedule* and
  *cancel* deletion, with a 30-day grace. Nothing is ever erased.
- `ACCOUNT_DELETION_EXECUTE_ENABLED` (Vercel prod) — the cron route
  actually calls `execute_account_deletion()`. **Leave this off until the
  cron is scheduled and smoke-tested.** Until then the route returns
  `{"skipped":"disabled","erased":0}` on every tick, so running
  `activate_account_deletions.sql` early is safe.

Rollback: `select cron.unschedule('account-deletion-tick');` (leaves the
helper function and pending requests untouched).

## Statement workers (`activate_statement_workers.sql`)

Separate file, same shape: the Financial Documents Engine's two
background ticks, both reusing `call_report_cron_route()` and the
`report_cron_secret` Vault entry.

- `statement-schedules-tick` (`*/15 * * * *`) → `/api/cron/run-statement-schedules`
  — enqueues a `status='generating'` stub per due `statement_schedules`
  row and advances its `next_run_at`.
- `statement-jobs-tick` (`*/5 * * * *`) → `/api/cron/run-statement-jobs`
  — finalizes those stubs (and any from `createStatement`'s
  async-threshold path): computes + renders the immutable snapshot,
  flips to `ready`, sends the optional link-only "ready" email.

Both ticks hard-check `FINANCIAL_STATEMENTS_ENABLED === "true"` and return
`{"disabled": true}` otherwise, so running `activate_statement_workers.sql`
before or after the flag is flipped is equally safe — they no-op until
Statements is live. Idempotent at any frequency: schedules advance
`next_run_at` per row per tick; job finalize wipes each stub's children
and the flip is conditional on `status` still being `generating`.

Rollback:
```sql
select cron.unschedule('statement-schedules-tick');
select cron.unschedule('statement-jobs-tick');
```
Leaves the helper function and all statement data untouched; nothing
generates automatically again until the file is re-run.

## Integrations export worker (`activate_integration_export_worker.sql`)

Separate file, same shape: one tick (`integration-export-jobs-tick`,
`*/10 * * * *`) that POSTs `/api/cron/run-export-jobs`, reusing
`call_report_cron_route()` and the `report_cron_secret` Vault entry.

The route runs `export_jobs` left `queued` above the 20 000-row inline
threshold, re-claims jobs stuck `processing` past a 15-minute lease, and
purges the stored file (not the history row) of exports older than 7 days.
It checks no `INTEGRATIONS_*` flag — with the Export Center off no jobs are
created, so the tick is a harmless no-op that only runs the purge.
**Not required for GA**: small exports run inline; activate this before
advertising large exports. See `docs/integrations-rollout-runbook.md` §4.

Rollback:
```sql
select cron.unschedule('integration-export-jobs-tick');
```
Leaves the helper function and all export data untouched; large exports
queue again with no worker, small ones still run inline.

## OneLedger Credits sweeps (`activate_credit_sweeps.sql`)

Two pg_cron jobs that call database functions directly (no web route, no
Vault secret). Both functions come from migration `20270325000000` and are
idempotent.

- `credit-hold-release-tick` (`*/15 * * * *`) → `public.credit_release_stale()`
  — gives back holds left by a crashed request after an hour, and holds for a
  queued statement that no worker settled within 7 days.
- `credit-lot-expiry-tick` (`10 2 * * *`, daily) → `public.credit_expire_lots()`
  — records the expiry of promotional and referral lots in the ledger.
  Purchased credits never expire and are never touched.

Run it by hand once the migration is applied and before credits are switched
on (`credit_controls.enabled` and `CREDITS_ENABLED`). With credits off both
jobs find nothing. Re-running is safe: it unschedules the two jobs only if
they exist, then schedules them again.

Rollback: run `deactivate_credit_sweeps.sql` (unschedules only; no credit
data is touched).

## Billing workers (`activate_billing_workers.sql`)

Three jobs: `billing-expire` (every 15 minutes, database function),
`billing-reprocess` (every 10 minutes) and `billing-reconcile` (daily 03:10 UTC),
the last two through `call_report_cron_route()`. Needs migration
`20270412000000`; the file refuses without it. Not run on the live project.
Follow `docs/billing/billing-workers-runbook.md`.

Rollback: run `deactivate_billing_workers.sql`.

## Weekly and monthly summaries (`activate_period_summaries.sql`)

Daily at 06:15 UTC (08:15 Kigali), `POST /api/cron/period-summaries`. Sends each
member "Your week in money" on Monday and "Your <month> in money" on the 1st,
with two more days to catch up. Needs migration `20270408000000`, the deployed
route and `call_report_cron_route`. One alert per person, Space and period.

Rollback: `select cron.unschedule('period-summaries');`

## Phone push alerts (`activate_push_notifications.sql`)

One tick (`push-notifications-tick`, every minute) that POSTs the
`send-push-notifications` Edge Function through its own helper,
`call_push_sender()`, with the `notification_cron_secret` Vault entry. The function
sends nothing until `PUSH_NOTIFICATIONS_ENABLED=true`. Follow the full order in
`docs/mobile-push.md`; `send_test_push.sql` sends one test alert to one account.

Rollback: run `deactivate_push_notifications.sql`.

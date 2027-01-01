# Operational Readiness Report

| Area | Status | Notes |
| --- | --- | --- |
| Health snapshot and initial SLOs | Partially verified | `docs/operational-health.md`; covers ingestion, duplicates, reports, email, reconciliation |
| External uptime monitoring | Missing on `main` | Proposed in #409 |
| Health of statement jobs, push, webhooks, account deletion | Missing | Not in the snapshot |
| Scheduled jobs | Unverified | Schedules are created by hand, not by migrations; there is no heartbeat |
| Error tracking and alerting | Unverified | No error-tracking SDK found |
| Backups and restore | **Unverified** | No restore rehearsal or runbook found |
| Database deploy | Risk | Merging to `main` with green CI applies migrations to production; no automatic rollback |
| Web deploy | Manual | A merge deploys neither the web app nor the console |
| Incident response and support escalation | Draft below | Needs owner names and contacts |

## Incident response (draft, not yet adopted)

1. **Detect**: uptime alert, health endpoint returning 503, user report.
2. **Name one incident lead** and record the start time.
3. **Classify**: S1 exposure or corruption of financial data; S2 sign-in or
   capture unavailable; S3 degraded feature.
4. **Contain**: turn off the affected feature flag; disable the cron job; revoke
   leaked keys; for data exposure, block the route before investigating.
5. **Preserve evidence**: platform and database logs, audit tables. Do not put
   customer data in tickets or chat.
6. **Notify**: for a personal data breach, start the legal clock at awareness
   (see the privacy report) and involve counsel the same day.
7. **Recover**: fix forward with a new migration. Restore from backup only after
   the restore has been rehearsed.
8. **Review** within five working days; add a regression test.

To be filled by the owner: incident lead and deputy, counsel contact, support
address and response times.

## Data recovery rehearsal (for the infrastructure owner)

Restore the latest backup into a separate project, compare row counts for
transactions, accounts, statements and memberships, record the time taken and
the recovery point, and keep the result with these reports.

## Deployment record, 2026-12-13

| What | Evidence |
| --- | --- |
| Database `20270224`, `20270225`, `20270226` | Deploy Supabase succeeded; the log shows `Applying migration 20270226000000_mfa_reset_one_person.sql` |
| Live functions | Signed-out API probe: recovery and reset functions exist and refuse anonymous calls; `console_mfa_reset_request` and `_decide` are gone; `_grant` exists; the three recovery tables refuse anonymous reads |
| Web `52ae5cf5` | `dpl_5anSwcoyV7ZEzPFqDhcFiodZZLDi`, on `app.` and `api.oneledger.me` |
| Console `52ae5cf5` | `dpl_7drXRxRoxJXcs4qWPUWsvYmvSLTL`, on `platform.oneledger.me` |
| Signed-out checks | Protected web and console pages redirect to sign-in; mobile API answers 401; security headers present |

Later the same day the owner confirmed the support address. `SUPPORT_EMAIL` was
set on the web project (production only) and `52ae5cf5` redeployed as
`dpl_8GnzArRSnsp9QAYqQxzNzL8pQm3v`, which replaces the web deployment above. It
serves `app.` and `api.oneledger.me`; the signed-out checks were repeated. The
recovery screen that shows the address needs a signed-in account, so it was not
viewed. The domain has mail records (Zoho); the mailbox itself was not tested.

**2026-12-14, on the owner's instruction:** #433 merged (`5e97ec2`); Deploy
Supabase applied `20270227000000` (log line confirmed); web redeployed from
`5e97ec2` as `dpl_EWK9z6cMTg85TgBjpYiBBF679oVf` on `app.` and `api.oneledger.me`,
signed-out checks repeated. The console was not redeployed: #433 changes no
console code. #434 merged afterwards (test only).

**Not verified:** the `schema_migrations` row itself, the permission rows,
dropped columns, the status check, function bodies and grants to signed-in
roles. The Supabase CLI login and connector no longer have access to this
project. This read-only query, run in the SQL editor, covers them:

```sql
select 'history' k, version v from supabase_migrations.schema_migrations where version >= '20270224'
union all select 'permission', role || ':' || permission from public.console_role_permissions where permission ~ 'mfa'
union all select 'column', column_name from information_schema.columns where table_schema='public' and table_name='mfa_reset_requests'
union all select 'check', pg_get_constraintdef(oid) from pg_constraint where conrelid='public.mfa_reset_requests'::regclass and contype='c'
union all select 'function', p.proname || ' authenticated=' || has_function_privilege('authenticated',p.oid,'execute') || ' service=' || has_function_privilege('service_role',p.oid,'execute')
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname ~ 'mfa'
order by 1, 2;
```

Expected: versions `20270224000000` to `20270226000000`; `reset_customer_mfa`
for `platform_owner`, `platform_admin`, `support_agent` and no other `mfa`
permission; no `decided_*` column; status one of `approved`, `cancelled`,
`used`, `expired`.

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
| Web deploy | Manual | A merge does not deploy the web app |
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

# Staging isolation requirements for billing (for the Codex staging workstream)

Status: requirements, not implementation. At the time of writing, Codex's staging work exists only as **uncommitted changes in its own worktree** (an `EXPO_PUBLIC_ONELEDGER_ENV` split in `eas.json`, a mobile backend validator, and a staging server preflight in CI). That worktree was read, not modified. Nothing below has been agreed with Codex; it is what billing needs from it.

The database allowlist is **not** the boundary. The boundary is that staging and production are separate systems that share nothing.

| # | Requirement | Why |
| --- | --- | --- |
| 1 | Staging uses its **own Supabase project** (own database, auth users, storage). It must be impossible to point a staging build at the production project by configuration mistake alone. | A sandbox event against the production database is the original Phase 2 finding. |
| 2 | Staging has its **own Vercel project and environment variables**. Production variables (`SUPABASE_*`, `APPLE_*`, cron secrets) never appear in staging, and the reverse. | Prevents leakage of production secrets and writes. |
| 3 | Staging sets `BILLING_APPLE_ALLOW_SANDBOX=true`, `BILLING_APPLE_ENABLED=true` and its database `allow_sandbox` on. Production sets the flag false and the database switch off, except during an App Review window. | Three independent controls must agree before a sandbox event applies. |
| 4 | Staging uses **separate App Store Connect keys** (`APPLE_IAP_KEY_P8`, `KEY_ID`, `ISSUER_ID`) and its own App Store Server Notifications URL. Production's key is never used for staging. | Apple chooses sandbox or production by endpoint, so a shared key is not a leak vector, but separate keys keep revocation and audit separate. |
| 5 | Mobile builds carry their environment (`EXPO_PUBLIC_ONELEDGER_ENV`) and **refuse to start** if the API base URL does not belong to that environment. | Stops a staging build talking to production, or the reverse. |
| 6 | A **preflight** in CI fails the staging deploy if any production host name, project reference or key appears in staging configuration. | Catches the mistake before it ships. |
| 7 | Staging data is synthetic. No production export, restore or sync into staging. | Real customer data must not appear in a test system. |
| 8 | Staging crons stay off until needed, and use staging's own `CRON_SECRET`. | A staging cron must never be callable with the production secret. |

## What billing already provides toward this
- Environment is read from the **signed** payload and carried to the database; the client cannot choose it.
- Production refuses sandbox payloads unless the flag **and** the database switch **and** the allowlist all agree.
- The App Review runbook and tests prove the allow, refuse and close paths.

## What billing cannot provide
- Separate infrastructure, secrets and CI preflight (Codex).
- A genuine Apple sandbox payload run end to end (needs App Store Connect products).

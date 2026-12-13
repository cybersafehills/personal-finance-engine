# Release Blocker Register

Status date: 2026-12-13.

| # | Item | Severity | Blocks release | Next step | Owner |
| --- | --- | --- | --- | --- | --- |
| 1 | Household statement visibility | High | Yes | Review and merge #421, deploy web | Owner |
| 2 | Statement import accuracy | High | Yes | Merge #422, deploy web, new mobile build | Owner, Codex |
| 3 | Real provider export formats unconfirmed | High | Yes, for advertised formats | Supply redacted header rows | Owner |
| 4 | Data protection registration and offshore storage authorisation | Legal | Yes, until counsel confirms | Legal review | Owner |
| 5 | No web privacy notice; policy omits some providers | Legal | Yes | Draft and approve, then ship | Owner, then engineering |
| 6 | Backups and restore unverified | High | Yes | Rehearse restore | Codex |
| 7 | Second factor not required for all reads and writes | High | Owner decision | Choose: require it everywhere (web and database, coordinated with native) or accept and document | Owner, Codex |
| 8 | Multi-member Space lookup fix unmerged (#290) | High (functional) | Yes, if households launch | Re-verify and merge | Household owner |
| 9 | Report access fail-closed unmerged (#331) | Medium | Recommended | Re-verify and merge | Owner |
| 10 | Shared rate limits and uptime (#409) | Medium | Recommended | Still relevant. Rebase; renumber its `20270215000000` migration (collides with `main`) | Its author |
| 11 | Membership changes and second factor | Medium | Recommended | Merge #423 | Owner |
| 12 | Account deletion flags in production unchecked | Medium | Yes for app stores | Check and rehearse | Codex, owner |
| 13 | No adopted incident procedure; job heartbeat and alerting missing | Medium | Recommended | Adopt draft; add monitoring | Owner, Codex |
| 14 | Migrations reach production on merge | Medium | No | Review each migration before merge; consider an approval step | Codex |
| 15 | Previously imported rows may be wrong | Medium | Owner decision | Count imports by parser version, then review | Owner |
| 16 | `marketing` advisories, not audited in CI | Low | No | Upgrade astro and sharp; add to audit | Engineering |
| 17 | Web manual entry not idempotent; sign-in limit hardening | Low | No | Follow-up | Engineering |
| 18 | **Not audited:** balances, transfers, concurrency, budgets, recurring items, multi-wallet reconciliation, sync conflicts | Unknown | Yes, until assessed | Audit with adversarial tests | Engineering |
| 19 | **Not audited:** injection, XSS, SSRF, file upload, log and error redaction, webhook authentication | Unknown | Yes, until assessed | Security review | Engineering |
| 20 | **Not audited:** every RPC and table under two-user tests; session expiry, revocation, recovery and enumeration on the live project | Unknown | Yes, until assessed | Adversarial pass | Engineering |
| 21 | Connected-service OAuth tokens are stored unencrypted in a service-only table (noted in the callback code) | Medium | Yes, before those connectors are offered | Encrypt at rest | Engineering |

## Needs a device or production

Capture and notifications on real phones, offline sync conflicts, biometric
lock, push delivery, store account deletion, scheduled jobs, email delivery,
hosted auth settings, and a two-account household walk-through.

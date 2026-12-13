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
| 7 | With two-step on, a password alone can view data | High | Yes | Merge and deploy #427 (web, mobile build), **then** merge #428; try on a phone | Owner, Codex |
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
| 18 | **Not audited:** recurring items, multi-wallet reconciliation, sync conflicts on devices, behaviour under load | Unknown | Yes, until assessed | Audit with tests | Engineering |
| 19 | **Screened only:** injection, XSS, SSRF, uploads, logs, webhooks | Unknown | Owner decision | Penetration test before launch | Owner |
| 20 | **Not tested:** every RPC and table under two-user tests; session expiry, revocation, recovery and enumeration on the live project | Unknown | Yes, until assessed | Adversarial pass | Engineering |
| 21 | Connected-service OAuth tokens are stored unencrypted in a service-only table (noted in the callback code) | Medium | Yes, before those connectors are offered | Encrypt at rest | Engineering |
| 22 | Totals and data export partial above 1000 rows | High | Yes | Merge #426, deploy web | Owner |
| 23 | Budget export formula injection | Medium | Recommended | Merge #425, deploy web | Owner |
| 24 | Web address safety check does not resolve DNS; a signed-in user can query another member's notification preference | Low | No | Follow-up | Engineering |
| 25 | **Unverified:** other direct transaction reads in web and mobile may still be capped at 1000 rows; #426 covers only the totals and export found | Unknown | Yes, until assessed | Review every unpaged read | Engineering |
| 26 | **Unverified:** household isolation of export jobs, accountant packages and import batches | Unknown | Yes, if offered to households | Two-user tests | Engineering |
| 27 | Lost authenticator: recovery codes (#429) and a two-person Support reset (#430) are proposed, not merged. Support reset needs two staff accounts and a published support address; neither path has been tried against real Supabase Auth or in a browser | Medium | Yes, before requiring the second factor (#427) reaches users | Pass CI end-to-end, add a second approver, set `SUPPORT_EMAIL`, try both on staging | Owner, Engineering |
| 28 | **Unverified:** web Server Actions that use the service role after only checking the signed-in user may run before the code is entered | Unknown | Yes, until assessed | Review each and require the code | Engineering |

## Needs a device or production

Capture and notifications on real phones, offline sync conflicts, biometric
lock, push delivery, store account deletion, scheduled jobs, email delivery,
hosted auth settings, and a two-account household walk-through.

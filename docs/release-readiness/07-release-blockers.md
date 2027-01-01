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
| 7 | With two-step on, a password-only token can still read data through the database API | High | Yes | Web gate is live. Ship a phone build with the code prompt, pass the #428 checklist in report 09, then merge #428 | Owner, Codex |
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
| 20 | **Not tested:** every RPC and table under two-user tests; signed-in sign-in, two-step and recovery flows on the live project | Unknown | Yes, until assessed | Owner-supplied test accounts, owner or tester signs in; runbook in report 09 | Owner, Engineering |
| 21 | Connected-service OAuth tokens are stored unencrypted in a service-only table (noted in the callback code) | Medium | Yes, before those connectors are offered | Encrypt at rest | Engineering |
| 22 | Totals and data export partial above 1000 rows | High | Yes | Merge #426, deploy web | Owner |
| 23 | Budget export formula injection | Medium | Recommended | Merge #425, deploy web | Owner |
| 24 | Web address safety check does not resolve DNS; a signed-in user can query another member's notification preference | Low | No | Follow-up | Engineering |
| 25 | **Unverified:** other direct transaction reads in web and mobile may still be capped at 1000 rows; #426 covers only the totals and export found | Unknown | Yes, until assessed | Review every unpaged read | Engineering |
| 26 | **Unverified:** household isolation of export jobs, accountant packages and import batches | Unknown | Yes, if offered to households | Two-user tests | Engineering |
| 27 | Recovery left other sessions signed in, and an unused reset could remove a newer authenticator. Fixed by #433, deployed 2026-12-14; not exercised in production | High | Until smoke-tested | Run steps 3 to 5 of the runbook in report 09 | Owner |
| 28 | **Unverified:** web Server Actions that use the service role after only checking the signed-in user may run before the code is entered | Unknown | Yes, until assessed | Review each and require the code | Engineering |
| 29 | One staff member can reset two-step with no notice to the customer, no delay and self-raised tickets (report 04) | Medium | Owner decision | Approve controls to build | Owner |
| 30 | Support address: `SUPPORT_EMAIL` set to `support@cybersafehills.com` and web redeployed (2026-12-13). Delivery to that mailbox not tested | Low | No | Send it a test message from outside the company | Owner |
| 31 | Production database catalog not inspected: the CLI login and connector are refused (403) | Medium | Yes, until checked | Restore access, or run the query in report 06 | Owner |

## Needs a device or production

Capture and notifications on real phones, offline sync conflicts, biometric
lock, push delivery, store account deletion, scheduled jobs, email delivery,
hosted auth settings, and a two-account household walk-through.

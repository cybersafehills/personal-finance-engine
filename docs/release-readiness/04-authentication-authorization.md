# Authentication and Authorization Report

| Control | Status | Notes |
| --- | --- | --- |
| Server-side session check on protected routes | Partially verified | `web/proxy.ts` uses `getUser()` |
| Open redirect protection after sign-in | Partially verified | `internalRedirectPath` |
| Per-account sign-in lockout (web and mobile API) | Partially verified | Application-level; provider limits are the backstop. Hardening noted in the register |
| Per-IP limits | Partially verified | Provider limits in config; a shared application limiter is proposed in #409 |
| Second factor for sensitive actions | Partially verified | Web actions and mobile API check it; many RPCs enforce it; PR #423 adds membership and invitations, including invite resend in the web app |
| Second factor for reading data | Web deployed; database part proposed | Owner decided it is required (2026-12-13). The web app asks for the code first (live from `52ae5cf5`). Mobile code is on `main` but not in a distributed build. The data API still serves a password-only session until #428. Profile photo files are not covered |
| Lost authenticator | Deployed (#433 included) | Ten one-time codes (hashed, server-only, five wrong tries lock for an hour) and a Support reset approved by one staff member. Both remove the authenticators rather than creating a two-step session. Tested on a local stack only |
| Sign out other sessions | Partially verified | Available in web and mobile settings; recovery does it since `5e97ec2`. Not observed in production |
| Revocation on password change, refresh token rotation, session expiry | Unverified | Local config: one-hour access tokens, rotating refresh tokens, no session time-box or inactivity limit. The live project's settings were not read |
| Hosted auth settings match `supabase/config.toml` | Unverified | `db push` does not sync them |
| Cron and operator endpoints | Partially verified | Constant-time shared secret |
| OAuth callback state | Partially verified | State cookie and workspace-scoped destination check |
| CSRF | Partially verified | Server actions and SameSite cookies; not tested |

Response headers include HSTS, nosniff, same-origin framing and a referrer
policy. There is no script content security policy.

`npm audit --omit=dev`: web and mobile report moderate advisories only.
`marketing` reports critical and high advisories (astro, sharp, zod) and is not
in the CI audit; the site is built as static output, so exposure is mainly at
build time.

## Application security screen

| Area | Status |
| --- | --- |
| Query-filter injection | Screened: the one user-supplied filter string is sanitised |
| Raw HTML | Screened: only locally generated CSS and QR markup |
| Outbound requests to user-supplied URLs | Partially verified: https-only, private addresses and redirects refused; DNS rebinding remains possible |
| Spreadsheet formula injection | Fixed for budgets (#425); statement and integration exports already guard |
| Inbound email webhook | Signature verified before use (read) |
| Uploads | Partially verified: size limits; provider documents trust the declared type and download as attachments |
| Secrets and personal data in logs | Screened by search only; no obvious case found |

This was a search-based screen, not a penetration test.

Native signing and authentication configuration were not touched.

## Audit of the one-person Support reset

Read from the code on `52ae5cf5`, plus local tests. The reset alone gives no
access: the password is still needed. The risk is someone who already has the
password, or control of the account's email, persuading one agent.

### Controls that exist

| Control | Evidence |
| --- | --- |
| Staff need their own two-step session, active staff status and the permission (`console_assert`) | Harness |
| Staff accounts and the agent's own account cannot be targeted | Harness |
| A ticket for that customer and a reason of 10 characters or more are required | Harness |
| Single use, 72 hours, can be withdrawn, one open approval per account | Harness, browser |
| Completion needs a password sign-in; the approval is claimed server-side for that user only | Harness, browser |
| Audit entry for grant and withdrawal; email to the customer after removal | Read |
| The auth server refuses a password-only session that tries to add or remove a factor, or change email or password (`insufficient_aal`) | Measured on local GoTrue v2.196.0 |
| Recovery codes: 64-bit, stored hashed, deleted on use, concurrent guesses serialised | Read, harness |

### Threats and gaps

| Threat | Finding |
| --- | --- |
| Social engineering | The ticket is not independent evidence: the same agent can open it for any customer (`console_support_create`). Its status and age are not checked, and one ticket can back any number of grants. How identity was confirmed is free text |
| Privilege abuse | One agent can grant for any non-staff account. No rate limit, no second look, no alert found. The audit row keeps only the first 8 characters of the customer id |
| Account takeover | No notice to the customer when a reset is **approved** and no waiting period, so the owner learns of it only after removal. Changing the password does not cancel an approval |
| Replay | A used approval cannot be used again. An unused one outlived its authenticator (fixed in #433). It also survives a later successful two-step sign-in |
| Unauthorized recovery | Sessions survived recovery (fixed in #433). After any recovery the password alone works until a new authenticator is set up |
| Denial of recovery | Someone with the password can lock recovery-code entry for an hour at a time |

### Proposed controls (none approved, none built)

1. Email the customer when a reset is approved, with a way to report it. Smallest change, largest effect.
2. A waiting period (for example 24 hours) between approval and use.
3. A written identity-verification procedure for agents, and a ticket the customer raised.
4. Alert the platform owner on each grant; limit grants per agent per day.
5. Cancel an open approval on password change.

Existing functionality covers none of these. #409 (open) adds shared rate limits
for sign-in endpoints, not for staff grants.

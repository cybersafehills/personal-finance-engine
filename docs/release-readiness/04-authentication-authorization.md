# Authentication and Authorization Report

| Control | Status | Notes |
| --- | --- | --- |
| Server-side session check on protected routes | Partially verified | `web/proxy.ts` uses `getUser()` |
| Open redirect protection after sign-in | Partially verified | `internalRedirectPath` |
| Per-account sign-in lockout (web and mobile API) | Partially verified | Application-level; provider limits are the backstop. Hardening noted in the register |
| Per-IP limits | Partially verified | Provider limits in config; a shared application limiter is proposed in #409 |
| Second factor for sensitive actions | Partially verified | Web actions and mobile API check it; many RPCs enforce it; PR #423 adds membership and invitations, including invite resend in the web app |
| Second factor for reading data | Web and mobile merged to main, web not confirmed deployed; database part proposed | Owner decided it is required (2026-12-13). #427 (merged within #430): web and mobile ask for the code first. #428: the database API and live updates refuse a password-only session. Profile photo files are not covered; service-role Server Actions are not all reviewed. ADR 0019 needs updating when both are live |
| Lost authenticator | Merged to main; one-person change open | Recovery codes (#429, merged within #430): ten one-time codes, hashed, server-only redeem, lockout. Support reset (#430): merged with two-person approval. #432 makes it one staff member (owner decision). Both remove the authenticators rather than creating a two-step session. Tested in the database and in a browser against a local stack |
| Sign out other sessions | Partially verified | Available in web and mobile settings |
| Revocation on password change, refresh token rotation, session expiry | Unverified | Provider behaviour; not tested against the live project |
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

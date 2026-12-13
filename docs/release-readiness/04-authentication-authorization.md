# Authentication and Authorization Report

| Control | Status | Notes |
| --- | --- | --- |
| Server-side session check on protected routes | Partially verified | `web/proxy.ts` uses `getUser()` |
| Open redirect protection after sign-in | Partially verified | `internalRedirectPath` |
| Per-account sign-in lockout (web and mobile API) | Partially verified | Application-level; provider limits are the backstop. Hardening noted in the register |
| Per-IP limits | Partially verified | Provider limits in config; a shared application limiter is proposed in #409 |
| Second factor for sensitive actions | Partially verified | Web actions and mobile API check it; many RPCs enforce it; PR #423 adds membership and invitations, including invite resend in the web app |
| Second factor for reading data | **Not enforced everywhere** | Documented behaviour (ADR 0019). Owner decision, see register |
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

Not assessed: a systematic injection, XSS and SSRF review, and log redaction.

Native signing and authentication configuration were not touched.

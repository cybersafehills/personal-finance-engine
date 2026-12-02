# Production domain architecture: audit, plan, rollback, handoff

Status 2026-11-19. **One approved production change was made (step 1 of section 5, below); otherwise nothing in the `web` project or DNS changed.**

> **Applied 2026-11-19 (approved by the owner):** `platform.oneledger.me` on project `web` now 307-redirects to `https://www.oneledger.me` (path preserved). Previous state: no redirect, verified, no branch, serving the customer app. Verified: `platform/`, `/signup`, `/admin` all return 307 to `www`; `www`, `app`, `api`, apex unchanged. **Rollback:** `PATCH /v9/projects/web/domains/platform.oneledger.me` with `{"redirect":null}` (or remove the redirect in Vercel, Project > Domains). One new, separate Vercel project (`oneledger-marketing`) was created and has deployments. Secret values were never read or printed; environment variables are listed by name only.

## 1. Current production inventory (verified read-only)

| Item | Finding |
|---|---|
| Vercel team / project | `dolyindesigns-projects` / `web` (`prj_Bu4VkEft2EJvgxxnYfnkkp6AMCsw`). (The Vercel MCP connection is a different team, `cybersafehills-5623`, with 5 unrelated projects; all audit calls used the CLI authed as `dolyindesign`.) |
| Framework / build | Next.js, Node 24.x, root dir = repo `web/`, default build/install/output. **No Git link** (`link: null`): deploys are manual CLI/dashboard. |
| Domains on `web` | `www`, `app`, `platform`, `api`, apex (308 to www), plus `web-tawny-omega-76.vercel.app`. All verified. |
| Aliased production deployment | `dpl_EKkxtDuSfd1zFMqxGuwFKSdLbsaz` (READY). Two newer READY production deployments exist (`dpl_951Vb…`, `dpl_4Z7no…`) that are not the aliased one: confirm what they are before any rollback. |
| What each host serves today | **All five serve the same customer app.** `/login` and `/signup` return 200 on `app`, `platform` and `api` as well as `www`; `/` and `/admin` redirect to `/login`. |
| Prod env var names (49) | Feature flags, Supabase URL/anon/service-role, `SITE_URL`, Resend, Anthropic, cron secret, etc. **`ENTITLEMENTS_ENABLED` is set in production** (value not read). |

## 2. Findings that change the plan
1. **`platform.oneledger.me` currently exposes customer signup/login** (and `api.` too). No data is exposed (auth-gated, RLS), but the host should not serve the customer app. Needs your approval to fix (see §5, step 1).
2. **No platform console exists.** Only `/admin/directory` and `/admin/ussd` operator tools exist inside the customer app, gated per page by `profiles.is_platform_admin` / `directory_role_grants` (`getDirectoryAccess`). Not present or not verified: subscription/billing admin, payment oversight, support workflows, audit log, enforced MFA for operators, customer-data access controls. **Do not attach `platform.` to anything until built and reviewed.**
3. **Moving `www` to marketing breaks things that depend on it today:**
   - **Scheduled jobs:** production pg_cron jobs POST to `https://www.oneledger.me/api/cron/*` (`supabase/scheduling/*.sql`: reports, statements, bill workers, account deletions). They would hit marketing and fail.
   - **Mobile builds:** `oneledger-mobile/eas.json` sets `EXPO_PUBLIC_API_BASE_URL=https://www.oneledger.me`, so installed builds call `www/api/mobile/*`.
   - **Emailed links:** every email link is built from the `SITE_URL` env var (`lib/site-url.ts`); Supabase `site_url` and the redirect allow-list in `supabase/config.toml` are `www`/apex only. Until both change to `app.oneledger.me`, confirmation / reset / invite links land on marketing.
   - **Existing shared links:** QR codes on issued statement PDFs (`/verify/<token>`), payment-request links (`/r/<token>`), pairing QR (`/pair?c=`), bookmarks.
   - **Sessions:** Supabase session cookies are host-only, so every signed-in user must sign in again once on `app.`. Cross-subdomain cookie sharing is deliberately not used.
4. Auth redirect handling already validates `next` via `internalRedirectPath` (open-redirect protection), a good base. The app does not yet read `plan`/`interval` from signup links.

## 3. Prepared (not live)
- **`oneledger-marketing` Vercel project** (`prj_Iv2Hcif8pMsa4LwEKSKdbJ21lu7c`, team `dolyindesigns-projects`), no domains attached, no Git link. A first deployment (before redirects) went to this project's production environment and is publicly reachable at `https://oneledger-marketing.vercel.app` (200; canonical points at `www`). Later deployments are protected previews. A later `--prod` deploy was blocked by this session's permissions, so the public URL still serves the older build without the rules below. Delete or protect this project if you do not want it public.
- **`marketing/vercel.json`** (configured, **not verified live**): (a) 307 redirects from legacy app page paths (`/login`, `/signup`, `/auth/*`, `/invite`, `/pair`, `/r/*`, `/verify/*`, `/legal/*`, `/transactions`, `/wallets`, `/budgets`, `/settings`, and the other app route segments) to `https://app.oneledger.me/...`, query preserved; (b) rewrite (proxy) of `/api/*` to `https://app.oneledger.me/api/*` so cron jobs and installed mobile builds keep working on `www`; (c) security headers. Pages are redirected, not proxied, because proxied HTML would lose `/_next` assets.
- Marketing CTAs target `https://app.oneledger.me/signup|login` via `PUBLIC_APP_URL` (set at build). The `/signup` route exists today on `app.` (200).

## 4. Target architecture
`oneledger.me` 308 to `www` (unchanged) · `www` = `oneledger-marketing` (plus `/api/*` proxy and legacy-path redirects above, kept until cron and mobile are repointed) · `app` = existing `web` project (customer app, authoritative for plans/entitlements/billing) · `platform` = future `oneledger-platform` project, **unattached until secure** · `api` = unchanged (`/v1/*` rewrite to Supabase in `next.config.ts`; no migration).

## 5. Cutover order (each step needs your approval; none executed)
1. **`platform.`**: DONE (307 to `www`). When `www` moves to marketing, point this redirect at the marketing host or remove it once the real console exists.
2. **Prep app host** (no user impact): add `https://app.oneledger.me/auth/callback` and `/auth/confirm` to the Supabase redirect allow-list (dashboard or `supabase/config.toml` via CI; shared auth config, coordinate with Codex). Verify signup, login, password reset and email confirmation end to end on `app.` using a test account.
3. **Flip `SITE_URL`** to `https://app.oneledger.me` in `web` production env and redeploy `web` from a fresh `origin/main` checkout (never a feature worktree). Set Supabase `site_url` to `app.`. From this point all new emailed links, statement QR codes and request links use `app.`.
4. **Repoint cron** (optional, lets `www` drop the API proxy later): re-run the `activate_*.sql` scheduling scripts with `base_url = 'https://app.oneledger.me'`. Ship new mobile builds with `EXPO_PUBLIC_API_BASE_URL=https://app.oneledger.me`.
5. **Verify the marketing deployment on its preview**: redirect rules, `/api/health` and a cron POST (expect 401 without the secret) through the proxy, CTAs, pricing, 404, legal links (needs approved terms and a web privacy policy).
6. **Move `www`** from `web` to `oneledger-marketing` (apex redirect unchanged). Immediately smoke test: `www/`, `www/pricing`, `www/login` (redirects), `www/api/health`, a mobile API call, one cron tick, an emailed link, a statement `/verify` link.
7. Expect a one-time re-login for users who were signed in on `www`.

## 6. Rollback
- **Domains:** re-assign `www` (and, if moved, others) back to project `web` in Vercel (Domains, or `vercel domains`/API); the `web` project and its deployment `dpl_EKkxtDuSfd1zFMqxGuwFKSdLbsaz` are untouched, so rollback is minutes. Previous assignment: all five hosts on `web`, apex 308 to `www`.
- **Env:** before step 3 record the current `SITE_URL` value (do not paste it into chats); revert it and redeploy `web` to undo. Supabase `site_url`/allow-list: keep old entries (the allow-list change is additive).
- **Do not** delete `web`'s old deployments until the new setup is stable for a release cycle.

## 7. Handoff to Codex (not done by this branch)
Accept `plan`/`interval` on `/signup` and carry them through email verification and checkout (validate against the plan config, never trust the URL for price). Do not hardcode `www` in new code. Coordinate any change to `supabase/config.toml` auth URLs, `SITE_URL`, cron `base_url`, mobile `eas.json`. Build the platform console (roles, MFA, audit log, billing admin, purpose-limited support access) as its own project before `platform.` is attached.

## 8. Not verified / outstanding
Live behavior of the redirect and proxy rules; Supabase dashboard auth settings (only `config.toml` was read); payment-provider callback URLs (no provider exists); what the two newer production deployments are; Lighthouse/a11y; legal pages and web privacy policy (no approved content); owner console (does not exist).

## 9. Step 2 detail: app.oneledger.me auth prep
**Repo:** `supabase/config.toml` now lists `https://app.oneledger.me/auth/callback` and `/auth/confirm` in `additional_redirect_urls` (additive; `site_url` unchanged). `deploy-supabase.yml` runs only `db push` and `functions deploy`, so this does **not** change hosted auth. Do not run `supabase config push` (it would overwrite the whole hosted auth config).

**Dashboard (owner action, Supabase project `zttxsaiywkfrbdxgzbjd`):** Authentication > URL Configuration > Redirect URLs: add exactly `https://app.oneledger.me/auth/callback` and `https://app.oneledger.me/auth/confirm`. Keep all existing entries and leave Site URL as is. Adding entries changes nothing for current users.

**Test on app.* (owner, with a throwaway email you control; this creates a production account, so it was not done by the agent):**
1. `https://app.oneledger.me/signup`: create the account, expect the "Check your email" screen.
2. The confirmation email link will still point at `www` until `SITE_URL` is flipped (step 3); that is expected. To test the app-host link now, replace the host in the emailed `/auth/confirm?...` URL with `app.oneledger.me` and open it: it should confirm and land signed in on `app.`.
3. Sign out and in again on `app.`; run "forgot password" and confirm `/auth/reset-password` works.
4. Delete the test account afterwards via Settings.
Pass criteria: no redirect to a non-allow-listed host, no "redirect URL not allowed" error, session persists on `app.` only.

**Status (2026-11-19):** the two `app.oneledger.me` redirect URLs were added in the Supabase dashboard by the owner (confirmed by screenshot: 10 redirect URLs, Site URL still `https://www.oneledger.me`). Test signup on `app.` not yet run.

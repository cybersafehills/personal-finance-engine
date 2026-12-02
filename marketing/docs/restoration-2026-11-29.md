# Marketing restoration — 2026-11-29

## Verified initial state

The marketing source existed on `claude/redesign-implementation-20372a`, through
commit `3f57309`, but was absent from the current checkout. The saved production
cutover had not been completed.

The existing Vercel marketing project is `oneledger-marketing`
(`prj_Iv2Hcif8pMsa4LwEKSKdbJ21lu7c`), team `dolyindesigns-projects`
(`team_blkJakFTjlpI0P0nOoOe4fe1`). Its only domain was
`oneledger-marketing.vercel.app`.

The customer project `web` (`prj_Bu4VkEft2EJvgxxnYfnkkp6AMCsw`) held
`www.oneledger.me`, `app.oneledger.me`, `api.oneledger.me`, and the apex
`oneledger.me` (308 redirect to `www`). `app.oneledger.me/login` returned 200.
The website root redirected to the customer login. Thus the app subdomain
existed; the website domain was still attached to the customer project.

The connected Vercel plugin belongs to another account. The existing local
Vercel CLI was verified to have access to the intended team and projects.

## Recovered and corrected

- Recovered the marketing directory only; other ongoing app/mobile work was
  not included in the marketing deployment.
- Changed the default and example app origin to `https://app.oneledger.me`.
- Kept the existing canonical website origin at `https://www.oneledger.me`.
- Retained temporary redirects for every existing top-level customer route,
  with matching paths on `app.`.
- Retained the `/api/*` rewrite to `https://app.oneledger.me/api/*` for existing
  mobile builds and scheduled jobs.
- Added QA checks for account-link hosts, complete legacy route coverage, and
  the API proxy.
- Updated the README to describe this architecture and its rollback.

## Validation

`npm run typecheck`: 0 errors, warnings, hints.
`npm test`: pricing tests passed.
`npm run build`: four static pages generated.
`npm run check`: metadata, content and domain-cutover checks passed.

Before cutover, `/api/mobile/config` and `/api/health/email` on `www` both
returned 401 without credentials. Those statuses are expected after cutover,
proving the API remains authenticated and is not replaced by marketing HTML.

## Follow-up

Canonical transactional URLs and future mobile builds can move directly to
`app.` separately. Keep the website's legacy redirects/API proxy while old
links, installed builds or jobs still use `www`. No Supabase settings or app
deployment were changed in this restoration.

## Rollback

Reassign `www.oneledger.me` to Vercel project `web` using the intended team.
The existing apex redirect and `app.` / `api.` assignments can remain intact.

## Completed production cutover

Deployment `dpl_6HdMzomyJuUyBZDcFnmpwY8b82q4` reached READY and was promoted:
`https://oneledger-marketing-bs6bcppat-dolyindesigns-projects.vercel.app`.
`www.oneledger.me` was moved from `web` to `oneledger-marketing` using the
documented `POST /v1/projects/{idOrName}/domains/{domain}/move` API. The returned
assignment was verified. No DNS record edits were needed.

Live checks passed:

- Apex `/`: 308 to `https://www.oneledger.me/`.
- Website `/`, `/pricing`, `/features`: 200, marketing content present.
- Customer `/login`: 200 on `app.oneledger.me`.
- Legacy `/login?next=%2Fsettings`: 307 to the app with query preserved.
- Legacy `/auth/confirm` test URL: 307 to the app with query preserved; no
  confirmation was submitted and no account was created.
- Website `/api/mobile/config` and `/api/health/email`: 401, matching the
  pre-cutover authentication gates.
- Browser navigation from `https://oneledger.me` displayed the marketing
  homepage with login/signup links on `app.oneledger.me`.

Full account sign-in, email delivery and real scheduled-job execution were not
performed. The existing customer app deployment was retained.

# App Experience — technical architecture

## Verified starting point (2026-12-16)

- Monorepo: `web/` (Next.js 16, deployed app.oneledger.me), `oneledger-mobile/`
  (Expo SDK 58 / expo-router, iOS bundle `me.oneledger.app`), `android/`
  (separate Kotlin SMS companion — not the main app), `platform/` (console),
  `supabase/` (Postgres + RLS, migrations deployed by
  `.github/workflows/deploy-supabase.yml`).
- Pay on mobile was a native form sheet (`/pay-sheet`); the `(tabs)/pay` route
  existed only as an empty placeholder slot. Web had no `/pay` page; Pay was
  the `PayLauncher` modal.
- `ui_preferences` exists but is per (workspace, user); the App Experience is
  per person, so it lives on `profiles`.

## Shared contract

`web/shared/app-experience.ts` — pure, imported by web (Deno-tested) and
mobile (Jest-tested):

- `APP_EXPERIENCES = ["classic","express"]`, `parseAppExperience` (anything
  else → `null`; never a route string).
- `resolveExperience({account, device, featureEnabled, payAvailable})`:
  device override > account > Classic; Express only if the flag is on **and**
  Pay is available, else Classic with a `fallbackReason`.
- `startDestination(experience, ctx, expressPath)`: routing precedence —
  not ready (auth/MFA/lock/setup) → explicit target → resume → off-Home →
  preference.
- Discovery policy: `discoveryEligible`, `nextDiscoveryRecord`.
- All user-facing copy (`APP_EXPERIENCE_COPY`).

## Data model (migration `20270309000000_app_experience.sql`)

- `profiles.app_experience text NULL check in ('classic','express')`,
  `profiles.app_experience_updated_at timestamptz`. NULL = never chosen =
  Classic. Existing RLS (`profiles_select_own`, `profiles_update_own`) applies.
- `set_app_experience(text)` — SECURITY INVOKER, validates, stamps server
  time, updates only `auth.uid()`'s row. Granted to `authenticated` only.
- `user_feature_discovery (user_id, feature_key, state, version, shown_count,
  timestamps)`, PK (user_id, feature_key), RLS own-rows select/insert/update,
  cascade-deleted with `auth.users` (account erasure covered).

Additive only; no backfill; no existing policy or grant changed.
Rollback: `drop table public.user_feature_discovery; drop function
public.set_app_experience(text); alter table public.profiles drop column
app_experience, drop column app_experience_updated_at;` (no dependants).

## Feature flag

`APP_EXPERIENCE_ENABLED=true` (server env, web) turns it on for everyone; it
is also the off switch. `APP_EXPERIENCE_WORKSPACE_ALLOWLIST` is optional and
left unset for the general release; set, it limits the option to those
workspaces. Gate: `web/lib/app-experience/gate.ts`.
Mobile receives it as `config.appExperience` from `GET /api/mobile/config`
(`web/lib/mobile-config.ts`), parsed strictly (`=== true`) in
`oneledger-mobile/src/features/pay/parse.ts`. Off ⇒ everyone Classic, no UI,
saved choices kept.

## Mobile

| Piece | File |
|---|---|
| Preference store (account via RPC, per-user secure-store cache, device override) | `src/features/app-experience/store.ts` |
| Launch decision + `useAppExperience()` | `src/features/app-experience/ExperienceLaunch.tsx` (mounted in `app/(app)/_layout.tsx`) |
| Express landing | `src/features/app-experience/ExpressHome.tsx`, route `app/(app)/(tabs)/pay.tsx` |
| Favourite services | `src/features/app-experience/favorites.ts`, `app/(app)/express-favorites.tsx` |
| Discovery | `src/features/app-experience/discovery.ts`, `ExperienceDiscoveryCard.tsx` |
| Settings | `app/(app)/app-experience.tsx`, row in `app/(app)/appearance.tsx`, value in `app/(app)/settings.tsx` |
| Shared Pay action launch | `src/features/pay/launch-action.ts` (used by the Pay sheet and favourites) |
| Explicit-navigation tracking | `src/features/native-actions/routes.ts` (`explicitNavigationReceived`), `src/features/push/PushBridge.tsx` |

**Launch algorithm.** The signed-in `(app)` group only mounts after session,
MFA, app lock and account setup (root `_layout.tsx` `Stack.Protected`
guards), so security always precedes the experience. `ExperienceLaunch`
decides once per sign-in per app process (a cold start, or signing in again; keyed by the session's `last_sign_in_at`, so a resume or app-lock unlock never re-decides):
it waits for the cached preference and the Pay config, at most 2.5 s, then
calls `startDestination` with the current path and whether any deep link,
shortcut or notification arrived. Express + still on Home ⇒
`router.navigate("/pay")`. Resume from background never re-decides.
Late answers never cause a jump (timeout ⇒ stays put).

**Known visual limitation:** Home renders briefly (tens of ms with a warm
cache) before an Express launch moves to Pay; the decision needs the
secure-store read and the Pay config. Avoiding this would require holding the
splash screen on a network answer, rejected as a startup-latency risk.

## Web

| Piece | File |
|---|---|
| Server state (flag, Pay gate, profile, device cookie, discovery) | `web/lib/app-experience/state.ts` |
| Actions (save account/device, clear device, record discovery) | `web/app/settings/appearance/experience-actions.ts` |
| Settings UI | `web/components/app-experience/AppExperienceForm.tsx`, `web/app/settings/appearance/page.tsx` |
| Express landing | `web/app/pay/page.tsx` |
| Discovery | `web/components/app-experience/ExperienceDiscoveryCard.tsx`, used in `app/page.tsx`, `app/settings/page.tsx` |
| Launch routing | `web/proxy.ts` (`isLaunchRequest`, `opensOnPay`) |

**Launch algorithm.** In `proxy.ts`, after the session, pre-launch and MFA
checks: a signed-in `GET /` with no query, `Sec-Fetch-Dest: document`, no
`RSC`/prefetch header and no `ol_launched` cookie is a launch. The proxy sets
the session cookie `ol_launched` (no Max-Age, httpOnly) and, if the
experience is Express (device cookie `ol_app_exp_device` first, else one
`profiles` read), redirects to `/pay`. Every other route, bookmark, refresh
after the first and in-app navigation is untouched; no loop is possible
because the cookie is set before the redirect and `/pay` sends anyone without
Pay back to `/`. Signing out and visiting /login clears `ol_launched`, so the
next sign-in is a launch. With a workspace allowlist set, the web launch stays
Classic (the Space isn't known in the proxy); settings and `/pay` still work.

## Concurrency and offline

Last server write wins (`app_experience_updated_at = now()` in the RPC). Each
device re-reads the account value on load; the cache only serves offline.
Device overrides are local by design. Discovery: a final answer (dismissed /
completed) beats any later "presented" from another device
(`laterRecord`, `nextDiscoveryRecord`).

## Decisions and trade-offs

1. `profiles` column instead of a new preferences table — one value per
   person, existing RLS, no new table to secure.
2. Per-person, not per-Space — switching Space must not change the start screen.
3. RPC write — server timestamp, validation in one place.
4. Device override in secure store / httpOnly cookie — no device IDs or
   fingerprinting.
5. Mobile Express is the existing tab slot, not a new navigator — no duplicate
   stacks, selected-tab state stays consistent, the Pay button is unchanged.
6. Reused `PayLauncher` (new `embedded` prop) and `launchPayAction` — no
   duplicated financial workflow.

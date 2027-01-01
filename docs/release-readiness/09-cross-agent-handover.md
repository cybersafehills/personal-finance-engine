# Cross-Agent Engineering Handover

## Merge notes

- #421, #422 and #423 each add a `source` line to
  `supabase/migrations/tests/run_migration_tests.sh`; later merges get a small
  conflict. Keep every line. The function-grant count in the harness must be
  **added up**, not picked, where #421 and #419 both change it.
- Migration versions: `20270220000000` (#421), `20270221000000` (#422),
  `20270222000000` (#423). Merge in that order. They were moved because #419
  uses `20270216000000` and `20270217000000`. #409 still uses `20270215000000`,
  which `main` already has. The deploy workflow uses `db push --include-all`,
  so merging in a different order from the numbering still applies everything.
- #421 also changes the `authenticated` function-grant count in the harness.
- Each merge applies its migration to production. The web app needs a manual
  deploy.

- #425 and #426 are web only and need a web deploy. #426 changes budget and
  export reads in `web/lib/queries.ts`, which other branches also edit.

## For Codex (infrastructure, native)

- New mobile build needed for #422 (import screen).
- Rehearse backup and restore; confirm the database region.
- Check scheduled jobs exist and add a heartbeat and external uptime check.
- Check production flags for account deletion and AI providers, and hosted auth
  settings against `supabase/config.toml`.
- Second factor for reads (owner decision). #427 changes when the Spaces,
  setup and offline providers start; it needs a mobile build and a test on a
  phone with two-step on. #428 makes a password-only session get 401
  `mfa_required`, which offline sync treats as "sign in again".
- Order: deploy #427 to the web, then merge #428. Before #428, check that
  production's `authenticator` role has no existing `pgrst.db_pre_request`.
- If the #428 hook misbehaves, every data request fails. Rollback:
  `alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';`
- After #428 applies, sign in to the staff console with a two-step account. Any
  new screen that calls the database before the code needs a path exception.

## For the subscription and billing agent

- No billing, entitlement or payment integration code was changed.
- Membership and invitation writes now require a completed second factor for
  accounts that have one (#423). Invite limit and seat logic were not changed;
  the existing harness limit checks pass.
- #427, #429, #430 and #432 are on `main`; web and console are deployed from
  `52ae5cf5`.
- #419 and these fixes all edit `run_migration_tests.sh`. #428 also raises the
  public function count by one and the signed-in count by two, and allowlists
  its hook in `two_tenant_isolation.sql`.
- `docs/commercial-release-readiness.md` (#419) is separate and was not edited.

## Other open work

- #290, #331 and #409 are unmerged and not owned by this assignment. None was
  merged or modified.

## For Codex: recovery now ends phone sessions (#433, live since 2026-12-14)

- After a recovery the phone is signed out when it next refreshes its token.
  Sign-out closes the offline database but does not delete it (read from the
  code; `destroyUserDatabase` has no caller). Test on a device that queued
  changes survive sign-out and sign-in.
- No authentication change to mobile code was made. The Codex worktrees showed
  no uncommitted or unmerged auth changes on 2026-12-13; #412 (open) edits
  `SessionProvider.tsx`.

## Before #428 merges

| Client | State |
| --- | --- |
| Web and recovery | Deployed web asks for the code first. Gate and recovery specs passed locally with #428's migration |
| Data API | `mfa-api.spec.ts` passed locally; CI passed on the PR. The branch now conflicts with `main` in `run_migration_tests.sh`; re-add the counts and rerun |
| Mobile code | On `main`, data providers wait while the code is required (read). **No distributed build or device test** |
| iOS extensions (#412) | Not assessed: what they call with a password-only session |
| Older installed builds | Would receive 401 `mfa_required`; confirm none are in use or that they handle it |
| Staff console | Not exercised with the hook |

## Production smoke runbook (needs the owner)

Use two accounts created for testing only, never a real customer's. The tester
types every password and code. A Support reset removes that account's factors.

1. Sign in, turn on two-step, create recovery codes, sign out.
2. Sign in: only the code prompt shows until the code is entered.
3. Second browser at the code prompt; recover with a code in the first. Expect
   both signed out (after #433).
4. Turn two-step on again. Log a ticket, approve a reset, withdraw it: no reset
   offered. Approve again, complete it: signed out, password works, email sent.
5. Approve a reset, then recover with a code and set up a new authenticator: no
   reset offered (after #433).
6. Signed out, protected pages redirect to sign-in.

Expiry (72 hours) is covered by tests; do not alter production rows to force it.

## Coordination

- A separate session ("Account recovery hardening") is adding recovery
  safeguards stacked on #433, with migrations from `20270228000000`. This
  assignment uses no migration after `20270227000000`. Check its work against
  the gaps in report 04 so controls are not built twice.
- #419 uses `20270216000000`, which `main` now also has (from #431). One of
  #419's files must be renumbered before it merges.

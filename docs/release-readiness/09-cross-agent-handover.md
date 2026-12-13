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
- If the second factor is to be required for reads, the mobile session handling
  and offline sync must be planned with it: a database rule would return empty
  results to a first-step session.

## For the subscription and billing agent

- No billing, entitlement or payment integration code was changed.
- Membership and invitation writes now require a completed second factor for
  accounts that have one (#423). Invite limit and seat logic were not changed;
  the existing harness limit checks pass.
- #419 and these fixes all edit `run_migration_tests.sh`.
- `docs/commercial-release-readiness.md` (#419) is separate and was not edited.

## Other open work

- #290, #331 and #409 are unmerged and not owned by this assignment. None was
  merged or modified.

# Cross-Agent Engineering Handover

## Merge notes

- #421, #422 and #423 each add a `source` line to
  `supabase/migrations/tests/run_migration_tests.sh`; later merges get a small
  conflict. Keep every line.
- Migration versions: `20270217000000` (#421), `20270218000000` (#422),
  `20270219000000` (#423). Merge in that order.
- #421 also changes the `authenticated` function-grant count in the harness.
- Each merge applies its migration to production. The web app needs a manual
  deploy.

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
  accounts that have one (#423). Seat-limit logic is unaffected.
- `docs/commercial-release-readiness.md` (#419) is separate and was not edited.

## Other open work

- #290, #331 and #409 are unmerged and not owned by this assignment. None was
  merged or modified.

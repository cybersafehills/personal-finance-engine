# Stabilization release: order, gates and remediation

## Before anyone merges

Merging to `main` applies the database migrations and Edge Functions to production as soon as CI passes.
Web and the staff console are deployed by hand afterwards.

Merge only when all of these are true:

| Gate | Why | Owner action |
| --- | --- | --- |
| The production deploy waits for a person | Database changes cannot be taken back | Add a required reviewer to the `production` environment (repository settings, no file change) |
| Independent validation of the exact commit passed | The integrator cannot sign off their own build | QA |
| A second staff approver exists, or the owner accepts that privileged recovery cases cannot be completed | `20270228000000` requires two people for those | Owner |

## The second release: two-step to read data

`20270229000000` (data API and live updates) and `20270229000100` (stored files) are **not** in this
release. They ship afterwards, once a mobile build with the two-step code prompt is with users and checked
on a device (owner decision, 14 December 2026). Until then a password-only session on an account with
two-step on can still read that account's data directly: this stays an open release blocker (D1). The
second release is the branch `claude/release-two-step-reads`: this one plus those files and their tests.

## Release order

1. Build and check the mobile app (needed for the second release, not for this one).
2. Merge. CI runs. The deploy job waits for approval.
3. Approve: migrations, then Edge Functions.
4. Immediately deploy web and the staff console from the merged commit.
5. Smoke test: sign in with and without two-step, a statement in a household, an export, a budget total.
6. Turn on security notices (`supabase/scheduling/activate_security_notices.sql`).
7. Historical files (`scripts/household-remediation.ts --before <time of step 4>`): run the count, get the
   owner's separate approval of an impact assessment, run again with `--execute`, then count again. It
   moves affected statements, packs, exports and accountant packages into a private quarantine; purging
   that is a further decision. Copies already downloaded, emailed or synced elsewhere cannot be recalled.

Database goes before web because the new web code calls functions that only exist after the migrations.
Between steps 3 and 4 the old web worker can still build a household statement from accounts its creator
cannot see, and old staff-console and web calls for Support resets fail. Keep that window short and do
step 7 with a cutoff after step 4.

This release changes the `reconcile-balances` Edge Function and the mobile app (totals past 1,000 rows), so it
needs its own mobile build. Shared household Spaces become selectable again here, which is why the household
statement and export fixes must never ship after that part.

Migrations are forward only. To undo a behaviour, ship a new migration; web rolls back by redeploying.

## Migration sequence

| Version | Content |
| --- | --- |
| `20270220000000` | Household statements private to their creator |
| `20270221000000` | Statement import accuracy |
| `20270222000000` | Membership changes require two-step |
| `20270228000000` | Recovery hardening |

Billing (#419) uses `20270301000000` to `20270301000400`; `20270302000000` onward is free. The earlier
clash at `20270228000000` was resolved by moving billing. `20270303000000` is released and will not ship.
The deploy uses `db push --include-all`, so a later merge of an earlier version still applies.

## Not in this release

Billing (#419), launch rate limits (#409), iOS system actions (#412), launch-day opening (#413). No plan,
price, entitlement or feature switch changes. #419 conflicts only in the migration test runner.

# Migration version allocation (shared register)

Why this exists: `supabase db push --include-all` keys on the 14-digit version. A duplicate version is silently half-applied (the second file is treated as already applied). Several sessions write migrations in parallel, so versions are reserved here and checked against `main`, open PRs and unpushed local worktrees before use.

Checked on 2026-12-13 against: `origin/main` (52ae5cf5), every remote branch, and every local worktree.

| Range | Owner | State |
| --- | --- | --- |
| up to `20270226000000` | `main` | applied by `Deploy Supabase` as merged |
| `20270220`, `21`, `22`, `23`, `27` (`000000`) | security PRs #421, #422, #423, #428, #433 | open |
| `20270228000000_mfa_recovery_hardening` | `security/recovery-hardening` (local, unpushed) | **reserved by the security session. Unchanged.** |
| `20270229000000_second_factor_required_for_reads` | `security/two-step-reads-reconciled` (security session; reported by that session, not verified here) | reserved |
| `20270315000000`, `000100`, `000200`, `000300`, `000400` | commercial billing (PR #419) | open, never applied anywhere |
| `20270315000500_billing_storekit_purchase_window` | StoreKit client branch (`claude/oneledger-ios-subscriptions-80aab1`) | open: 3-day intent window, an ended subscription may move to a new Space, trial auto-renew toggles stay trialing |
| `20270315000600_annual_prices_v3` | same branch | open: yearly prices 40,000 / 60,000 / 150,000 (owner-approved 15 December 2026) |
| `20270315000700_weekly_prices_v2` | same branch | open: weekly prices 1,500 / 3,000 (owner-approved 16 December 2026) |
| `20270302000000` onward | **free** | take the next unused one and add a row. `20270303000000_household_statement_privacy` was **released** on 2026-12-14 at the recovery session's request: it will not ship (PR #421 covers the fix; draft #437 is closed). `20270228000000` and `20270229000000` stay reserved. |

Resolution of the collision: billing used `20270228000000..000400`, which clashed with `mfa_recovery_hardening` at `20270228000000`. Billing was **not yet applied anywhere** (PR #419 is unmerged), so billing moved to `20270315000000..000400`. Nothing already applied was renumbered. The security session's file is untouched.

Other collisions found while checking (not billing's to fix):
- #409 (`feat/launch-rate-limits-and-uptime`): its `20270215...` is already taken on `main` by `partner_brand_creatives`, and the untracked `20270210000000_rate_limit_buckets.sql` in the primary checkout collides with `main`'s `20270210000000_free_plan_limit_rules.sql`. The owner of #409 must renumber to `20270302000000` or later before pushing.

Verification of the combined chain: `main` + #421, #422, #423, #428 and #433's migrations + `mfa_recovery_hardening` + the five billing migrations, applied in order to a fresh PostgreSQL 17 cluster by `supabase/migrations/tests/run_migration_tests.sh`. No duplicate versions. Result in `phase4-handover.md`, section 4.

## SMS readiness allocation, 20 December 2026

| Range | Owner | State |
| --- | --- | --- |
| `20270401000000` through `20270401000005` | SMS readiness, draft PR #502 | Reserved for the six unpublished readiness migrations, moved forward from `20270329` after #491 and the notification migration merged. Checked against main `8a9d5016`, all refreshed remote branch references and 68 local worktrees. |

## Build 4 billing fixes, 22 December 2026

| Version | What it does | State |
| --- | --- | --- |
| `20270412000000` | Renewing a plan reopens the budgets and goals its lapse archived (014). Must be live **before** `billing-expire` is scheduled. | Not applied |
| `20270412000100` | Sandbox credit packs only for a test account on `billing_sandbox_spaces` (037). | Not applied |
| `20270412000200` | Only the server can give a credit hold back (045). Also: account erasure removes the person's email from the sign-in attempts, Space invites and launch list (016). | Not applied |

# Migration version allocation (shared register)

Why this exists: `supabase db push --include-all` keys on the 14-digit version. A duplicate version is silently half-applied (the second file is treated as already applied). Several sessions write migrations in parallel, so versions are reserved here and checked against `main`, open PRs and unpushed local worktrees before use.

Checked on 2026-12-13 against: `origin/main` (52ae5cf5), every remote branch, and every local worktree.

| Range | Owner | State |
| --- | --- | --- |
| up to `20270226000000` | `main` | applied by `Deploy Supabase` as merged |
| `20270220`, `21`, `22`, `23`, `27` (`000000`) | security PRs #421, #422, #423, #428, #433 | open |
| `20270228000000_mfa_recovery_hardening` | `security/recovery-hardening` (local, unpushed) | **reserved by the security session. Unchanged.** |
| `20270301000000`, `000100`, `000200`, `000300`, `000400` | commercial billing (PR #419) | open, never applied anywhere |
| `20270229000000_second_factor_required_for_reads` | security (reconciled #428, local `security/two-step-reads-reconciled`) | open; replaces #428's `20270223000000` |
| `20270302000000_rate_limit_buckets` | #409 (renumbered in the integrated candidate from `20270215000000`) | open |
| `20270303000000` onward | **free** | take the next unused one and add a row |

Resolution of the collision: billing used `20270228000000..000400`, which clashed with `mfa_recovery_hardening` at `20270228000000`. Billing was **not yet applied anywhere** (PR #419 is unmerged), so billing moved to `20270301000000..000400`. Nothing already applied was renumbered. The security session's file is untouched.

Other collisions found while checking (not billing's to fix):
- #409 (`feat/launch-rate-limits-and-uptime`): its `20270215...` is already taken on `main` by `partner_brand_creatives`, and the untracked `20270210000000_rate_limit_buckets.sql` in the primary checkout collides with `main`'s `20270210000000_free_plan_limit_rules.sql`. In the integrated candidate #409's migration is `20270302000000_rate_limit_buckets.sql` (PR #409 itself still carries the colliding name until its owner applies the same rename).

Verification of the combined chain: `main` + #421, #422, #423, #428 and #433's migrations + `mfa_recovery_hardening` + the five billing migrations, applied in order to a fresh PostgreSQL 17 cluster by `supabase/migrations/tests/run_migration_tests.sh`. No duplicate versions. Result in `phase4-handover.md`, section 4.

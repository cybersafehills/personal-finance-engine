# Commercial engineering: Phase 4 integration handover

Branch `feat/commercial-phase4`: PR #419's head (`61ae41c0`) plus `origin/main` at `52ae5cf5` (through #432), plus the Phase 4 changes. **Local only: not pushed, no PR opened, nothing merged, deployed or applied to production.** Everything is dark.

## 1. Read this first: three findings

1. **`ENTITLEMENTS_ENABLED` is `true` in production.** Verified with `vercel env pull` against the `web` project on 2026-12-13. Phase 3 and the earlier docs said it was unset. Entitlement gates are therefore live today. The forecast change cannot reach anyone, because `INTELLIGENCE_ENABLED` is empty (off), but the *other* gates (shared Spaces, multiple sources, rules, scheduled reports, extended history, Business controls) are live. Whether they are refusing real users depends on `workspace_plans`, which I could not read (the Supabase CLI account is refused with 403 on the production project). **Please check this yourself**, for example `select plan, assigned_by, count(*) from workspace_plans group by 1, 2;`. I changed nothing.
2. **Merging PR #419 applies its migrations to production automatically.** CI success on `main` triggers `Deploy Supabase`, which runs `supabase db push --include-all`. There is no separate approval step after the merge.
3. **PR #419 cannot merge as it is.** It conflicts with `main` (`run_migration_tests.sh`), and its first migration version `20270216000000` is already taken on `main` by `notification_approval_separation` (#431). Left as it was, `db push` would treat billing's first migration as already applied and **silently never run it**. This branch renumbers all four to `20270228000000`..`000300`.

## 2. What Phase 4 changed

| Area | Change | Files |
| --- | --- | --- |
| Migration numbering | Billing migrations renumbered after every version on `main` and in open PRs; references updated | `supabase/migrations/20270228000*`, docs, `billing_engine.sh`, `activate_billing_workers.sql` |
| Harness | Merged conflicts; tripwires: public tables 200 (196 + 4 billing), authenticated-executable functions 263 (259 + 3 billing console reads + 1 sandbox view) | `run_migration_tests.sh` |
| Sandbox boundary | New database switch `subscription_provider_controls.allow_sandbox` (default off, checked inside the apply function); allowlist guard refusing a Space with production billing history; audit of allowlist changes | `20270228000400_billing_phase4_controls.sql` |
| Unresolved events | 30-day flag and 90-day review, recorded decisions, nothing deleted. Called from the existing reprocess cron, **no new worker** | same migration, `billing-reprocess/route.ts`, `unresolved-events.md` |
| Console | `console_billing_sandbox_spaces()` (read-only, masked, audited) and escalation fields in the review queue; discrepancy contract written | same migration, `console-contract.md` |
| Web | `sandbox_disabled` handled like the allowlist refusal (audited, not parked) | `process-apple.ts` (+ test) |
| Tests | Commercial policy lock (8 products, one group, trial, intervals, annual prices unpublished); about 40 new harness assertions; runbook exercised end to end | `commercial_policy_test.ts`, `billing_engine.sh` |
| Docs and runbook | Policy matrix, eight-feature classification, Business cash-flow spec, App Review account, staging requirements | `docs/billing/*`, `supabase/ops/app_review_sandbox_space.sql` |

Not changed on purpose: prices, plan limits, plan copy, any switch, the marketing pricing page, security code, Codex's worktree.

## 3. Validation results

All run locally on this branch on 2026-12-13 (merge of `origin/main` `52ae5cf5` into PR #419's head, plus Phase 4). **Not run remotely**: the branch is not pushed. PR #419's own head `61ae41c0` passed all nine remote checks (Deno, migration chain, web build, android, check, e2e/accessibility, three npm audits) before this work.

| Check | Result |
| --- | --- |
| Migration harness (`run_migration_tests.sh`, disposable Homebrew PostgreSQL 17, from the repo root), including billing adversarial tests, sandbox isolation, escalation, the App Review runbook and both tripwires | **1,881 passed, 0 failed** (final run) |
| Web Deno tests (`deno test --config web/lib/deno.json web/lib`) | **1,353 passed, 0 failed** (includes 6 commercial-policy locks and the new `sandbox_disabled` case) |
| `deno fmt --check supabase/functions supabase/migrations/tests` | clean (82 files) |
| Web lint (`npm run lint`) and production build (`next build`, placeholder Supabase env) | both pass; all billing routes compile |
| Mobile typecheck (`tsc --noEmit`), after `npm ci` from `package-lock.json` | passes |
| Mobile Jest (previously omitted) | **240 suites, 2,158 tests, all pass.** The first full run showed 6 suites / 7 tests failing with `Exceeded timeout of 20000 ms` while the harness ran in parallel; the same six suites pass (193 tests, 9 s) when run alone |
| Platform console: typecheck, lint, `node --test` | pass, 56/56 |
| Integration regression against latest compatible `main` | the harness and Deno suites above run on `main` `52ae5cf5` merged with billing; no security-PR migration (#421, #422, #423, #428, #433) was applied in the harness, so their combination with billing is analysed (section 4), not executed |

Honest caveats:
- **Harness flake, pre-existing and unrelated.** One earlier harness run failed a WhatsApp test whose output visibly contained the expected text; it passed on the next run with no change. The helpers use `printf | grep -q` under `pipefail`, which can fail by SIGPIPE on multi-line output. Not fixed here (it affects hundreds of call sites); the one-line remedy is `grep -q "$3" <<<"$2"` in each helper.
- The harness proves database behaviour with fake provider payloads, not genuine Apple ones.
- Remote CI for this branch is still to be run.

## 4. Migration compatibility report

**Versions.** Newest on `main`: `20270226`. Open PRs: #421 `20270220`, #422 `20270221`, #423 `20270222`, #428 `20270223`, #433 `20270227`, #409 `20270215` (already collides with main's `20270215000000_partner_brand_creatives`; its owner needs to renumber, not billing). Billing: `20270228000000`, `...000100`, `...000200`, `...000300`, `...000400`. No duplicate versions among the set on `main` plus #419-phase-4, and none among the open PRs listed. `--include-all` tolerates out-of-order application if #421 to #433 merge later.

**Object overlap with the security PRs (#421, #422, #423, #428, #433).** Compared function, table and policy names in each migration with billing's: **none overlap.** #421 replaces statement-read helpers and policies on statement tables; #428 adds `second_factor_satisfied` and `require_second_factor_for_api` and nine restrictive read policies on ledger tables; #423 adds a membership guard; #433 touches MFA reset functions; #422 replaces `_import_statement_rows`. Billing replaces only `create_subscription_intent`, `expire_verified_subscriptions`, `apply_verified_subscription_event`, the three `console_billing_*` reads, and adds new tables and functions.

**Behavioural compatibility.**

| Concern | Finding |
| --- | --- |
| MFA enforcement (#428) vs purchase intents | `POST /api/mobile/billing/intents` calls the database as the user, so an enrolled-but-password-only session gets `401 mfa_required`. The native client must treat it as "complete the code", not a billing error (`handover.md`). |
| MFA vs restore and transaction submit | `POST /api/mobile/billing/apple/transaction` authenticates the user and then writes with the service role, so #428 does not cover it. Low risk (the payload is Apple-signed and tied to a minted intent); intentional so a payment is never lost. Decision for the security workstream. |
| Apple notifications and crons | Service role or signature authenticated; unaffected by #428. |
| Platform Console access | `console_billing_*` use `console_assert('view_billing')` (aal2). #428 exempts `console_my_access` so the console can ask who it is; billing needs no exemption. |
| Household authorisation (#421/#423) | Billing is Space-owner-only (`create_subscription_intent` checks owner); no household read paths are touched. |
| Recovery codes and reset (#429/#430/#432/#433) | No interaction. |
| Scheduled workers | Billing workers are not scheduled. `activate_billing_workers.sql` is unchanged except for the version references and is not run by any workflow. |
| Harness tripwires | Every open PR edits the same two tripwire lines. Whichever merges last must re-sum them. After #419 and #428 are both on `main` the numbers are not simply additive; **re-run the harness on the merged result**. |

**Deployment side effects of merging.** `Deploy Supabase` applies every pending migration in one `db push --include-all`, and deploys Edge Functions. Billing's five migrations are additive and dark: new tables, new functions, one new column with a safe default, three replaced functions whose behaviour is unchanged while every provider switch is off. The one behaviour change is stricter (sandbox refused unless the new switch is on). After the merge, verify with read-only queries: the five versions in `supabase_migrations.schema_migrations`, `select * from subscription_provider_controls` (all `enabled = false`), and `select count(*) from billing_transactions` (0).

**Rollback of a migration.** Not reversible from the CLI, and the ledger and audit tables are append-only by design. A problem is fixed forward with a new migration; the safe emergency measure is the switches in section 6.

## 5. Production configuration inventory

"Verified" means read from production in this session. Variable **names** were listed, and only two values were read (`ENTITLEMENTS_ENABLED`, `INTELLIGENCE_ENABLED`). Nothing was changed.

| Name | Layer | Production now | Needed before billing can work |
| --- | --- | --- | --- |
| `ENTITLEMENTS_ENABLED` | Vercel `web` | **`true` (verified)** | Already on. Owner review (section 1). |
| `INTELLIGENCE_ENABLED` | Vercel `web` | empty / off (verified) | Not a billing prerequisite. Forecast stays unreachable while off. |
| `INTELLIGENCE_ALLOWLIST` | Vercel `web` | not present (verified) | n/a |
| `BILLING_APPLE_ENABLED` | Vercel `web` | **not present** (verified) | `true` for staging; for production only at activation |
| `BILLING_APPLE_ALLOW_SANDBOX` | Vercel `web` | **not present** (verified) | staging `true`; production `false` except an App Review window |
| `BILLING_REPROCESS_ENABLED`, `BILLING_RECONCILE_ENABLED` | Vercel `web` | **not present** (verified) | on only when each worker is activated |
| `APPLE_ROOT_CA_PEM`, `APPLE_BUNDLE_ID`, `APPLE_APP_APPLE_ID` | Vercel `web` | **not present** (verified) | required for production verification |
| `APPLE_IAP_KEY_P8`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID` | Vercel `web` (secret) | **not present** (verified) | required for reconciliation; separate keys for staging |
| `REPORT_CRON_SECRET` | Vercel `web` | present (value not read) | already used by existing crons |
| `subscription_provider_controls.enabled`, `.reconcile_entitlements`, `.allow_sandbox` | Database | **not verified** (403) | all false until activation |
| `plan_enforcement_controls.enforce` | Database | **not verified** (403) | stays false |
| `plan_limit_rules` (Free 2/2/1, Personal 5/5/3) | Database | not verified; defined by migrations on `main` | n/a |
| `billing_sandbox_spaces` | Database | not verified; table is created by this PR | empty |
| pg_cron billing jobs | Database | not verified; `activate_billing_workers.sql` has never been run by any workflow | none until activation |
| App Store Connect products, group, trial offer, price points, Paid Apps Agreement | Apple | **not verified** (not accessible) | all required |
| Production Supabase project region | Supabase | not verified | Rwanda data-protection review |

## 6. Controlled activation and rollback

Each step needs the owner's explicit go. Do not skip ahead. After each step, confirm in the console (`console_billing_activity`, `console_billing_sandbox_spaces`) before the next.

| Step | Action | Confirm | Rollback |
| --- | --- | --- | --- |
| 0 | Owner: Apple Paid Apps Agreement, the eight products in one group "OneLedger Membership", seven-day offers on Personal and VIP, RWF price points, and register each product (`appleRegistration` flip in a reviewed PR) | App Store Connect shows all eight "Ready to Submit" | n/a |
| 1 | Review the `ENTITLEMENTS_ENABLED=true` finding (section 1) | `workspace_plans` reviewed | set the flag false in Vercel and redeploy |
| 2 | Merge the reconciled billing PR (migrations apply automatically) | five versions present; all switches false; no behaviour change | forward-fix migration; switches stay off |
| 3 | **Staging**: separate project (`staging-isolation.md`), flags on, allowlist the review Space (`app_review_sandbox_space.sql`), run the sandbox matrix: purchase, accelerated renewal, cancel, refund, restore, interrupted purchase; run `web/scripts/verify-apple-payload.mts` on a **real** payload | each result in `console_billing_activity` with `environment = sandbox` and **no** change to a non-allowlisted Space | `-v action=disable`; `BILLING_APPLE_ALLOW_SANDBOX=false` |
| 4 | Production, dark: set the Apple variables with `BILLING_APPLE_ENABLED` still unset | routes 404 | remove the variables |
| 5 | Production App Review window only (if review must use production): flag on, `action=enable` for the dedicated Space | reviewer purchase appears as sandbox only | `action=disable`, flag off |
| 6 | Production observe: `BILLING_APPLE_ENABLED=true`, `subscription_provider_controls.enabled=true`, **`reconcile_entitlements=false`** | verified subscriptions recorded, **no `workspace_plans` writes** | `enabled=false` (new events refused), or flag off (routes 404) |
| 7 | Production entitlements: `reconcile_entitlements=true` | a test purchase moves one Space's plan; expiry sweep returns it to Free | `reconcile_entitlements=false`; for any Space already moved, the owner decides case by case (`workspace_plans.assigned_by = 'billing'`), never in bulk |
| 8 | Workers, one at a time: `BILLING_REPROCESS_ENABLED=true` then schedule it; later reconcile | parked count and escalation counts behave | `select cron.unschedule(...)` for the job; flag off |
| 9 | Annual prices: only with the owner's approval, as one change (`annual-pricing-activation.md`) | n/a | append-only: cannot be undone, so decide first |

**Emergency stop, in order of speed:** set `subscription_provider_controls.enabled = false` (database refuses new intents and events immediately), set `BILLING_APPLE_ENABLED` false and redeploy (routes answer 404), unschedule the workers. None of these deletes data.

## 7. Recommendations

| Decision | Recommendation | Reason |
| --- | --- | --- |
| Merge PR #419 as it stands | **No-go** | conflicts with `main`; migration version collision would silently skip billing's first migration |
| Merge the reconciled content (this branch, via #419's branch or a stacked PR) | **Go, after you review** and after deciding when production should receive the schema | additive and dark; remember it auto-applies migrations |
| Apply production migrations | Happens on that merge; no separate step | see section 4 |
| `ENTITLEMENTS_ENABLED=true` already in production | **Review now, before anything else** | live gates may be refusing real users |
| New server-side entitlement enforcement | **None added** | the only unambiguous allocation was enforced in Phase 3; the rest are undefined or unbuilt |
| Enable Apple billing in production | **No-go** | needs registered products, native StoreKit, a genuine sandbox payload, staging, Paid Apps Agreement |
| Enable billing in staging | **Go once** Codex's staging exists and products are registered | `staging-isolation.md` |
| Activate scheduled billing workers | **No-go** | only after the staging matrix passes |
| Publish the proposed annual prices | **No-go until approved** | append-only |
| Business user count (3 vs owner + 3) | **Owner decision** | `commercial-policy-matrix.md` |
| Marketing rows for unbuilt features | **Owner decision before launch** | reword or build; `commercial-policy-matrix.md` |

## 8. Not verified, and why
- Any production database state (CLI account refused, 403): control switches, `workspace_plans`, applied migration list, pg_cron jobs.
- Genuine Apple sandbox and production payloads: all tests use fakes.
- App Store Connect state, Paid Apps Agreement, price points, the seven-day offer on each product.
- Native StoreKit (Codex's track) and any physical-device behaviour.
- The remote CI result for this branch (not pushed). PR #419's own head passed all nine checks.
- Codex's staging implementation (uncommitted in its worktree; read only, not tested).

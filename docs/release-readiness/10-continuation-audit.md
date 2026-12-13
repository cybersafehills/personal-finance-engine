# Security and financial integrity: continuation audit

2026-12-13. Continues reports 01 to 09 (pull request #424), which this file does
not edit. Recovery detail is in [recovery-hardening.md](recovery-hardening.md).
The row security, view, function and plan probes ran against the schema of
`security/recovery-hardening`, not of `main`.

Status words are those of report 01. **Local** means a private Supabase stack or
a disposable PostgreSQL on the development Mac.

## Position

**Not ready to release.** Nothing from this continuation is merged or deployed.
No merge or deployment was authorised for it, and no production component needed
redeploying.

## Deployment reconciliation

| Item | State | How checked |
| --- | --- | --- |
| `main` | `52ae5cf5` | git |
| CI and Deploy Supabase for `55e460a9`, `2cbc9e01`, `52ae5cf5` | Succeeded | GitHub runs |
| Web and API | `dpl_8GnzArRSnsp9QAYqQxzNzL8pQm3v` (`52ae5cf5` plus `SUPPORT_EMAIL`) | `vercel inspect` |
| Platform console | `dpl_7drXRxRoxJXcs4qWPUWsvYmvSLTL` (`52ae5cf5`) | `vercel inspect` |
| Signed-out behaviour | Protected web and console pages redirect to sign-in; mobile API and developer API answer 404; cron refuses a GET; security headers present | `curl` |
| Production functions, policies, permissions, migration history | **Unverified** | Supabase access is refused (403). Query in report 06 |
| Signed-in production behaviour | **Unverified** | No test accounts |
| Distributed mobile build | **Unverified** | No device or store access |

## Findings from this continuation

| # | Finding | Severity | State |
| --- | --- | --- | --- |
| F1 | In a household Space, exports, accountant packages, workbook and ledger syncs and the developer API read with the service role and were filtered by Space only, so they included accounts another member had not shared | High if households use integrations; no production household data exists (2026-11-19 count) and the flags are limited by allowlist | Reproduced against a local database; fixed on `security/household-export-visibility` |
| F2 | A failed page while building an export produced a partial file marked complete | Medium | Fixed on the same branch; read, not reproduced |
| F3 | The scheduled report falls back to unfiltered household data if the visibility lookup fails | Medium | Open. #331 removes the fallback |
| F4 | Beyond #426, reads that grow with history still stop at 1,000 rows without saying so: category totals on the mappings page, categorisation statistics, and the transfer lists. Per-record reads (one budget, goal or split) are unpaged too but unlikely to reach the limit | Medium | Open. Extend #426 |
| F5 | #428 (version `20270223`) would replace the recovery release's database hook in production | High if merged as is | Reconciled on `security/two-step-reads-reconciled` |
| F6 | Recovery leaves sessions signed in and can remove a newer authenticator | High, live | Open in #433 |

F1 changes two behaviours, for the owner to confirm: only the person who created
a household export or package can download it, and the developer API refuses
household Spaces.

## Earlier "unverified" rows now answered

| Register row (report 07) | Result |
| --- | --- |
| 25, other reads capped at 1,000 | F4. The own-account lookup is paged and unaffected |
| 26, household isolation of export jobs, packages, import batches | Export files: F1. Import batch and job **rows** are still visible to members holding `integration.view`; their contents were not tested with two users |
| 28, server actions before the code is entered | **Tested.** 19 actions can run on a page open before the code; none of them was found to use the service role beyond sign-in and recovery. A browser test shows a protected action does not run from an open page, with a control showing it does after the code |

The household fix was checked against a local database with a two-member
household: `main` exported the other member's private account and its row, the
branch did not. Run as the other member, the branch exports that member's own
private account and not the owner's. Its web unit tests (1308) and type check
pass. Its browser tests also
pass as a regression check (279 passed; 8 screenshot failures that also happen on
`main`; one home test and one import test passed on rerun), but none of them
exercises a household export. Reproduced: the export data set used by exports
and accountant packages. Read in the code and not reproduced: the workbook and
ledger syncs, the developer API refusal and the creator-only download.

## Independent QA

A separate QA session reports, on 2026-12-14, that it reproduced the
password-only reads and the household export leak on `main` (`52ae5cf5`), and
that the leak is fixed on `3a66c6d9` for the export job path. It did not test the
accountant package, the syncs, the developer API refusal or creator-only
download. Its retest of the database-level two-step branch is pending.

## Open: recovery code redirect on WebKit

The same session reports that the recovery code browser test is flaky on WebKit
in main CI and failed twice locally on `main`: the person lands on
`/login?next=...` without `two_step=off`, so the notice that two-step is off is
missing. The recovery release changes only the `next` value there, so it is
expected to behave the same. Not reproduced or fixed here.

## Flaky tests

The profile-photo test fails when two seeded payments drift more than five
minutes apart, the window the product itself uses; #434 pins the clock and its
checks pass. The cause of the original drift is inferred, not observed. Locally,
some browser tests pass only on retry on a loaded machine, and screenshot
comparisons against the macOS baselines fail on untouched `main`.

## Production dependencies

`npm audit --omit=dev`, 2026-12-13, on a copy of `main`.

| Package set | Critical or high | Moderate and low |
| --- | --- | --- |
| Web | 0 | 6 moderate, through `exceljs` |
| Console | 0 | 0 |
| Mobile | 0 | 31 moderate |
| Marketing site | 1 critical (`astro`), 3 high (`sharp`, `zod`, `zod-to-ts`), fixes available | 4 |

The marketing advisories were not assessed for whether the public site can be
reached by them.

## Verified controls

| Control | Evidence | Status |
| --- | --- | --- |
| Row security on public tables | 198 tables in the built database; only `auth_login_attempts` lacks it, and `anon` and `authenticated` have no rights on it | Tested (local) |
| Views and definer functions | No user-readable view without `security_invoker`; no definer function without a pinned `search_path` | Tested (local) |
| Anonymous writes | No policy lets `anon` write | Tested (local) |
| Plan and subscription integrity | A signed-in user is refused writes to `workspace_plans`, `verified_subscriptions` and `plan_enforcement_controls` | Tested (local). Billing itself is #419, not assessed |
| Tenant isolation, roles, function grants | Database chain, 1810 checks | Tested |
| Sign-in, two-step, recovery, re-enrolment | Browser and database tests in the recovery report | Tested (local) |
| Staff reauthentication, least privilege, scope, rate limits, audit trail | Database checks in the recovery release | Tested, not deployed |
| Single-staff approval | Preserved. A second approver is required only for privileged or suspicious cases | Tested, not deployed |

## Financial integrity

| Area | Status | Evidence or gap |
| --- | --- | --- |
| Transaction effects, balances, transfers, duplicates, idempotency, budgets | Tested | Database chain and web unit tests |
| Currency handling and rounding | Partially verified | Existing tests; no multi-currency end-to-end review |
| Income and expense classification | Partially verified | Categorisation accuracy not assessed; F4 affects its statistics |
| Statement imports | Fixes open in #422 | Real provider export layouts still needed |
| Recurring payments | Partially verified | Unit tests on the detection logic |
| Household isolation | Open | F1, F3, #421 |
| Offline synchronisation | Tested (on a copy of `main`) | Mobile tests, 2155 of 2155, including the offline queue. Not run on a phone |
| Reports and exports | Open | F1, F2, F4, #425, #426 |
| Rows already imported by the old parser | Unverified | Owner decision, register row 15 |
| Behaviour under load and concurrency | Unverified | |

OneLedger records money; it does not move it. Payments are started by the person
through USSD outside the product, and nothing here changes that.

## Compatibility before database-level two-step (#428)

| Client | Finding |
| --- | --- |
| Web | With the reconciled migration, the complete browser run passed 285 tests; the only 8 failures are screenshot comparisons that fail the same way on untouched `main` |
| Database | 1823 checks passed with both hooks in one function; the browser run predates the last change to the exceptions |
| Exceptions | The pre-code paths excuse the code only; an account waiting to re-enrol is still refused on them |
| Mobile code on `main` | Has the code prompt and keeps queued changes on a 401 |
| Mobile builds in use | **Unverified.** A build without the prompt would get errors instead of data for two-step accounts |
| Older versions | No minimum-version check was found, so old builds cannot be forced to update |
| Platform console | Its pre-code call (`console_my_access`) stays allowed |
| Existing sessions | Password-only sessions of two-step accounts start being refused at once |
| Live updates | **Unverified**: no Realtime server locally; row policies are tested |
| Recovery | Accounts waiting to re-enrol are refused with `mfa_reenrollment_required` |

**#428 stays unmerged.** The gate is a mobile build with the prompt in users'
hands, confirmed on a real phone.

## Recommendations for high-risk recovery (not built; need the owner)

1. Alert the platform owner on every grant.
2. A 24-hour delay when the password or email changed recently, on top of the
   second approval already required.
3. Require video or in-person checks, not a call back, for accounts that manage
   other people's money.

## Accepted risks needing owner approval

- A password-only session can read data through the API until #428 ships.
- After a recovery, storage and edge functions can be reached with an old token
  for up to an hour; developer and phone-ingest keys are not revoked.
- One staff member can approve an ordinary reset.
- No rehearsed backup restore (register row 6).

## Release blockers

1. #433 (live recovery defects).
2. The recovery release, after a second approver exists.
3. #421 and `security/household-export-visibility` before households are offered.
4. #422, #426 and F4: wrong or partial figures.
5. A phone build with the code prompt, then the reconciled #428.
6. Signed-in production tests with dedicated accounts.
7. Production database check (restore Supabase access).
8. The legal, backup and monitoring rows of report 07, unchanged.

## Merge order

#434, #433, then `security/recovery-hardening` (database, web, console in one
sitting), then `security/household-export-visibility` (web only, any time), then
`security/two-step-reads-reconciled` after the phone gate. Close #428 in favour
of the last one. F4 is being fixed by a second session, on top of #426.

Open pull requests numbered below `20270228` (#421, #422, #423) redefine no
function, view, table or policy that `20270227` to `20270229` create; grants and
behaviour together are untested. Recheck migration numbers before each merge, and add up the
function counts in the database tests where #421 and #423 also change them.

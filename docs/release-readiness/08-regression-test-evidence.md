# Regression Test Evidence

Local runs, 2026-12-13, PostgreSQL 17 from Homebrew.

| Branch | Check | Result |
| --- | --- | --- |
| `main` baseline | migration harness | 1714 passed, 0 failed |
| #421 | harness before fix | 6 new checks failed |
| #421 | harness after | 1724 passed, 0 failed |
| #421 | `deno test web/lib`, web typecheck, eslint | 1308 passed; clean |
| #422 | parser tests on `main` | 10 of 11 failed |
| #422 | harness before / after | 4 failed / 1721 passed, 0 failed |
| #422 | `deno test web/lib`, `supabase/functions` | 1312 / 327 passed |
| #422 | web typecheck, eslint, mobile `tsc`, `jest import` | clean; 9 tests passed |
| #423 | harness before / after | guard checks failed / 1723 passed, 0 failed |
| #423 | web typecheck, eslint | clean |

| #425 | `deno test web/lib`, web typecheck, eslint | 1304 passed; clean |
| #426 | `deno test web/lib`, web typecheck, eslint | 1310 passed; clean |

| #427 | `deno test web/lib`, web typecheck, eslint, mobile tsc and jest | 1304 and 2155 passed; clean. End-to-end spec not run locally |
| #428 | Migration harness | 1726 passed, 0 failed. API wiring spec not run locally; Realtime and the staff console not exercised |
| #429 | Migration harness, `deno test web/lib`, mobile jest | 1727, 1304 and 2155 passed |
| #430 | Migration harness, console tests | 1748 and 48 passed; CI passed before merge |
| #432 | Migration harness, console tests, console in a browser locally | 1746 and 48 passed; one grant and one withdrawal |
| #427, #429, #430 | `mfa-gate.spec.ts` against a private local Supabase | 4 of 4 passed (code gate, create codes, spend a code, complete a Support reset) |

CI: new commits (migration renumbering, and the resend fix on #423) restarted
the checks on all three fix pull requests. Treat CI, including end-to-end and
Android, as **pending** until the pull requests show otherwise.

Older parser expectations in #422 were changed on purpose to match the new
rules. No test or security control was disabled.

Commands:

```bash
export PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH
./supabase/migrations/tests/run_migration_tests.sh
deno test --no-check -A --config web/lib/deno.json web/lib
deno test --no-check -A supabase/functions/
```

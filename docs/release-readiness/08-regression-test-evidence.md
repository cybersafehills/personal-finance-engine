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
| #423 | harness before / after | guard checks failed / 1722 passed, 0 failed |

CI at the time of writing: unit, lint, build and audit checks passed on all
three; migration tests passed on #421 and #422 and were still running on #423;
end-to-end (and Android on #422) were still running. Check the pull requests
for the final result.

Older parser expectations in #422 were changed on purpose to match the new
rules. No test or security control was disabled.

Commands:

```bash
export PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH
./supabase/migrations/tests/run_migration_tests.sh
deno test --no-check -A --config web/lib/deno.json web/lib
deno test --no-check -A supabase/functions/
```

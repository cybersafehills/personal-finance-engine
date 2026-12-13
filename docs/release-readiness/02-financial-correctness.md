# Financial Correctness Verification Report

All fixtures are synthetic. No customer data was used.

## Statement import (PR #422)

Confirmed defects, reproduced by tests that failed on `main`:

| Defect | Root cause | Correction |
| --- | --- | --- |
| Dates, references or ambiguous numbers read as amounts | Permissive amount parser | Strict parser, incl. Dr/Cr, parentheses, trailing minus, decimal comma |
| Dates shifted or misread | Reliance on `Date.parse`; no Kigali assumption | Explicit parser; zone-less times are UTC+2 |
| Debit/credit columns unsupported; unknown direction guessed | No strategy for two columns | Debit/credit strategy; import blocked when direction is unknown |
| Identical rows in one file saved once | Same payload hash | Per-repeat suffix |
| Non-RWF account accepted by import | No currency check | Refused |
| Re-import of earlier timed rows would duplicate | Time handling change | Legacy hash also checked |

**Tested:** parser unit tests (web and edge copy), import SQL on disposable
PostgreSQL 17, mobile import tests.

**Unverified:** real MTN, Airtel or bank export layouts (redacted header
samples are needed); behaviour on a device or in a browser.

**Historical data:** rows already imported are not rewritten. Any that the old
parser read wrongly remain. No detection pass was run.

## Other areas

| Area | Status | Evidence |
| --- | --- | --- |
| Statement totals, opening/closing reconciliation, no cross-currency sums | Tested (existing) | `web/lib/statement-math.ts` and its tests |
| Offline create and category sync idempotency and conflicts | Partially verified | SQL read (operation-id lock and replay); harness coverage exists; no device test |
| Manual entry validation (amount, fee, time bounds) | Partially verified | SQL read; web `create_manual_transaction` has no operation id, so a resubmitted request records twice |
| Transfers, budgets, recurring items, multi-wallet balances | Partially verified | Existing harness tests passed; not re-audited here |
| Reversal and refund rows in imports | Tested | Treated as unknown direction, so they are not guessed |
| Categorization accuracy | Unverified | Not assessed |

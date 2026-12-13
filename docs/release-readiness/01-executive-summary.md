# Security and Financial Integrity: Executive Summary

Assessed 2026-12-13 against `main` at `58bcb3b8`. Target release: early January 2027.

**Position: not ready to release, and this assessment is not complete.** Some
areas were only screened or not tested at all (rows 18 to 20 of the register). Five fixes are in open pull requests,
and several items need the owner, counsel or the infrastructure owner. Nothing
here was deployed, and no production setting or database was changed.

## Fixed in this assignment (open, not merged)

| PR | Fix | Severity |
| --- | --- | --- |
| [#421](https://github.com/cybersafehills/personal-finance-engine/pull/421) | Household members could read and change each other's statements | High |
| [#422](https://github.com/cybersafehills/personal-finance-engine/pull/422) | Statement imports could record wrong amounts, direction or dates, and drop identical rows | High |
| [#423](https://github.com/cybersafehills/personal-finance-engine/pull/423) | Invitation and membership changes did not require the second factor in the database | Medium |
| [#425](https://github.com/cybersafehills/personal-finance-engine/pull/425) | Budget CSV export could run typed names as spreadsheet formulas | Medium |
| [#426](https://github.com/cybersafehills/personal-finance-engine/pull/426) | Budget totals and the data export were silently partial above 1000 rows | High |

## Still open

See the [blocker register](07-release-blockers.md). The largest are: the
second-factor policy for reading data, data protection registration and
offshore-storage authorisation, a missing web privacy notice, unverified
backups and restore, and unmerged fixes (#290, #331, #409).

## How to read the status words

- **Tested**: an automated test in this repository exercises it and passed.
- **Partially verified**: code was read, or only part of it is tested.
- **Unverified**: not checked. Do not treat as working.
- **Blocked**: needs a person, a credential, a device or another agent.

No test in this assignment ran against production, a physical device or real
provider files.

# Security and Financial Integrity: Executive Summary

Assessed 2026-12-13; updated the same day against `main` at `52ae5cf5`. Target release: early January 2027.

**Position: not ready to release, and this assessment is not complete.** Some
areas were only screened or not tested at all (rows 18 to 20 of the register).
Several fixes are still in open pull requests, and several items need the owner,
counsel or the infrastructure owner.

**Deployed 2026-12-13, on the owner's instruction:** web and the platform console
from `52ae5cf5`. Migrations reached production through the normal Deploy Supabase
workflow as their pull requests were merged. No production setting was changed
and no schema was edited by hand. Signed-in behaviour has **not** been tested in
production.

## Changes from this assignment

| PR | Change | Severity | State |
| --- | --- | --- | --- |
| [#421](https://github.com/cybersafehills/personal-finance-engine/pull/421) | Household members could read and change each other's statements | High | Open |
| [#422](https://github.com/cybersafehills/personal-finance-engine/pull/422) | Statement imports could record wrong amounts, direction or dates, and drop identical rows | High | Open |
| [#423](https://github.com/cybersafehills/personal-finance-engine/pull/423) | Invitation and membership changes did not require the second factor in the database | Medium | Open |
| [#425](https://github.com/cybersafehills/personal-finance-engine/pull/425) | Budget CSV export could run typed names as spreadsheet formulas | Medium | Open |
| [#426](https://github.com/cybersafehills/personal-finance-engine/pull/426) | Budget totals and the data export were silently partial above 1000 rows | High | Open |
| [#427](https://github.com/cybersafehills/personal-finance-engine/pull/427) | With two-step on, a password alone could still view everything in web and mobile | High | On `main` through #430; web deployed; no new phone build |
| [#428](https://github.com/cybersafehills/personal-finance-engine/pull/428) | The same, through the database API | High | Draft, deliberately unmerged |
| [#429](https://github.com/cybersafehills/personal-finance-engine/pull/429) | Recovery codes for a lost authenticator | Medium | On `main` through #430; deployed |
| [#430](https://github.com/cybersafehills/personal-finance-engine/pull/430), [#432](https://github.com/cybersafehills/personal-finance-engine/pull/432) | Support reset of two-step verification, approved by one staff member | Medium | Merged; deployed |
| [#433](https://github.com/cybersafehills/personal-finance-engine/pull/433) | Recovery left other sessions signed in; an unused reset could remove a newer authenticator | High | Merged `5e97ec2`; deployed 2026-12-14 |
| [#434](https://github.com/cybersafehills/personal-finance-engine/pull/434) | Photo test failed when the test machine paused | Test only | Merged `2ee1306` |

## Still open

See the [blocker register](07-release-blockers.md). The largest are: the two-step requirement in the database (#428), data protection registration and
offshore-storage authorisation, a missing web privacy notice, unverified
backups and restore, and unmerged fixes (#290, #331, #409).

## How to read the status words

- **Tested**: an automated test in this repository exercises it and passed.
- **Partially verified**: code was read, or only part of it is tested.
- **Unverified**: not checked. Do not treat as working.
- **Blocked**: needs a person, a credential, a device or another agent.

Production was only probed while signed out. Nothing ran against a physical
device or real provider files.

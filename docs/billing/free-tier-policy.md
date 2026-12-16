# Free-tier policy matrix (Phase 3)

Principle already in the code (`web/shared/plans.ts`, migration `20270209000100`): an entitlement gates automation
volume, collaboration and operational control only. A user's own ledger, export, deletion and security are **never**
behind a plan, and limits only refuse **creating one more**; they never delete, hide or edit an existing record.

No numbers below are invented. Where a number exists in the code it is cited; where none exists it says so.

| Area | Free | After a trial ends without purchase | After a paid subscription expires |
| --- | --- | --- | --- |
| Own ledger: view, search, edit | Yes | Yes | Yes |
| Data export | Yes | Yes | Yes |
| Account deletion, security, sign-out | Yes | Yes | Yes |
| Manual entry, statement import | Yes | Yes | Yes |
| Connected sources | One (`PLAN_COPY.free`) | Existing sources kept; adding more refused | Same |
| Automatic capture / multiple sources / rules / scheduled reports / extended history | No (Personal and above) | Stops creating new ones; existing data kept | Same |
| Advanced cash-flow forecast | No (VIP and Business) | n/a | Hidden (redirect to plan page) |
| Shared Space, members, shared goals | No (VIP and Business) | Existing Space kept read/own-data accessible; no new members | Same; nothing is deleted |
| Wallets / budgets / goals / members | 2 / 2 / 1 / 1 (`FREE_LIMITS` in `policy.ts`). Database rows for wallets, budgets and goals (2 / 2 / 1) exist since `20270210000000` (owner-approved 2026-12-10); there is no database member rule. Enforcement is off. | Existing items kept; creation refused at the limit | Same |
| Business operations (approvals, bills, reconciliation, audit retention) | No | Existing records readable | Same |

Mechanics that make "safe access" true:
- Expiry only sets the stored plan to `free` (`expire_verified_subscriptions`); it never touches data.
- Grace and billing retry keep access (grace = `active` until the grace end; `past_due` without grace falls to Free but loses nothing).
- Auto-renew cancellation (`cancelled`) keeps the paid tier until the period ends.

## Unresolved commercial decisions (not decided here)

1. ~~Confirm the Free allowances and seed them~~ **Done**: 2/2/1 are seeded (`20270210000000`); members (1) has no database rule. Database enforcement remains off until the owner turns it on.
2. ~~Is the owner counted toward Business's 3 "authorised users"?~~ **Yes** (owner decision, 16 December 2026).
3. What happens to an over-limit Space after expiry (current rule: keep everything, refuse new creations)?
4. What a Free user sees when trial ends: reminder cadence and copy.
5. The "insight glimpse" (see entitlement-audit.md): basic or advanced.
6. Whether any Free numeric limit on history length or export format exists (none is defined).

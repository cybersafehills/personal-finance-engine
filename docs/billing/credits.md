# Credits

Owner decisions, 20 December 2026. They supersede lines 225 and 245 of the four-plan audit
("separate balances", "no purchase of credit add-ons at launch"). Migrations `20270325*`.
Everything is off until its switch is turned on.

## Plan credits belong to the Space
- Every month a Space gets plan credits: Free 50, Personal 250, Personal Plus 1,200,
  Business 2,500. Trials: Personal 60, Personal Plus 250, Business 500. These amounts are stored in
  `pricing_plan_policy.plan_credits` and `trial_plan_credits`.
- The members who may do the work share them. They are spent first and do not carry over.
- What a plan can do is unchanged. A zero in `pricing_plan_policy.credits` means "not available",
  however many credits anyone holds, so AI stays Personal Plus only.

## Own credits belong to the person
- Bought and reward credits belong to the person who bought or earned them. Only that person can
  spend them, in any Space they are working in. Nobody else sees or spends them.
- The balance someone sees is the Space's plan credits plus their own credits.
- Own credits are spent only once the plan credits cannot cover a use. Reward credits go first,
  soonest expiry first. Bought credits go last and never expire.
- Who is spending:
  - For a statement, financial pack or accountant package, it is the person who created it. When
    the server writes the row, the server vouches for that person. Otherwise it must be the
    signed-in person themselves.
  - For a report, it is the person the report is for.
  - A retry after a failure can use only the signed-in person's own credits. A retry run by the
    server uses plan credits only.
- Scheduled reports, scheduled statements and the bill extraction worker use plan credits only.

## What a use costs
The costs are kept in one table, `credit_costs`. Staff with the service role can change them
without a deploy.

| Use | Credits |
|---|---|
| Report, standard statement, lender summary | 10 |
| Detailed or multi-account statement, bill extraction | 20 |
| Financial pack | 30 |
| Accountant package | 50 |
| AI insight | 80 |

- Plan credits pay for at most 12 AI insights a month (`credit_costs.plan_monthly_limit`).
- Past that limit, only the person's own credits can pay.
- An AI insight counts towards the 12 if plan credits paid for any part of it.
- Apps and servers pass units (1, or 2 for a detailed statement). The database works out the
  credits, so no client ever sends a credit amount.

## Packs and rewards
- Packs (inactive): 100 credits $0.99, 300 credits $1.99, 750 credits $3.99. The product ids are
  `me.oneledger.credits.100`, `.300` and `.750`.
- Rewards (off): joining 20, setup 20, feedback 10, invite 50.

## Switches
| Switch | Turns on |
|---|---|
| `plan_enforcement_controls.four_plan_enabled` | plan credits are counted and charged; packs can be sold |
| `credit_controls.enabled` | bought and reward credits are granted and spent |
| `credit_reward_rules.enabled` | each reward |
| `credit_purchase_controls` and `credit_packs.active` | selling a pack through a store |
| `CREDITS_ENABLED` and related env | the web and app credit screens |

## One meter
- `pricing_reserve_credit` and `pricing_finish_credit` are the only way credits are spent.
- `pricing_credit_operations` logs every use: what it cost, how much came from the spender's own
  credits, and who the spender was.
- `credit_ledger` is the append-only history of each person's own credits.
- If a delivery fails, the plan credits go back to the Space and own credits go back to whoever
  spent them.
- Locking order: the Space's `workspace_plans` row first, then the person's `credit_accounts` row.

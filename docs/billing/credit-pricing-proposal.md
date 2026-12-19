# OneLedger Credits: prices, allowances and rewards

**Status: APPROVED by the owner, 18 December 2026, as proposed.** The numbers below are stored by
migration 20270325000000 with every service and reward switched off. Credits stay off
(`credit_controls.enabled = false`, `CREDITS_ENABLED` unset) until the owner turns them on;
approval did not turn anything on.

Drafted 18 December 2026 for the three-plan catalogue in [three-plan-credits.md](three-plan-credits.md).

> **Amendment, 19 December 2026 (owner, relayed by the release session).** Packs are now 20 credits
> for $0.99, 50 for $1.99 and 120 for $3.99. A purchased credit therefore costs about **3 to 5 US
> cents**, not 10. Service prices in credits (5 / 15 / 20), plan allowances and reward amounts are
> unchanged. Where the text below says ten cents, or prices a service in dollars, read this instead:
> a PDF statement is about $0.17 to $0.25, a specialized report $0.50 to $0.74, an AI assessment
> $0.66 to $0.99, all before Apple's commission.

## The one assumption everything hangs on (approved 18 December, superseded by the amendment)

**1 credit ≈ US$0.10 to the customer.** Plan prices are $0.99/month (Personal) and $5.99/month
(Business). At ten cents a credit, the numbers are easy to reason about and every price fits a
store price point when credits are sold in packs. Change this and every price below scales with it.

Not decided here, because selling credits is not built yet:
- Pack sizes and their App Store prices. An example only: 50 credits for $4.99 and 120 credits for
  $9.99.
- The Apple commission (15% for a small business), which comes out of each pack.

## 1. Price per service (credits)

| Service | Credits | ≈ US$ | Reasoning |
| --- | --- | --- | --- |
| Standard PDF statement | **5** | $0.50 | Two statements cost about a month of Personal. That makes Personal the better deal for anyone who needs them regularly, without making a one-off statement on Free feel expensive. It costs almost nothing to produce. |
| Specialized financial report | **15** | $1.50 | More work to build and more valuable (tax, lender or business summaries). Stays below a month of Business. |
| AI financial assessment | **20** | $2.00 | The only service with a real per-use cost (the AI model call). Priced well above that cost so that free and promotional credits can't run at a loss. |

## 2. Monthly allowances per plan

Free has no allowance: each service is paid with credits. Business PDF statements are already
"included", with no number, and stay that way.

| Plan | PDF statements | Specialized reports | AI assessments |
| --- | --- | --- | --- |
| Free | credits | credits | credits |
| Personal | **2 / month** | credits | credits |
| Business | included | **5 / month** | **3 / month** |

Allowances reset each calendar month (UTC) and don't carry over. Credits are used only after the
allowance runs out.

## 3. Rewards

All rewards are promotional credits that expire (purchased credits never expire). Each is off until
switched on in the console.

| Event | Credits | Expires after | Reasoning |
| --- | --- | --- | --- |
| Welcome | **10** | 90 days | Enough for two PDF statements, so a new Free user can try the paid service. |
| Onboarding complete | **10** | 90 days | Rewards finishing setup. Welcome plus onboarding (20) covers exactly one AI assessment. |
| Referral qualified | **25** | 180 days | Paid to the referrer only once the friend qualifies, in a credits campaign only: 10 friends at most per campaign, at the amount fixed when it started (amended 19 December). |
| Feedback participation | **5** | 90 days | Small, so it can't be farmed. |
| Campaign | **off** | per campaign | Set per campaign when one is planned. |

**Worst-case cost:** a new user who takes welcome and onboarding (20 credits) and spends them all on
one AI assessment costs one model call. Rewards can't be turned into cash or transferred.

## 4. Decided elsewhere (not in this proposal)

- **Budget Space:** no exemption (owner, 18 December 2026). The one Free Space in production with an
  active budget keeps that budget. Once feature gates go on, it needs Personal to start a new one.
- **Plan prices:** Personal $0.99/month or $11.99/year; Business $5.99/month or $70/year (owner,
  18 December 2026), each with a free first week. Personal yearly ($11.99) is a cent more than
  twelve monthly payments ($11.88), so no "save with yearly" wording should be used for Personal. Business yearly ($70)
  saves about 3% compared with twelve months ($71.88).

## Approval

Approved as proposed on 18 December 2026. Prices and rewards can later be changed in the owner console
(Revenue → Credits); allowances need a migration. Credits are switched on only when the owner says so.

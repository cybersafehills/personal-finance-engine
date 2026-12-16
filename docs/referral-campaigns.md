# Referral campaigns

Staff run invitation campaigns from the console. The system counts friends who really use OneLedger and
adds free days of a paid plan for both people. Nobody claims anything, and no money moves.

## Who does what

| Person | Where | What they can do |
|---|---|---|
| Platform Owner | Console, Referrals | Launch, resume, and widen a running offer (`launch_referrals`) |
| Admin | Console, Referrals | Prepare, pause, end and review (`manage_referrals`). No launch |
| Other staff with `view_referrals` | Console, Referrals | Read numbers and the queue |
| Anyone | App: More, Invite friends. Website: Settings, Referrals | Share a code, see counts and free days |
| New person | Same screen, or an invitation link | Enter the code of whoever invited them |

## How a friend is counted

1. A new person enters a code within the campaign's window, counted from when they confirmed their email
   (14 days unless the campaign says otherwise).
2. They record the number of transactions the campaign asks for, on that many different days, in time.
   Days are counted by when a record was made, so entering old records in one sitting is one day.
3. Both people get their free days. A bonus is added when the referrer reaches a milestone.

Counting happens when either person opens the screen, when staff press **Check now**, and, if scheduled,
on a timer. Run `supabase/scheduling/activate_referral_rewards.sql` once before the first campaign.
Without it a reward is only added when somebody looks.

## Safeguards

- A person can be invited once, never by themself, and has one code for life.
- Each campaign has a limit per referrer and an overall limit.
- More than five joins on one code in 24 hours go to staff review instead of being counted.
- A campaign can send every friend to staff review.
- A referrer sees numbers only: never a name, an email or an ID. Staff notes are not readable by customers.
- Every launch, pause, end and review is written to the console audit.

## The reward

- Free days of **Personal** or **VIP** on the person's own personal Space. Business is never given.
- Rewards are kept in `referral_rewards`. `workspace_plans` (what people pay for) is never written.
- Someone who already pays for the same or a better plan, or has access given by OneLedger, keeps their
  days saved. They start when that ends.
- Several rewards run one after another. Once started, days run without a pause.
- While free days run, that Space cannot buy the same or a lower plan.
- Reversing a friend in review cancels days that have not been used.

## Turning it on

In this order:

1. Migration `20270316000000_platform_access_grants` in production, then
   `20270317000000_referral_campaign_rewards`.
2. Deploy the website and the console. The app asks the website, so the website goes first.
3. Run `supabase/scheduling/activate_referral_rewards.sql`.
4. Set `REFERRALS_ENABLED=true` on the website. This shows Invite friends in the app and on the website.
   With no campaign running, people can still share OneLedger but nothing is promised.
5. In the console: Referrals, New campaign, choose a preset, set the terms, save. The Platform Owner launches it.

No campaign is created by the migration. Older campaigns stay paused and give nothing.

**Plan limits are off today** (`FEATURE_GATING_ENABLED` and `plan_enforcement_controls.enforce`). Until
they are on, free days change the plan shown but unlock nothing a Free person does not already have.
Check this before promising VIP to anyone.

## Turning it off

Pause stops new friends joining. People who already joined can still be counted. End closes the campaign.
`REFERRALS_ENABLED=false` hides the screens; days already earned keep running.

## Code map

| Part | Where |
|---|---|
| Tables, rules, rewards | `supabase/migrations/20270317000000_referral_campaign_rewards.sql` |
| Wording and parsing shared by website and app | `web/shared/referrals.ts` |
| Website | `web/app/settings/referrals`, `web/app/join/[code]`, `web/app/api/mobile/referrals` |
| Console | `platform/app/(console)/platform/referrals`, `platform/lib/console/referrals.ts` |
| App | `oneledger-mobile/src/app/(app)/referrals.tsx`, `src/features/referrals` |
| Database tests | `supabase/migrations/tests/referral_rewards.sh` |

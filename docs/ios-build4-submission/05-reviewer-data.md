# Reviewer account and data

The script is [scripts/demo-account](../../scripts/demo-account/README.md). It uses the local
database unless told otherwise, and refuses any other one without `--allow-production` and
`--confirm <email>`.

| Space | Data |
|---|---|
| Demo Personal | One wallet, RWF 412,500, 18 records over three months: salary, rent, food, power, transport |
| Demo Business | One wallet, RWF 1,286,000, 18 records over three months: shop sales, stock, rent, wages, delivery |

All names and amounts are invented. **Both Spaces stay on Free on purpose.** A Space that was
given a plan cannot be sold one, so the reviewer could not test buying. Free has no budgets
or goals, so the reviewer sees those after a test purchase.

## Owner steps on the live service

Make **two** accounts: one for the iPhone tests, which will end up with plans and test
entries, and a clean one for Apple. A third, for [pictures](06-screenshots.md), is made the
same way and does not go on the sandbox list.

1. Test account: `export DEMO_EMAIL='contact+devicetest@cybersafehills.com'`, then run the live
   commands in the script's README with that email after `--confirm`, plus
   `--password-file ~/oneledger-device-test-password.txt`.
2. Reviewer account: `unset DEMO_EMAIL` and run them again with
   `contact+appreview@cybersafehills.com`.
3. Put all four Space ids, which the script prints, on the sandbox list:

   ```bash
   psql "$DATABASE_URL" -v action=enable -v review_workspace='<Space id>' -v review_email='<that account email>' -f supabase/ops/app_review_sandbox_space.sql
   ```

   It also needs `BILLING_APPLE_ALLOW_SANDBOX=true` on the web service.
4. Sign in with the reviewer account on a clean iPhone (MT-03). Do not buy, add or delete
   anything in it.
5. Type the sign-in details into App Store Connect, then delete the password files.

**After review only:** run `action=disable` for each Space. The first one also turns sandbox
buying off for every Space, so never run it while Apple is reviewing.

Creating accounts and changing the live database need the owner's approval. Neither was done.

## What was tested

On a throwaway local Supabase with every migration at `b3b51995`:

- Plan limits off: both Spaces, a budget and three goals are created. Teardown leaves nothing.
- Plan limits on, as live: both Spaces are created on Free, with no budget or goals.
- Run again: nothing is repeated.
- After giving each Space a plan: the budget and goals are added once.
- The sandbox script accepts both Spaces.
- The previous version of the script fails with limits on (`plan_limit_reached:wallets`).

Not tested: the live service, and signing in from the app.

# Store review demo account

`seed-demo-account.mjs` creates the account a store's reviewer signs in with (Apple by default, Google below): email
confirmed, two-step verification off, invented data only. It does not go through the
website, so the pre-launch hold on web sign-ups does not affect it.

| Space | Always | Only when its plan allows it |
|---|---|---|
| Demo Personal | One wallet with a balance, 18 records over three months | A cash wallet (first run only), a budget, two goals |
| Demo Business | One wallet with a balance, 18 records over three months | One goal |

Both Spaces start on Free, which has one wallet and no budgets or goals. That is
deliberate: a Space that already has a plan cannot be sold one, so the reviewer could not
test buying. The script never gives a plan.

## Local (the default)

With a local Supabase running, set `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`
from `supabase status`, then:

```bash
node scripts/demo-account/seed-demo-account.mjs --dry-run
node scripts/demo-account/seed-demo-account.mjs
```

Plan limits are off in a new local database, so everything is added. To see what the live
service gives on Free, first run
`update public.plan_enforcement_controls set enforce = true, four_plan_enabled = true;`

## Live (the owner runs this)

The script refuses any database that is not local unless it gets both
`--allow-production` and `--confirm <the demo email>`.

Once, in `web/`: `npm ci`. Put the live address and keys in your shell without saving them
in the repository, then from the repository root:

```bash
read -r "SUPABASE_URL?Supabase URL: " && read -rs "SUPABASE_ANON_KEY?Anon key: " && read -rs "SUPABASE_SERVICE_ROLE_KEY?Service role key: " && export SUPABASE_URL SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY
```

```bash
node scripts/demo-account/seed-demo-account.mjs --dry-run --allow-production --confirm contact+appreview@cybersafehills.com
```

```bash
node scripts/demo-account/seed-demo-account.mjs --allow-production --confirm contact+appreview@cybersafehills.com
```

The password is generated and written to `~/oneledger-demo-account-password.txt` (change
with `--password-file`). It is never printed. Enter it in App Store Connect, keep it in
your password manager, and delete the file. Never commit it.

It prints each Space's id. Both must go on the sandbox purchase list, or the reviewer's
purchase gives no plan. See
[docs/ios-build4-submission/05-reviewer-data.md](../../docs/ios-build4-submission/05-reviewer-data.md).

- **After a plan is bought**, set `DEMO_PASSWORD` and run it again: it adds the budget and
  goals the plan allows, and never repeats the records.
- `--months N` (default 2) is how many calendar months the budget covers.
- `--teardown` erases the account, both Spaces and their data. The Spaces also leave the
  sandbox list, so add the new ids after creating them again.

## Google Play

Use a separate account, so Apple's stays on Free. Nothing can be bought in the Android app, so staff must give these
Spaces a plan first, or the reviewer cannot see budgets and goals. The console has no button for that yet.

1. `export DEMO_EMAIL='contact+playreview@cybersafehills.com'`, then run the live commands above with that email after
   `--confirm`, plus `--password-file ~/oneledger-play-review-password.txt`. Skip the sandbox purchase list.
2. Give both Spaces a plan. This changes the live database, so the owner approves it first. It must report `UPDATE 2`.
   `household` is the plan the app calls Personal Plus (`personal_plus` shows as Personal), and the only one with the AI allowance:

   ```sql
   update public.workspace_plans p
      set plan = case w.kind when 'personal' then 'household' else 'business' end, assigned_by = 'admin'
     from public.workspaces w, auth.users u
    where w.id = p.workspace_id and w.created_by = u.id
      and u.email = 'contact+playreview@cybersafehills.com' and w.name in ('Demo Personal', 'Demo Business');
   ```
3. Set `DEMO_PASSWORD` and run the script again: it adds the budget and goals.

## Test

```bash
node --test scripts/demo-account/seed-demo-account.check.mjs
```

It proves the refusals above and never goes online.

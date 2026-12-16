# App Review demo account

`seed-demo-account.mjs` creates the account Apple's reviewer signs in with: verified,
two-step verification off, invented data only (two franc accounts, 18 transactions, a
budget and two goals). It does not go through the website, so the pre-launch hold on
web sign-ups does not affect it.

## Production (owner runs this)

Once, in `web/`: `npm ci`. Put the production URL and keys in your shell without
saving them in the repository, then from the repository root:

```bash
read -r "SUPABASE_URL?Supabase URL: " && read -rs "SUPABASE_ANON_KEY?Anon key: " && read -rs "SUPABASE_SERVICE_ROLE_KEY?Service role key: " && export SUPABASE_URL SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY
```

```bash
node scripts/demo-account/seed-demo-account.mjs --dry-run --allow-production --confirm contact+appreview@cybersafehills.com
```

```bash
node scripts/demo-account/seed-demo-account.mjs --allow-production --confirm contact+appreview@cybersafehills.com
```

The password is generated and written to `~/oneledger-demo-account-password.txt`
(change with `--password-file`). It is never printed. Enter it in App Store Connect,
keep it in your password manager, and delete the file. Never commit it.

- `--months N` (default 2) is how many calendar months the budget covers. If review
  could run past that, recreate the account.
- `--teardown` erases the account and its data. To refresh stale data, tear down,
  then run it again.
- Running it twice adds nothing the second time.

## Check it before entering it

Sign in on the TestFlight build with the demo account and confirm:

1. Sign-in asks for no code.
2. Plan shows the current month's budget.
3. Settings > Import a statement offers an account to import into (not "No franc
   account yet").
4. Settings > Delete account opens the deletion page. Do not schedule it.
5. More > Help & support loads "No requests yet". "Couldn't load this" means the
   `in_app_support` switch in `support_channel_controls` is off.

# App Review demo account

`seed-demo-account.mjs` creates the demo account Apple's reviewers sign in with, and
fills it with invented data (2 accounts, 11 transactions, 1 budget, 1 goal). It uses
the same database functions as the app and leaves two-step verification off.

Tested on a local database only (create, second run adds nothing, remove). It has
not been run against production.

## Run it on production (owner, once)

You need the project's URL, public (anon) key and service role key from the Supabase
dashboard, Project settings, API. Paste them into the terminal for this one command
only; do not save them in a file or share them.

```bash
export SUPABASE_URL="https://zttxsaiywkfrbdxgzbjd.supabase.co"
read -rs SUPABASE_ANON_KEY && export SUPABASE_ANON_KEY
read -rs SUPABASE_SERVICE_ROLE_KEY && export SUPABASE_SERVICE_ROLE_KEY
export DEMO_EMAIL="contact+appreview@cybersafehills.com"
```

Check first, then run:

```bash
node scripts/demo-account/seed-demo-account.mjs --dry-run --allow-production --confirm "$DEMO_EMAIL"
```

```bash
node scripts/demo-account/seed-demo-account.mjs --allow-production --confirm "$DEMO_EMAIL"
```

The password is generated and saved to `~/oneledger-demo-account-password.txt`
(readable only by you, never printed). Use it in App Store Connect, then delete
the file.

## Remove it

```bash
node scripts/demo-account/seed-demo-account.mjs --teardown --allow-production --confirm "$DEMO_EMAIL"
```

Removal uses `erase_account`, which exists in production only after PR 441 is merged.

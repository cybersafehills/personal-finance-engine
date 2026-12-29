# Two-step verification enforced by the database

Closes security review finding N7. Migration: `supabase/migrations/20270312000000_database_mfa_enforcement.sql`.
Guard and behaviour tests: `supabase/migrations/tests/mfa_database_enforcement.sh` (run by `run_migration_tests.sh`).

## What it protects

Before this change the second factor was checked only by the web proxy (`web/proxy.ts`),
`web/lib/mobile-request.ts` and the mobile app. Anyone with a user's password could sign in
(JWT `aal` = `aal1`), then call PostgREST or Storage directly with the public anon key and read or
write that user's data under ordinary RLS.

Now the database refuses it. `public.session_assurance_ok()` is true when:

1. the kill switch is off, or
2. the caller has no VERIFIED row in `auth.mfa_factors` (an unverified factor, i.e. mid-enrolment, never locks anybody out), or
3. the JWT claim `aal` is `aal2`.

It is always false for an account paused, suspended or being deleted from the Platform Console
(`auth.users.banned_until` in the future, 20270422000000). The kill switch does not change that, and the
API check answers those accounts 401 `account_blocked`.

A RESTRICTIVE policy named `mfa_assurance_required` (`for all to authenticated`, `using` and
`with check` both `(select public.session_assurance_ok())`) sits on every RLS-enabled table in
`public` (193 tables at the time of writing) and on `storage.objects` (all buckets: profile avatars,
receipts, statements, bills, integration imports/exports, report and partner artifacts). Restrictive
policies are ANDed with the existing permissive ones, so they can only narrow access. The call is
wrapped in `(select ...)` so Postgres evaluates it once per statement (an InitPlan), not per row; a
test asserts that. `service_role` bypasses RLS and is not touched; `anon` has no table privileges.

`public.require_sensitive_assurance()` (step-up for sensitive actions) now uses the same predicate
(`public.mfa_second_factor_owed()`), with identical behaviour, and is NOT affected by the kill switch.

## Exceptions (tables without the policy)

| Table | Why |
|---|---|
| `security_enforcement_controls` | The kill switch itself. No client privileges at all. |
| `regulatory_authorities` | Pure public reference data; read policy is `true`. |
| `service_operators` | Pure public reference data; read policy is `true`. |
| `provider_tariffs` | Published, verified tariff catalogue; no user data and no admin-only branch in its read policy. |
| `provider_tariff_tiers` | Child rows of the above; same reasoning. |

Everything else is covered, including the rest of the USSD / pay directory (`service_codes`,
`payment_networks`, `access_routes`, ...). Their read policies contain admin branches, so a
password-only session must not reach them; the signed-in app only needs them after the second factor.

Not exceptions, because nothing needs them before the second factor: the web `/auth/mfa` page and the
mobile `mfa` screen use only the Auth API (`listFactors`, `getAuthenticatorAssuranceLevel`,
`challengeAndVerify`); recovery-code redemption and Support-approved resets go through `service_role`
RPCs (`redeem_mfa_recovery_code`, `claim_mfa_reset`, `mfa_reset_available`); sign-up and email
verification happen before any factor exists; the `profiles` row is not read to render the challenge
screen; pre-auth traffic is `anon`, which has no table privileges. Sign-out still unregisters the push
token (`unregister_push_device` is a SECURITY DEFINER RPC).

Adding a table: put `select public.enforce_session_assurance_on('public.your_table');` in the
migration that creates it. If you believe it must be open at aal1, add it to the allowlist in BOTH
the migration test (`MF_ALLOW`) and the table above, with the reason. CI fails otherwise.

## Client behaviour

* Mobile: `SessionProvider.verifyMfa` uses `challengeAndVerify`, which stores and announces the new
  aal2 session (`MFA_CHALLENGE_VERIFIED`); the provider adopts it (tested). Providers that read tables
  (`ActiveSpaceProvider`, `SetupGateProvider`) already wait for `mfaRequired` to clear; `GrowthSession`
  (profile read, telemetry) now does too. Live updates start only inside the signed-in area.
* Web: `MfaChallenge` and `MfaManager` call `challengeAndVerify` in the browser client, which writes the
  aal2 cookie; the next request through `supabaseSession()` carries it. The proxy still gates pages.

## Kill switch and rollback (no migration needed)

One row, default ENFORCING, writable only by `service_role` / the database owner. In the SQL editor:

```sql
-- Stop enforcing, instantly, for every session:
update public.security_enforcement_controls
   set enabled = false, changed_at = now(), note = 'rolled back: <why>'
 where control = 'database_mfa_enforcement';

-- Enforce again:
update public.security_enforcement_controls
   set enabled = true, changed_at = now(), note = null
 where control = 'database_mfa_enforcement';
```

The switch does not touch the recovery check from `20270228000000_mfa_recovery_hardening`: after an
account recovery the data API answers `mfa_reenrollment_required` until two-step verification is set up
again, whatever this row says. Any later change to `require_second_factor_for_api()` must keep both checks.

A missing row counts as ENFORCING. Switching off restores exactly the old behaviour (proxy and API
layers still check). Full removal, only if ever needed:

```sql
do $$ declare r record; begin
  for r in select schemaname, tablename from pg_policies where policyname = 'mfa_assurance_required' loop
    execute format('drop policy mfa_assurance_required on %I.%I', r.schemaname, r.tablename);
  end loop; end $$;
```

## Deploy order

1. CI green (`migration-tests` runs the guard and behaviour tests).
2. Apply to STAGING first (`supabase db push` against the staging project; never the production ref).
3. In staging, with an account that has two-step verification on:
   * iPhone build: sign in with the password only. The "Confirm it's you" screen must appear with no
     error banners; enter the code; Home, Transactions, Pay, Statements and Settings must load fully and
     profile photo must show. Pull to refresh. Force-quit and reopen: still signed in and unlocked as before.
   * Web: sign in, enter the code, browse Home, Transactions, Statements, Settings. Upload a profile photo.
   * With a second account that has NO two-step verification: sign in and use the app normally.
   * Enrol an authenticator on a fresh account: setup must not lock you out mid-way.
   * Direct check (staging only, anon key + the aal1 access token of the MFA account, e.g. via curl to
     `/rest/v1/transactions?select=id`): must return 401 `mfa_required`. The same call with the aal2 token returns rows.
4. If anything is wrong, run the rollback SQL above, then investigate. No redeploy required.
5. Apply to production the same way, then repeat the iPhone and web checks with the owner account.

## Right after a production deploy

The API check is switched on by a setting that the running API must reload. Confirm it did: with a
password-only session of an account that has two-step verification, `/rest/v1/accounts?select=id` must
answer **401 `mfa_required`**. If it answers `[]`, only the row policies are active and a phone could save
an empty account list: turn the kill switch off at once, restart the API, and check again.

## Two layers, and why (decision, 15 December 2026)

Two unmerged changes enforced the same rule: this one (row policies) and PR #428 (a check before every
data API request). They are combined here so there is one rule, one kill switch and one migration; #428
is superseded.

| | Row policies alone | API check alone (#428) | Both |
|---|---|---|---|
| Direct table reads and writes | yes | yes | yes |
| SECURITY DEFINER RPCs | **no** (about 263) | yes | yes |
| Storage | yes | **no** | yes |
| Realtime | yes | nine tables | yes |
| What a refused phone sees | **empty lists** | 401 `mfa_required` | 401 `mfa_required` |

Empty lists are not harmless: the phone's sync replaces its saved accounts with the answer it gets.

`public.require_second_factor_for_api()` is PostgREST's `db_pre_request`. It calls
`session_assurance_ok()`, so the kill switch above turns off both layers. Five exact RPC paths stay
open before the code; the migration says why for each. Turning only the API check off:

```sql
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
```

Adding a verified factor also ends the account's older sessions at their next token refresh.

## Known limit

Anything that reaches the database without the data API (Realtime, Storage) relies on the row policies,
so a new RLS table without the policy fails CI. Sensitive RPCs keep their own
`require_sensitive_assurance()` check, which neither the hook nor the kill switch affects.

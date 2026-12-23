# Sandbox / production billing isolation (Phase 3 migration 20270315000200; hardened in Phase 4, migration 20270315000400)

Finding (Phase 2, release-blocking): `apply_verified_subscription_event` had no notion of Apple's environment. A sandbox
event for a real intent changed a real Space's plan. Fixed in the database, the only boundary every caller crosses.

## Rules

| # | Rule | Where enforced |
| --- | --- | --- |
| 1 | Each subscription and event row records `environment` (`production` or `sandbox`); it cannot change for a subscription | DB (`verified_subscriptions`, `subscription_provider_events`) |
| 2 | A sandbox event is applied only to a Space on `billing_sandbox_spaces` (service-role managed allowlist, for App Review / QA accounts); otherwise `sandbox_space_not_allowed` | DB |
| 3 | A sandbox event is refused on a Space holding a live production subscription, and can never modify/refund/revoke a production subscription (`environment_mismatch`) | DB |
| 4 | Sandbox trials neither read nor write the production one-trial-per-customer claim | DB |
| 5 | The one-current-subscription rule applies per environment, so a sandbox row never blocks a real purchase, and the duplicate-purchase guard ignores sandbox rows | DB |
| 6 | Expiry of a sandbox row never downgrades a Space that has a live production subscription | DB |
| 7 | Console revenue, subscription counts, trials and refunds are production only; sandbox is shown as its own count | DB (`console_billing_*`) |
| 8 | The signed environment is verified by Apple's library against the pinned root, then carried through ledger, audit and database call | TS (`process-apple.ts`) |
| 9 | Sandbox payloads are refused at the verifier unless `BILLING_APPLE_ALLOW_SANDBOX=true`; production needs `APPLE_APP_APPLE_ID` | TS (`apple-env.ts`) |
| 10 | A parked payload is re-verified on every reprocess, so turning sandbox off stops parked sandbox payloads being applied; a sandbox event for a non-test Space is audited, never parked | TS |
| 11 | The reconcile worker queries each row against its own Apple environment, and skips sandbox rows unless sandbox is allowed | `billing-reconcile` route |
| 12 | The legacy 8-argument function remains and is production-only | DB |
| 13 (Phase 4) | **Independent database switch**: `subscription_provider_controls.allow_sandbox` is false by default. Sandbox events are refused (`sandbox_disabled`) unless it is on, even for an allowlisted Space. So there are two database controls plus the environment flag, not one | DB |
| 14 (Phase 4) | A Space with **any production subscription history cannot be added** to the allowlist (`space_has_production_billing`) | DB trigger |
| 15 (Phase 4) | Every allowlist add and remove writes a masked `billing_audit_log` row; the console can read the allowlist (read-only, audited) | DB, `console_billing_sandbox_spaces` |
| 16 (Build 4) | **Credit packs**: a sandbox purchase gives credits only to a test account, meaning a person who owns a Space on `billing_sandbox_spaces` and is in no Space that is not on it. Otherwise `sandbox_disabled`, with no credits and no record (`20270412000100`) | DB (`credit_purchase_grant`) |

## App Review note

Apple reviewers purchase with sandbox accounts, and App Review runs against whichever backend the build points at. The
safe default is that **the review build points at staging**, which has its own database (see `staging-isolation.md`). If
review must use the production backend, the account is prepared as in `app-review-test-account.md`: a dedicated
review Space, the allowlist entry, and the database switch on **only for the review window**, then both removed. Without
the switch and the allowlist entry the sandbox purchase is refused by design. The allowlist is no longer the only
boundary: the environment flag, the database switch and the allowlist all have to agree.

## Credentials

Apple's App Store Server API key is not environment specific; Apple selects sandbox or production by the endpoint
called. The code therefore binds the *endpoint* to the row's recorded environment and never lets one request cross
over. There is no separate "test credential" to leak into production: keep the key in production secrets only and
use a separate App Store Connect key for the staging project when Codex's staging exists.

## Evidence

- Migration harness (`supabase/migrations/tests/billing_engine.sh`, section "Sandbox / production isolation"): unrecognised environment refused; non-allowlisted Space refused with nothing stored; allowlisted Space accepts; sandbox trial leaves the production trial claim untouched; a sandbox subscription cannot be re-labelled production; sandbox refund cannot revoke a production subscription; sandbox event on a live-production Space refused; expiring sandbox row leaves the production plan alone; sandbox does not block a real purchase; console counts sandbox separately.
- Deno (`web/lib/billing/process_apple_test.ts`): environment carried to the database and ledger; sandbox refusal audited and not parked; mismatch parked, not retried; parked sandbox payload not applied after sandbox is turned off.
- Not proven: behaviour with genuine Apple sandbox payloads (see handover).

## Coordination with Codex's staging

See `staging-isolation.md` for the requirements. Staging should run its own Supabase project, its own `APPLE_*` secrets and `BILLING_APPLE_ALLOW_SANDBOX=true`. Production
keeps it false except during App Review. No change to Codex's infrastructure was made here.

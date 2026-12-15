# iOS 1.0 release candidate: what went in and why

Branch `release/ios-1.0-rc`, built 15 December 2026 on `origin/main` from the phone-tested branch
`claude/gallant-newton-5j1x2m` (`1f0d1372` on this Mac; GitHub has `deea3399`, seven commits behind).
That branch was not merged; each commit was ported or left out.

## Commits

| Phone branch | What | Decision |
|---|---|---|
| `c8bb9638` | Tenant-scoped duplicates, ingest hardening, invite role fix | Required. Migrations renumbered |
| `1f04f34e` | Privacy manifest, App Store app id, config test | Required. Its document dropped (the ledger replaces it) |
| `c5fd93ec` | Push token per account, full sign-out clean-up, bounded waits | Required, manual port. Its `SetupGate` is superseded by #450 |
| `edad30e4`, `d54b75db` | Complete first paint, Sign out in More | Required, manual port |
| `c90e7fd8`, `64cb0951`, `242c3c27` | People stickers (phone and web) | Required (phone-tested). Migration renumbered |
| `7d359002`, `b8402633` | Screen cache scoped to user and Space, skeletons | Required. The stabilization plan document dropped |
| `308901bd`, `1d80b589`, `7c1c04e7`, `985a412c`, `deea3399` | USSD rows, provider logos, form layout | Required (phone-tested), manual port. Migration renumbered |
| `5e3ae952`, `35486c4f`, `514ae592` | Offline wording and estimated balance | Required |
| `efe31633` | Two-step verification in the database | Required, combined with #428 (below) |
| `94550596`, `45c9fb8a`, `1f0d1372` | Device QA report | Final version included |
| `e7ea1792` | Apple billing server, paywall, `subscription_intent_window` | **Deferred to the subscription work.** Its migration number (`20270308000000`) is taken; give it a new one then |
| `917356ed` | Listing gap analysis | Superseded by the ledger |

Not included: #451 (onboarding in store builds), #440, #448 (overlaps the logo and USSD work here and will
need a rebase), and the other open pull requests. #452 is in, through main: it changes test builds only.

## Migrations

Production had `20270308000000_bank_main_menu_codes` as its latest on 15 December. SQL is unchanged
except the last row.

| Was | Now |
|---|---|
| `20270307000000_ingestion_dedupe_tenant_scope` | `20270311000000` |
| `20270307000100_invite_no_role_downgrade` | `20270311000100` |
| `20270307090000_profile_avatar_people_stickers` | `20270311000200` |
| `20270309000000_service_provider_logos` | `20270311000300` |
| `20270310000000_database_mfa_enforcement` | `20270312000000`, combined with #428's API check |

The MFA migration is last because it puts its policy on every table that exists when it runs. A later
migration that adds a table must call `enforce_session_assurance_on()`; the suite fails otherwise. The
suite now also fails on duplicate version numbers.

## Two-step verification

One rule, one kill switch, two layers. Reasons: `docs/mfa-database-enforcement.md`. #428 should be
closed as superseded; its API test is here as `web/e2e/mfa-api.spec.ts`.

**Merging to main applies this to production, switched on.** It affects only accounts with two-step
verification (two on 15 December).

## The six conflicts

| File | From main | From the phone branch |
|---|---|---|
| `settings.tsx` | Onboarding preview row for test builds | Placeholders until the menu is known |
| `ussd/[slug].tsx` | Shared `openDialer` | Logo, badge, readable code, larger star button |
| `_layout.tsx` | Journey flow and account screens | `GrowthSession` waits for the code |
| `setup.tsx` | Journey loading screen | Sign out while loading and on the first step |
| `sign-up.tsx` | The plain/journey split | App-lock release, moved to `useSignUp.ts` so both use it |
| `run_migration_tests.sh` | #446 and #447 checks | Tenant and MFA suites; counts recalculated |

The store build cannot save a mobile number: only the onboarding journey asks for it, and #452 and main
leave that off in the `production` profile.

Open pull requests that add a table (check #448 and #419) must call `enforce_session_assurance_on()`.

## iOS configuration changed here

- `addGeneratedScheme: false` for `expo-dev-client`: Release builds registered `exp+oneledger` (defect D9).
- `expo-image-manipulator` is built from source. Expo's prebuilt SDWebImage has no privacy manifest, and
  Apple lists SDWebImage among the SDKs that must have one. The source build carries its maintainers' own.
- SDWebImageWebPCoder and ZXingObjC have no manifest, are not on Apple's list, and reference no
  required-reason API. Nothing was declared for them.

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
| `e7ea1792` | Apple billing server, paywall, `subscription_intent_window` | Superseded by #455, merged 16 December (last section) |
| `917356ed` | Listing gap analysis | Superseded by the ledger |

#440 came in through main on 16 December (last section). Not included: the other open pull requests. #452 is in, through main: it changes test builds only.

## Migrations

Production had `20270308000000_bank_main_menu_codes` as its latest on 15 December. SQL is unchanged
except the last row.

| Was | Now |
|---|---|
| `20270307000000_ingestion_dedupe_tenant_scope` | `20270311000000` |
| `20270307000100_invite_no_role_downgrade` | `20270311000100` |
| `20270307090000_profile_avatar_people_stickers` | `20270311000200` |
| `20270309000000_service_provider_logos` | Dropped: replaced by #448, which needs no database change |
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

## Blocker fixes after integration (15 December 2026)

Results are from this branch on a local copy of the stack. Production was only read.

| Area | Change | Proof |
|---|---|---|
| D2 push after sign-out | `20270313000000_push_device_revocation`, retry queue in the app. Design: `docs/mobile-push.md`, Signing out | Harness, app tests, 36 live HTTP checks (shared with deletion) |
| D3 app lock | Never switches itself off; phone passcode unlocks; drawn above open sheets | App tests |
| Account deletion | `20270314000000_erase_paired_accounts`. **Erasure failed for every account with a paired phone** | Harness, live HTTP |
| Phone alerts switch | Hidden unless the build sets `EXPO_PUBLIC_PUSH_ENABLED=true` (now set for the iOS store build) | App tests |
| iOS web cache (new, **D14**) | iOS saved database responses and sign-in tokens in an unencrypted `Cache.db` that outlived a sign-out. Switched off at launch, old files deleted (`plugins/with-no-http-cache.cjs`) | Simulator, before and after |
| D8, D10, D12, D13 | See `ios-device-qa-report.md` | App tests |

**Deletion.** Until these migrations reach production, a deletion request from a customer with a
paired phone cannot complete. On 15 December production had 14 paired connections in 13 Spaces and
no deletion request.

**Testing the final purge.** Do it on a local stack: request deletion through the app API, move
`scheduled_for` back in that database, then call the job. Never change dates in production. The first
real production run needs a disposable account and the full 30 days.

**Shared Spaces.** The policy says shared records "can remain" without a name. A payment the person
recorded and moved into a shared Space is removed, because it still points at their private account and
message. Other members' totals for that period change.

**`retention_purge` is on, and that is correct.** It can delete only in-app support requests that are
resolved or closed for 90 days, not on hold, and not two-step-recovery cases. It never touches money
records or accounts. It also needs `SUPPORT_RETENTION_EXECUTE_ENABLED` (not set in production) and a
schedule (there is none), so it deletes nothing today. The policy gives no period for support messages.

**Pre-launch hold.** With the hold on, a prepared demo account signs in to the app, and the app can
create and confirm a new account. Someone already held from the website gets a clear refusal at app
sign-in, but can get in by using Create account again and entering the emailed code; their next
sign-in is refused until 1 January 2027.

## Push: in 1.0, on iOS only (owner's decision, 16 December)

`EXPO_PUBLIC_PUSH_ENABLED=true` is set for iOS in the `production` profile. Android stays off until it has
Firebase credentials. Left, in this order:

1. Apply `20270313000000_push_device_revocation` to production. **The sender must stay off until then.**
2. Owner: create the APNs key during the iOS build sign-in, or with `npx eas-cli credentials` (iOS, production).
3. Owner: set `NOTIFICATION_CRON_SECRET`. It was not among the production secrets on 16 December, and
   `send-notifications` uses the same one.
4. With the owner's go-ahead: set `PUSH_NOTIFICATIONS_ENABLED=true`, call `send-push-notifications` once by
   hand, then schedule it.
5. Check delivery, tap and sign-out (online and offline) on an iPhone.

Do not ship this build with the sender off: it offers alerts that would never arrive.

## Simulator check (Release build, iPhone 17, iOS 27.2, 15 December 2026)

Docker was closed during the session, so the app talked to a stand-in server that returned sample
answers. These rows prove what the phone does, not the real server.

| Check | Result |
|---|---|
| Offline database encrypted on disk | Pass |
| No token, email or response readable in the app's files after use | Pass (failed before D14) |
| App lock: refuses to turn on without proof; locks after a minute; wrong face stays locked | Pass |
| Face ID removed, app restarted: still locked, asks for the phone passcode; cancel stays locked | Pass |
| Sign out from the lock screen with no server | Pass |
| Phone alerts switch absent (before push was switched on); Device sync in Settings | Pass |
| `oneledger://security` (not on the approved list) does not open Security | Pass |
| Privacy manifest in the app: 13 data types, tracking off; no `exp+` scheme | Pass |

## Web browser tests: not finished

157 of 292 passed, including the pre-launch hold (5) and the two-step API test. The computer was then
overloaded and Docker closed. Eight payment tests (`pay-assisted`, `pay-dial`) failed with timeouts
in that period; the candidate changes no web payment code. The two login pictures differ from the
macOS reference. About 110 tests did not run. **A full CI run on this branch is required.**

## Not run, though a simulator could

Camera, photos and contacts prompts; accepted links such as `oneledger://actions/pay`; the lock over a
native sheet and in the app switcher; D6 and D7 on screen (covered by app tests only).

"Sign out with no server" proves sign-out completes. It does not prove push removal, because a simulator
cannot register for push. The stand-in server had no transactions, so the storage check covers tokens,
email and the web cache.

## Blocked until an iPhone or TestFlight

Real Face ID and passcode entry; a phone with no passcode; Face ID permission revoked; device restart;
Keychain after a restart and on a new phone; dialling codes with `*` and `#`; the Shortcut end to end;
push. Offline rows O8 to O12 and O14 are also still to run on the phone.

## Main moved: #448 merged in

#448 (`f09b58a3`) reached main after these checks and is now merged into the candidate. By the owner's
decision its provider logos replace the ones built here, so this branch's logo component and migration
are gone. Kept from this branch: the row layout, readable codes, the larger star and the Category
selector. The directory's provider list is now #448's logo picker. Mobile tests (2,368) and the database
harness (2,051) pass after the merge. The simulator checks above were made before it.

Main's browser tests failed on #448: its new test expected one Equity Bank service, and
`20270308000000_bank_main_menu_codes` had added a second. The test is corrected here, and a race in the
People test (a button that disappears before the click) is handled.

## #451 merged in: privacy updates

#451 (`363dbc32`) turns the new onboarding on in every build, including the App Store build. It was merged
into the candidate on 16 December. It shows a tick box, off by default, to share product usage. The
published App Privacy answers give Product Interaction the App Functionality purpose only, and the live
privacy policy describes only part of what is recorded.

**Owner's decision, 16 December:** keep it and update the privacy texts. The policy, the privacy choices
page, their in-app copies and the manifest are updated on this branch. **Still a release blocker:** the web
pages must go live and the App Privacy answer must be changed, in that order, before the App Store build.
See `drafts/usage-sharing-privacy.md`.

## New onboarding checked on a simulator

16 December, Release build, iPhone 17 simulator (iOS 27.2), real local server, two new accounts.

| Check | Result |
| --- | --- |
| Questions, skip, back; answers kept after a restart | PASS |
| Sign-up, emailed code, name, summary, Home | PASS |
| Apple's suggested strong password at sign-up | PASS |
| Setup resumes at the same step after the app is closed | PASS |
| Nothing recorded on the server before the email is confirmed | PASS |
| Sharing ticked: 15 events, all of kinds the policy describes, none from before the tick | PASS |
| Sharing later turned off: all 16 events deleted, still 0 after a restart | PASS |
| Sharing left unticked: 0 events from sign-up to Home and Settings | PASS |
| Built app's manifest lists Product Interaction for App Functionality and Analytics | PASS |
| Large accessibility text, from the phone number step to the summary | PASS |

Two faults found, fixed and seen working in a rebuilt app:

- A wrong code said "That code has expired". The server gives one answer for both cases, so the app now
  says the code is wrong or has expired. The website has the same fix, checked by types and lint only.
- The Goals & preferences page was headed "growth-preferences". A test now requires a title on every such page.

Left alone, all minor: the counter says "of 15" but setup ends at 14, because the plans step is hidden. At
large text, Home cuts off the "Transactions" tab label and the last line of the welcome card. The code
screen has no direct way to correct a mistyped email.

**Not run:** a real iPhone, Android, VoiceOver, dark mode, large text on the earlier steps, turning on app
lock or saving a phone number during setup, and starting automatic recording from the summary. Stage 7 of
`onboarding-option-b-plan.md` still needs a real iPhone and a real Android phone. There, type the email and
code quickly: the simulator sometimes dropped typed characters, probably because of the test tool or a busy Mac.

## #455, #457 and main merged in: the 1.0 candidate

16 December. By the owner's decisions, subscriptions and iOS phone alerts are in 1.0.

| Merged | What |
|---|---|
| #455 | App Store subscriptions: StoreKit 2 client, server verification, Terms of Use, eight products, approved prices. Nothing sells until the server switches are on |
| #457 | Phone alerts offered in the iOS store build. Android stays off |
| Main `158f635b` (#331, #438, #439) | Fixes already on main. Without them a server deploy from this branch would roll back `reconcile-balances` and the report access check, and the app would keep cutting totals at 1,000 rows. No migration |
| Privacy wording for App Store subscriptions | `drafts/app-store-subscriptions-privacy.md` |

**Migrations production lacks (18), in order:** `20270311000000`, `20270311000100`, `20270311000200`,
`20270312000000`, `20270313000000`, `20270314000000`, `20270315000000`, `20270315000100`, `20270315000200`,
`20270315000300`, `20270315000400`, `20270315000500`, `20270315000600`, `20270315000700`,
`20270315000800`, `20270316000000`, `20270317000000`, `20270318000000`.

**Migrations and functions go together.** `20270311000000` changes the arguments of
`transaction_duplicate_candidates`, which the ingestion functions call. A build needs no merge to main:
EAS builds from this branch's commit.

**What TestFlight needs from the server.** Phone alerts cannot be turned on until `20270313000000` is live:
the app sends `register_push_device` three arguments and production accepts two. Subscriptions need the
billing migrations, the web deployment and the switches in `docs/billing/owner-decisions.md`.

The checks for this commit are recorded outside this file, because a commit cannot contain its own number.

## #440 from main (16 December 2026)

Main brought three migrations that sort before the candidate's own: `20270221000000`, `20270222000000`
and `20270228000000`. Three functions clash without a Git conflict, so the candidate's files were
changed:

| Function | Kept |
|---|---|
| `require_second_factor_for_api()` | Both checks. The recovery check runs first and excuses only `unregister_push_device`; the kill switch does not affect it |
| `_import_statement_rows()` | #440's version. `20270311000000` no longer redefines it: its only change there, counting identical lines, is in #440 |
| `accept_workspace_invite()` | The candidate's, but it writes nothing for someone already a member with that role. Otherwise #440's membership guard refuses the invite. Raising a member's role by invite now needs the second factor |

Covered after the full chain by `mfa_recovery_hardening.sh`, `statement_import_accuracy.sh` and
`two_step_membership.sh`.

#440 needs the website and console deployed right after its database changes. Until then staff cannot
approve a Support reset and customers cannot finish one; recovery codes keep working.

## #460, free access from the console (16 December 2026)

Adds `20270316000000_platform_access_grants`. The app and the website now read the plan with its
`get_space_plan()`, so it must be in production before either:

- without it the app cannot load a Space's plan;
- without it the website treats every Space as Free, and `ENTITLEMENTS_ENABLED` is on in production.

## #458, Classic or Express, from main (16 December 2026)

The owner chose to include it. People pick whether OneLedger opens on Home or Pay. It stays hidden until
the server has `APP_EXPERIENCE_ENABLED=true`, so this build behaves as before until then.

- Migration `20270309000000_app_experience` comes from main and sorts before the candidate's own. Its
  table exists when `20270312000000` runs, so the second factor check covers it.
- The launch choice runs after sign-in, the second factor and the app lock. A tapped alert, link or
  shortcut still wins, and each alert is still opened only once.
- Not the same as the dropped `20270309000000_service_provider_logos`, which shares its number.

## Referral campaigns (16 December 2026)

Adds `20270317000000_referral_campaign_rewards`, which must come after `20270316000000`. Invite friends
moves to its own row near the top of More and shows the running offer, the person's code, progress and
free days. Hidden until the server has `REFERRALS_ENABLED=true`. **Owner's decision, 17 December:**
it stays off for 1.0, and no campaign is launched. Steps: [referral campaigns](../referral-campaigns.md).

## #461, #464 and #467 (16 December 2026)

| Merged | What |
|---|---|
| #464 | Redesigned Home, Pay button, top bar, More, Settings and Profile; company logos; the Automatic Tracking check. Not tried on a real iPhone |
| #461 | Plan features: all wallets together, Business cash flow, custom dates, alert fixes. The plan lists no longer claim differences the product does not have. Migration `20270315000800` |
| #467 | Expo SDK 58 patch versions. `expo-notifications` and `react-native-worklets` contain native code, so phone alerts and animations need checking on the TestFlight build |

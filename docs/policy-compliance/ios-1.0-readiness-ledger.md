# OneLedger iOS 1.0: release ledger

Re-baselined 17 December 2026, about 00:45 Kigali, against live GitHub, App Store Connect, the production
database (read-only) and Vercel (variable names only, never values). **Nothing was changed in any of them.**

This is the only readiness document. Copy, screenshots and review notes live in
[store materials](ios-1.0-store-materials.md); engineering evidence lives in
[the candidate record](ios-1.0-release-candidate.md). Where they differ from this file, this file is current.

**Verdict: NOT READY TO FREEZE.** See "Before the SHA can be frozen".

## Candidate

| Item | Value |
|---|---|
| `main` | `662eb39cb7ecfc7fff7c5b3f2728ebc5ca5c49b8` |
| `release/ios-1.0-rc` | `7c3f14667a9408d2864d54e90759a99e509c716d` (#461 and #470 were merged by `cybersafehills` on 17 December, just after midnight, during this audit) |
| Tested candidate | Local branch `claude/ios-1.0-rebaseline`, commit `fcf984bed930284804df7dbd82f11f4425500987` |
| What it is | That RC + that `main` + #456. No conflicts. **Not pushed** |

The later commit with this note changes documents only, so its code is the tested code.

### Main and the RC

| Difference | Class |
|---|---|
| #463 (main only): App Experience released to everyone | DOCUMENTATION ONLY. The effect is a server switch, already set in production |
| #465 (main only): motion feedback on the website | MUST JOIN RC (already in the candidate). Not in the iPhone app |
| #469 (main only): CI database image source | MUST JOIN RC (already in the candidate) |
| #456 (open, targets the RC): store copy, screenshots, demo account, Plan status fix | MUST JOIN RC (already in the candidate) |
| #440, #455, #457 to #462, #464, #467 | In the RC |
| #461: plan features, and a plan list that no longer sells features that do not exist | In the RC |
| #470: referral campaigns | In the RC. Hidden until `REFERRALS_ENABLED=true`. REQUIRES OWNER DECISION for review (below) |
| #466: suggest Express on Pay | POST-1.0. Targets main, conflicts |
| #468 (main only): Expo patches | MUST JOIN RC (already in the candidate). The same as #467 except for small indirect patches in the lock file |
| #428: database two-step check | ALREADY REPRESENTED DIFFERENTLY |
| #422, #423, #425: statement amounts, two-step check on membership changes, spreadsheet formulas | ALREADY REPRESENTED. The same code is in the candidate |
| #426: 1,000-row cap | ALREADY REPRESENTED DIFFERENTLY. A later version is in the candidate |
| #454: app lock with a phone passcode | ALREADY REPRESENTED DIFFERENTLY. The lock fix is in; small wording changes to the contacts prompt and policy are not |
| #449: merchant posters printed in another layout | POST-1.0. Not in the candidate |
| Other open PRs to main | Not assessed |

#464 is intact: neither #463 nor #465 touches its code.

## Tests on the candidate tree

Mobile ran on the final code. The rest ran just before #468, which changes only the mobile lock file.

| Suite | Result |
|---|---|
| Mobile: types, lint, Expo Doctor, plugin tests | PASS |
| Mobile Jest | PASS, 279 suites, 2,601 tests, 0 skipped |
| Database harness, PostgreSQL 17, all 231 migrations | PASS, 2,441 checks |
| Edge functions | PASS, 332 tests, plus format, lint and type checks |
| Web | PASS, 1,472 unit tests, lint, build, types |
| Console | PASS, 72 tests, lint, build, types |
| Native StoreKit (Apple's test session, iOS 27.2) | **NOT PASSED.** Last full run, on an idle computer: 17 of 18. The interrupted-purchase test has never passed here: four runs hung and one failed because something was owned while the purchase was interrupted. Apple's sign-in prompt was on screen during the first. The expiry test failed once on a busy computer and passed in every run after. **Cause not established**; the tests were recorded as passing on 16 December and this code has not changed since |
| Browser tests (Playwright) | **NOT RUN** on this tree. CI for the RC `7c3f1466` was still running them |
| Android build | **NOT RUN** on this tree. It passed in CI on the RC `7c3f1466` |
| Simulator or iPhone, on this tree | **NOT RUN**, including the new All wallets, Business cash flow and Invite friends screens |

CI for `7c3f1466` when last read: everything passed except the browser tests, which were still running.

## What 1.0 contains

"Server" means a production switch decides. Switch names were confirmed; values cannot be read. Only Bills and
Integrations have a Space allowlist in production, so the features below are not limited to chosen Spaces.

| Feature | Status | Note |
|---|---|---|
| Onboarding | SHIPPING | |
| Classic | SHIPPING | The default for everyone, and the fallback when offline |
| Express | SHIPPING, server | `APP_EXPERIENCE_ENABLED` set, no allowlist, so everyone can choose it |
| Home, Transactions, Plan, budgets, goals | SHIPPING | |
| My Banks, USSD and payment utilities | SHIPPING | Prepares a code; never moves money. Scan to pay and splits are off unless switched on |
| Automatic Tracking | SHIPPING | MTN MoMo, RWF, by Apple Shortcut. Needs a real iPhone check |
| Insights, forecasts, All wallets, Business cash flow | SHIPPING, server | `INSIGHTS_CENTER_ENABLED`, `INTELLIGENCE_ENABLED`, `BALANCE_PROVENANCE_ENABLED` set |
| Wallets, accounts, recipients, people | SHIPPING | |
| Company and bank logos | SHIPPING | People get a sticker. A person saved as a merchant under a company's exact name can get its logo |
| Notification inbox | SHIPPING | |
| Push | BLOCKED | The build offers it; the server cannot deliver it yet |
| In-app support | SHIPPING, server | Both switches on. No real request tested |
| Account deletion | PARTIAL | Fails for people who paired a phone until `20270314000000`. Never run for real |
| Privacy and security controls, MFA, Face ID and app lock | SHIPPING | |
| Subscriptions; Personal, VIP, Business | BLOCKED | `BILLING_APPLE_ENABLED` unset, database switches off, migrations missing |
| Free access given by staff | BLOCKED | Needs `20270316000000` |
| Referral rewards | DARK | `REFERRALS_ENABLED` unset |
| Account recovery | PARTIAL | Password reset and recovery codes open the website |
| Offline | SHIPPING | Encrypted on the phone |
| Statement import | PARTIAL | CSV, RWF. **A new user's first account is refused** ("No franc account yet") until they pair a phone |
| Exports | SHIPPING | |
| Household and shared Spaces | SHIPPING, server | `SPACES_ENABLED` set |
| Sponsored offers | DARK | The only approved offer ended 14 December |
| Siri actions, widgets | NOT SHIPPING | |

### Classic and Express, and the #464 polish

Checked by reading code and by tests, not on a screen. The full reading was of `2aac59ce`; what #461 and #470
added in the app's routes, navigation and alerts was then read separately. No route lets Express skip sign-in, two-step
verification, the app lock, a link or a tapped alert. An account choice follows the person; a phone
override is stored per person on that phone. Deep links and tapped alerts win over the launch choice.

Pay is hidden on setup, settings, security, support-request and entry screens and while the keyboard is
open, and sits beside a pinned Save. It still floats over `/accounts`, `/recipients`, `/person`,
`/request`, `/support/<id>`, `/referrals`, `/all-wallets`, `/business-cash-flow` and `/ussd/<service>`, some of which have inline buttons. Check overlap on a phone.

Known, not blocking:

- Express opens Home when the phone is offline or the server is slow, and can do so once on a new phone.
- If a phone pairing finishes while the app is closed and the next status read fails after the code expires, setup restarts at step 1.

## Database

- Production has 214 migrations, latest `20270309000000`.
- The candidate needs 17 more. None in production is missing from the candidate, and no number is duplicated.

| Migrations | What depends on them |
|---|---|
| `20270311000000`, `…0100`, `…0200` | Duplicate detection kept separate per customer, and related fixes |
| `20270312000000` | Two-step verification enforced by the database. Two people have it set up |
| `20270313000000` | Turning phone alerts on, and stopping them at sign-out |
| `20270314000000` | Account deletion for people who paired a phone |
| `20270315000000` to `…0700` | Subscriptions and approved prices |
| `20270315000800` | Unusual-payment alerts that could be lost |
| `20270316000000` | Loading any plan in the app; free access given by staff |
| `20270317000000` | Referral rewards. **Removes functions the live console's Referrals page uses**, so deploy the console straight after |

## Production dependencies

Merging the RC to `main` applies the migrations and functions automatically once CI passes. **The website,
console and marketing site do not deploy automatically.** Merge only with those deploys ready to start.

**Must be live before TestFlight is meaningful**

1. The 17 migrations and the edge functions.
2. The website: privacy policy of 16 December, Terms of Use (`/legal/terms` is 404 today), the Plan status fix, subscription and referral routes.
3. The console, then the marketing site (its plan list changed in #461; which commit is live was not established).
4. Subscriptions in the sandbox: `BILLING_APPLE_ENABLED`, `BILLING_APPLE_ALLOW_SANDBOX`, the Apple row in `subscription_provider_controls` (`enabled`, `reconcile_entitlements`, `allow_sandbox`), and the test Space in `billing_sandbox_spaces`. `APPLE_ROOT_CA_PEM` and `APPLE_APP_APPLE_ID` are already set.
5. Apple server notifications, production and sandbox: `https://app.oneledger.me/api/billing/apple/notifications`.
6. The push steps below, through step 5.
7. The demo account, made with the script and not the website.

**Can wait until after TestFlight**

- Scheduling the push sender, referral sweep and subscription expiry jobs.
- `REFERRALS_ENABLED`, plan limits and feature gating (decide before selling).
- Store copy, screenshots, App Privacy answer, accessibility answers, territories for subscriptions.

## Push

In the build: permission is asked only when the person taps the switch; alerts follow the signed-in account;
signing out offline is retried; the lock screen shows no amounts or names by default.

Now in production: no registered phones, no schedule, and neither `NOTIFICATION_CRON_SECRET` nor
`PUSH_NOTIFICATIONS_ENABLED`. **The sender stays off.** In this order, each with the owner's go-ahead:

1. Migrations through `20270317000000`, functions deployed, sender still off.
2. Owner creates the Apple push key while signing in for the iOS build.
3. Owner sets `NOTIFICATION_CRON_SECRET`, 32 characters or more (also used by `send-notifications`).
4. Call `send-push-notifications` by hand. It must answer 200 with `enabled: false`.
5. Set `PUSH_NOTIFICATIONS_ENABLED=true` and call it once by hand. It can send up to 24 hours of unread alerts.
6. On an iPhone: delivery, tap, sign-out online, sign-out offline, second account on the same phone.
7. Schedule it every minute.

Do not submit a build that offers alerts while the sender is off. Known gap: delivery receipts are not read,
so an alert Apple later rejects is recorded as delivered.

## Subscriptions

Read live, 17 December. Group "OneLedger Membership" `22711285`. All eight are "Prepare for Submission".
RWF is approximate, at 1,481.71 to the dollar; Apple charges Rwanda in US dollars.

| Product | Apple ID | Rwanda price | About RWF | Target RWF | Free week |
|---|---|---|---|---|---|
| `me.oneledger.personal.weekly` | 6847859995 | $0.99 | 1,467 | 1,500 | Yes |
| `me.oneledger.personal.monthly` | 6847860806 | $2.69 | 3,986 | 4,000 | Yes |
| `me.oneledger.personal.yearly` | 6847860951 | $26.99 | 39,991 | 40,000 | Yes |
| `me.oneledger.vip.weekly` | 6847856589 | $1.99 | 2,949 | 3,000 | Yes |
| `me.oneledger.vip.monthly` | 6847858619 | $3.99 | 5,912 | 6,000 | Yes |
| `me.oneledger.vip.yearly` | 6847859850 | $39.99 | 59,254 | 60,000 | Yes |
| `me.oneledger.business.monthly` | 6847850771 | $9.99 | 14,802 | 15,000 | No |
| `me.oneledger.business.yearly` | 6847853768 | $99.99 | 148,156 | 150,000 | No |

Exact RWF amounts are not possible, because Apple has no RWF storefront. Kenya and Uganda pay more on every
product except the weekly ones (for example $29.99, $49.99 and $119.99 a year).

- **Still needed at Apple:** a review screenshot for each product, notification URLs, the grace period decision.
- **Availability is 145 countries, but the app is in 5.** Owner decision.
- **The app:** price, period, renewal, trial, Restore, Terms and Privacy are on the paywall; it hides itself while the server does not sell.
- **Not proven:** a purchase against Apple, and a genuine Apple signature reaching the server.
- **Before selling:** plan limits and feature gating are off, so a paying customer gets nothing a Free customer lacks. Turning them on removes forecasts and alerts from all 35 Free Spaces. Owner decision.
- The web billing page still says paid plans cannot be bought yet. Correct it before selling.

## Privacy

| Compared | Result |
|---|---|
| Data types: published answers and app manifest | Same 13, all linked, none for tracking |
| Product Interaction purpose | **Mismatch.** Published: App Functionality. The app also needs **Analytics**, for optional usage sharing |
| Live policy | **Out of date** (14 December). It lacks App Store purchases, setup answers, the full usage-sharing text and retention. The candidate's text (16 December) has them |
| Terms of Use | 404 today; in the candidate |
| SDKs | No Sentry, PostHog, Firebase analytics or attribution. Do not declare any |
| Owner to judge | Whether tags and directory suggestions need "Other User Content" |

Order: deploy the website, then the owner adds Analytics to Product Interaction, then submit. The store
archive's own privacy report still has to be read.

## App Store Connect, current and required

| Area | Current | Required | Status |
|---|---|---|---|
| App information, categories, licence, age rating | Set. 4+ in 172 regions | Confirm the advertising answer | COMPLETE |
| Name, price | Set. Free | | COMPLETE |
| Subtitle, description, keywords | Older copy | Copy in store materials | INCOMPLETE |
| Screenshots and preview | 10 old images and a video | See the matrix | INCOMPLETE |
| Build | None | Signed build | BLOCKED |
| Review contact, sign-in and notes | Sign-in ticked, all fields empty | Store materials; owner enters the password | INCOMPLETE |
| Release | Manual | Manual | COMPLETE |
| App Privacy | Published, 13 types | Add Analytics | INCOMPLETE |
| Accessibility | Not started | Optional for 1.0. Claim nothing until tested. Larger Text cannot be claimed | INCOMPLETE |
| Agreements, tax, banking | Active on 15 December; not re-read | Active, or subscriptions cannot be sold | COMPLETE |
| Signing | Development identity only on 15 December; not re-read | Distribution certificate and App Store profile, by the owner | BLOCKED |
| App availability | Rwanda, Kenya, Uganda, Tanzania, DR Congo | The same | COMPLETE |
| Subscription availability | 145 countries | Owner decides | OWNER DECISION |
| Subscriptions | Eight, priced | Review screenshots, notification URLs | INCOMPLETE |
| TestFlight | No builds, groups, testers or test information | Build, internal group, feedback email | BLOCKED |
| Compliance | China rows missing; EU trader status "non-trader" | Nothing: neither is offered | COMPLETE |

## Screenshots

Upload nothing without approval. Recapture on the final build, with the demo account.

| Image | Action | Why |
|---|---|---|
| All 10 live images and the preview video | REMOVE | Old design, contradictory Plan, "All-in-one MoMo & wallet companion", and a tracking state from a patched build |
| `01-hero` | KEEP | No app screen |
| `02-transactions`, `03-plan` | RECAPTURE | Old top bar |
| `04-goals`, `05-categories` | KEEP, compare once | Those screens did not change; shared spacing did |
| `06-add`, `07-import` | KEEP | What they show did not change |
| `08-shortcut` | RECAPTURE | Setup changed, and Pay no longer floats there |
| `09-your-data` | RECAPTURE | Pay no longer floats there |
| Eight subscription review images | CREATE | From TestFlight |

## Demo account

None exists in production. Script: `scripts/demo-account/seed-demo-account.mjs`, run by the owner. Two
gaps for the reviewer: Home shows no wallet balance, and plans need the sandbox settings above.
The demo Space must be Free, with no staff or referral days, or the purchase will be refused.

## Physical iPhone

Nothing is valid on the current candidate: every earlier phone result was on `d7a7feb2`.

| Check | Class |
|---|---|
| Face ID, app lock, passcode fallback | MUST RE-RUN |
| Keychain after restart, offline rows O8 to O12 and O14 | MUST RE-RUN |
| USSD with `*` and `#` | MUST RE-RUN, never passed |
| Automatic Tracking from start to first message | MUST RE-RUN |
| Classic and Express, Pay placement | MUST RE-RUN |
| Account switching | MUST RE-RUN |
| Account deletion, support request | MUST RE-RUN, after the server deploy |
| Push delivery, tap, sign-out online and offline (D2) | TESTFLIGHT ONLY |
| Purchase, restore, trial, interrupted purchase, cancellation | TESTFLIGHT ONLY |

## Before the SHA can be frozen

1. Land this candidate on the RC (#456 and `main`).
2. Green CI on that commit, including the browser tests and Android.
3. Owner decides whether statement import is fixed for new users now. It changes the app, and one of the nine store images advertises it. Cause: setup adds the account only, and import lists only accounts that also have a `financial_sources` row.
4. Find out why the interrupted-purchase test fails, or prove it is the simulator. If it is our code, the app changes.
5. Walk the new and changed screens on a simulator.
6. No more merges to the RC except blockers. It moved three times during this audit.

Server switches, App Store Connect and TestFlight results do not block the freeze, but they block submission.

## Owner decisions

**Open**

1. Statement import for new users: fix before the freeze (recommended), or drop `07-import` and its copy.
2. Referrals during review: recommended off. Free paid-plan days from a code can be read as bypassing In-App Purchase (3.1.1). If off, do not turn them on straight after approval without telling Apple (2.3.1).
3. Plan limits and feature gating before selling.
4. Subscription countries: recommended the app's 5.
5. Grace period.
6. App sign-up bypasses the launch hold that applies to the website until 1 January 2027. Confirm.
7. Lawyer's review of the policy and Terms.

**Settled**

- Subscriptions and iOS alerts are in 1.0. Yearly 40,000 / 60,000 / 150,000 RWF.
- Five countries for the app. China off. Manual release.
- Deletion and support ship. Purchase History stays declared.
- Release as an Individual, accepting the review risk (3.2.1(viii), 5.1.1(ix)).
- Keep every credit offer off until review is over.
- Trader status is declared before any EU launch.

## Order of work

1. Open the candidate as a pull request into the RC; green CI; settle statement import; simulator walk; freeze.
2. With approval, merge the RC to `main`. Confirm all 17 migrations, then deploy the website and console at once.
3. Set up sandbox subscriptions and push through step 5. Run one real account deletion and one support request.
4. Owner adds Analytics in App Privacy.
5. Owner creates the demo account.
6. With approval, owner signs in to Apple, then builds and uploads.
7. Check the archive: version, encryption, privacy report, no development URL scheme.
8. TestFlight: every phone row above.
9. Recapture images, enter copy, notes and demo sign-in, attach the eight subscriptions.
10. Owner submits. Release by hand after approval.

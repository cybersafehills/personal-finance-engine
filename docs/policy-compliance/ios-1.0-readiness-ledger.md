> **Superseded for copy, screenshots and App Review text (16 December 2026).** Use
> [ios-1.0-store-materials.md](ios-1.0-store-materials.md). Do not enter the older text
> from this file in App Store Connect.

# OneLedger iOS 1.0: readiness ledger

Audited 15 December 2026, evening (Kigali), against the live App Store Connect record, live public URLs, the production database (read-only), and `origin/main` at `d0b412df`.

**Update, same evening:** the release branch `release/ios-1.0-rc` settles the commit choice, the migration and file conflicts, the manifest and `20270305000000`. See [the release candidate record](ios-1.0-release-candidate.md); where the two differ, that one is current. The rest of this ledger stands.

**This audit changed nothing in App Store Connect, production or signing.** It replaces the earlier same-day ledger drafts left uncommitted in two other worktrees; their owner decisions are carried forward below.

Status values: COMPLETE, INCOMPLETE, BLOCKED, NEEDS OWNER DECISION, OPTIONAL FOR 1.0, NOT APPLICABLE.

## The decision everything else depended on: which commit ships (settled, see the update above)

| Candidate | What it has | What it lacks |
|---|---|---|
| `origin/main` `d0b412df` | My Banks (#447), optional mobile number (#443) | App privacy manifest; `ascAppId` in `eas.json`; the phone-tested fixes |
| Main plus #450 then #451 | The new onboarding in every build | As above, and needs an App Privacy update (see Privacy). Checked on a simulator 16 December; still needs a real phone |
| `claude/gallant-newton-5j1x2m` (`1f0d1372` locally, `deea3399` on GitHub) | Privacy manifest, `ascAppId`, the build tested on the iPhone (`d7a7feb2`), Apple billing server code (off) | Everything merged to main since #444. No pull request. Seven commits exist only on this Mac |

The phone-tested branch cannot be merged as it is:

1. **Two migration numbers collide.**

   | Number | On main | On the branch |
   |---|---|---|
   | `20270307000000` | `plan_limit_typed_errors_and_status` (**already applied in production**) | `ingestion_dedupe_tenant_scope`, a fix that stops one customer's records affecting another's |
   | `20270308000000` | `bank_main_menu_codes` (#447, not yet applied) | `subscription_intent_window` |

   A duplicated number can be treated as already applied, so the tenant-scope fix could silently never reach production. Renumber both branch files above `20270310000000`, keeping the order the branch needs, then re-run the migration harness on the merged tree.
2. **Six files conflict with main:** `settings.tsx`, `ussd/[slug].tsx`, `_layout.tsx`, `setup.tsx`, `sign-up.tsx`, `run_migration_tests.sh`.
3. `20270310000000_database_mfa_enforcement` covers the same ground as open PR #428. Only one should land.

Rows marked † must be re-checked on the chosen commit.

## App Store Connect

| Area | Status | Live state | Needed |
|---|---|---|---|
| App record, bundle ID, Apple ID `6846672560`, SKU | COMPLETE | Matches `app.json` (`me.oneledger.app`, 1.0.0, build 1) | |
| Name, subtitle | COMPLETE | "Track, Organize & Manage Money". The "Your Money" version is 35 characters; Apple allows 30 | |
| Categories, content rights, licence | COMPLETE | Productivity, Finance; Apple standard licence | |
| Age rating | COMPLETE, one answer to confirm | 4+ in 172 regions, 12+ in Brazil. The individual answers show only in Edit, which was not opened | Owner: confirm the advertising answer reflects sponsored offers, which are live |
| Promotional text, description, keywords, URLs, copyright | COMPLETE † | Saved; URLs return 200 | |
| Screenshots | COMPLETE, with a correction needed † | 10 of 10 plus 1 preview in the 6.1"/6.3" slot. Media Manager lists that as the only required iPhone set; the large display is optional | See Defects 1 to 3 |
| iPhone Duo, Header, Search Results assets | OPTIONAL FOR 1.0 | Empty | |
| iPad, Apple Watch assets | NOT APPLICABLE | `supportsTablet: false`; no Watch app | |
| Build | BLOCKED | No build has ever been uploaded | Commit choice, then owner's Apple sign-in |
| App Review contact, demo sign-in, notes | INCOMPLETE | "Sign-in required" ticked; every field was empty when read earlier the same evening | Approval for contact and notes; owner enters the demo password |
| Release option | COMPLETE | Manual | |
| App Privacy | COMPLETE † | Published today: 13 types, all linked, no tracking | Conditional on commit |
| Privacy Policy and Privacy Choices URLs | COMPLETE | Both live | |
| App Accessibility | OPTIONAL FOR 1.0 | Not started | Claim nothing until tested on a device. Larger Text cannot be claimed: the app caps scaling at 125% and Apple's criterion is understood to be 200% (confirm on the accessibility page) |
| App Compliance: China rows | NOT APPLICABLE | "Missing Info", but China is not offered | Leave |
| App Compliance: EU trader status | NOT APPLICABLE while the EU is off | "Non-trader". All 27 EU countries are off | Declare as trader before any EU launch |
| Price | COMPLETE | Free | |
| Availability | NEEDS OWNER DECISION | 145 regions on, 30 off | Rwanda only, or the 14 December list (Rwanda, Kenya, Uganda, Tanzania, DR Congo) |
| In-app purchases, subscriptions | INCOMPLETE | In 1.0 by the owner's decision of 16 December. Eight products set up in group `22711285`, all "Prepare for Submission" | A review screenshot for each, from a TestFlight build. See Subscriptions |
| Server notification URLs, billing grace period | INCOMPLETE | Unset | Set the URLs after the web app is deployed; owner decides the grace period |
| Agreements, tax, banking | COMPLETE | Free and Paid Apps agreements active; bank and tax forms active | |
| TestFlight builds, groups, testers | BLOCKED | None | Build |
| TestFlight Test Information | INCOMPLETE | Empty | Needed for external testers; a feedback email helps internal ones |
| In-App Events, Custom Product Pages, Page Optimization, Asset Library, Nominations | OPTIONAL FOR 1.0 | None set up | |
| Promo Codes | OPTIONAL FOR 1.0 | Page rendered no content | |
| Game Center, Ratings and Reviews | NOT APPLICABLE | Off; no ratings before release | |

## Engineering

| Area | Status | Evidence | Needed |
|---|---|---|---|
| Account deletion (5.1.1(v)) | INCOMPLETE | Screen, flags, migration and cron are live in production. Zero requests have ever been made, so a real erasure has never run | Delete one disposable account end to end |
| In-app support | INCOMPLETE | Live (`in_app_support` on, support page shows `support@cybersafehills.com`) but not exercised | Runbook steps: named responders with MFA, mailbox checked from outside, one test request |
| Pre-launch hold | NEEDS OWNER DECISION | New **web** sign-ups are held until 1 January 2027, 00:00 Kigali. Sign-up in the **app** does not go through the hold, so app accounts open at once | Confirm that is intended. Do not let a reviewer reach the countdown: the demo account must not be created through the website |
| Privacy policy legal review | NEEDS OWNER DECISION | Live policy dated 14 December; a lawyer has not signed it off | Owner arranges |
| Signing | BLOCKED | Development identity only. No distribution certificate, no App Store profile, no iOS store build on EAS | Owner's interactive Apple sign-in. Revoke nothing |
| Encryption answer | COMPLETE † | `usesNonExemptEncryption: false`; SQLCipher is built with the CommonCrypto flag; no OpenSSL pod | Confirm in the archive |
| Privacy manifest | COMPLETE † | On the release branch (CA92.1, C617.1, 35F9.1), with SDWebImage built from source so it carries its own. SDWebImageWebPCoder and ZXingObjC need none | Read the archive's privacy report |
| Permission wording | COMPLETE † | Camera, contacts, photos and Face ID strings present and match the policy | |
| Associated domains | OPTIONAL FOR 1.0 | None. Links use the `oneledger` scheme | |
| Analytics and crash SDKs | NOT APPLICABLE | No Sentry, PostHog, Firebase or attribution SDK. Do not declare | |
| Sponsored offers | COMPLETE † | Delivery is on. No impression or tap is recorded, and the app adds no user identifier to the link it opens | |
| Referral rewards (3.1.1) | NEEDS OWNER DECISION | Invite friends gives free days of a paid plan outside In-App Purchase. Apple bars codes that unlock paid features, and a reviewer may read an invitation code that way. The screen calls it a friend's code and it can't be bought. Hidden until `REFERRALS_ENABLED=true` | Decide whether it is on during review. If it is, send the note below and don't hide it. If it is off, do not turn it on straight after approval without telling Apple (2.3.1). See [referral campaigns](../referral-campaigns.md) |
| Push | INCOMPLETE | In 1.0 by the owner's decision of 16 December (iOS only). Not tested on a device; no APNs key; sender off | The steps in [the release candidate record](ios-1.0-release-candidate.md), "Push" |
| Production data migration `20270305000000` (optional mobile number) | COMPLETE | Applied in production by 15 December, late evening | Deploy the web app so the live policy mentions it |
| `retention_purge` | NEEDS OWNER DECISION | **On** in production, though an earlier document advised leaving it off | Confirm intended |

## Device tests (iPhone 13, iOS 27.2.1, build `d7a7feb2`)

| Result | Tests |
|---|---|
| Pass | O0, O1, O3, O7; O5 and O6 on the phone side |
| Partial | O2 (lock not checked), O4, O13 |
| **Not run** | O8 to O12, O14, Face ID and app lock, Keychain, push, Shortcut, permission prompts, deep links, USSD dialling with `*` and `#` |

Defects D2, D3, D5 to D13 and a new one, D14, are fixed on the release candidate; D4 (no universal links) stays open. See `ios-1.0-release-candidate.md`.

## Defects found in the listing

1. **The Plan screenshot contradicts itself.** Essentials shows "On track" against RWF 390,000 while forecasting about RWF 607,821. It appears in two uploaded cards. Fix the label logic or the sample data, then recapture.
2. **"All-in-one MoMo & wallet companion"** on the first card sits badly with "it does not hold your money" in the description, and uses another company's brand. Suggested: "Your money records, in one place".
3. The screenshots show Insights and other features controlled by server flags. A new account must see the same screens, or the listing misrepresents the app (2.3.3). Check with the demo account on the release build.

## Privacy consistency

| Compared | Result |
|---|---|
| App Store answers and policy | Consistent for the features live today. **The live policy is behind main**: main's text covers the optional mobile number (#443) and the live page does not. Deploy the web app before a build that asks for the number |
| App Store answers and manifest | On the release candidate both list the same 13 data types. Tracking is "no" in both |
| Policy and permissions | Consistent |
| Answers and behaviour | **Not consistent since #451**, which turns on optional, consent-based usage sharing in store builds. The policy and manifest are updated on the release candidate. Still to do, in this order: put the web pages live, then add the Analytics purpose to Product Interaction in App Privacy |
| Not verified | The final store archive |

## Subscription consistency

| Layer | State |
|---|---|
| App Store Connect | One group, eight products, approved USD prices, 145 countries. Nothing submitted |
| App | StoreKit 2 module and paywall (#455). Plans and prices stay hidden until the server reports `subscriptions: true` |
| Server | Eight products in the catalogue: `personal_weekly`, `personal_monthly`, `personal_yearly`, `vip_weekly`, `vip_monthly`, `vip_yearly`, `business_monthly`, `business_yearly`. Apple and other billing providers off; limits not enforced |
| Apple IDs (`me.oneledger.personal.yearly` and so on) | In code, mapped to the catalogue IDs, and the same as in App Store Connect |
| Weekly prices | Candidate: 1,500 / 3,000 RWF. Production still has 1,000 / 1,500 until deployed |
| Monthly prices | All sources agree: 4,000 / 6,000 / 15,000 RWF |
| **Yearly prices** | Approved and in the candidate: **40,000 / 60,000 / 150,000** RWF. Production still has 48,000 / 72,000 / 180,000 until deployed |
| Terms of Use | Page is in the candidate; live `/legal/terms` returns 404 until the web app is deployed. Legal points still open in `docs/billing/owner-decisions.md` |

The earlier recommendation to ship 1.0 without subscriptions is superseded by the owner's decision of 16 December.

## Owner decisions on record

- Keep China off. Manual release. Ship account deletion and in-app support. Keep Purchase History declared.
- Yearly prices are 40,000 / 60,000 / 150,000 RWF (confirmed 16 December).
- Declare as trader, by industry standard (only matters once the EU is on).
- Seller identity is settled: release as an Individual and convert later. Accepted review risk under 3.2.1(viii) and 5.1.1(ix).

## App Review text, ready to enter

Contact: Yves NIYOYO, `contact@cybersafehills.com`, and the phone number the owner supplied on 15 December (kept out of this file).

Notes:

> OneLedger is a budgeting and record-keeping app. It does not hold funds, process payments or offer loans, trading or investment services.
>
> SIGN IN: use the demo account in the sign-in fields. It is verified, holds invented sample data, and has two-step verification off.
>
> WHERE THINGS ARE: Home, Transactions and Plan show balances, records, budgets and goals. Add a record with the Add button on Transactions. Settings holds Privacy Policy, Privacy choices, Import a statement and Delete account. More holds Help & support.
>
> ACCOUNT DELETION: Settings > Delete account. Deletion is scheduled for 30 days later and can be cancelled until then, so it can be tried safely on the demo account.
>
> PAYMENTS: the app only prepares a USSD code for the user's mobile operator. The user completes any payment with the operator. The app never sends money and never asks for a mobile money PIN. The codes work only on Rwandan networks, so elsewhere they will not connect; the code can be copied instead.
>
> APPLE SHORTCUT (optional): Automatic Tracking sets up a Shortcut that sends the text of mobile money messages to the user's own account. It needs a Rwandan MTN MoMo number to receive real messages.
>
> OFFERS: some screens show offers labelled as sponsored. Views and taps are not recorded, and nothing is used for tracking.
>
> SUBSCRIPTIONS: Settings > Explore plans. Choose a plan and a period, then Continue. The screen shows the price, period, automatic renewal, Restore Purchases, Terms and Privacy. Personal and VIP offer a free 7-day trial to eligible Apple Accounts; Business has none. Our server applies the plan after it verifies the App Store transaction.

> INVITE FRIENDS: More > Invite friends. A new customer can say who invited them, and both people then receive free days of a plan from us. It is a promotion, not a sale: the code is a friend's invitation, it cannot be bought, and it does not replace the subscriptions, which use In-App Purchase.

Enter the subscriptions note only once the server switches and the review Space's sandbox access are on. See `docs/billing/app-store-connect-setup.md`.

The menu paths match both main and the phone-tested branch; re-check them if another commit ships. The demo account does not exist in production yet. Its script is on `claude/oneledger-policy-compliance-207d84` (commit `6f19ca32`), and the owner runs it.

## Order of work to submission

1. Owner picks the release commit.
2. Merge the release candidate: renumber the two migrations, resolve six files, run the migration harness and mobile tests, merge on green CI, confirm the migrations in production, and deploy the web app so the live policy matches.
3. If #451 is in: update the policy and, with approval, App Privacy.
4. Owner sets territories.
5. Owner creates the demo account with the script, not the website (web sign-ups are held until 1 January 2027).
6. Owner runs, in `oneledger-mobile/`: `npx eas-cli build --platform ios --profile production`, signing in to Apple when asked, then `npx eas-cli submit --platform ios --profile production --latest`.
7. Check the archive: version, build, encryption, privacy report, no development URL scheme.
8. Internal TestFlight: run every test listed as not run, plus one real account deletion and one support request.
9. Recapture the Plan screenshots and compare every card with the demo account.
10. Enter review contact, notes and demo username; owner enters the password.
11. Select the build, re-read every page, then the owner presses Add for Review.
12. After approval, the owner releases manually.

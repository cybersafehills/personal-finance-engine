# iOS 1.0 store materials

16 December 2026. Checked against `release/ios-1.0-rc` at `7e8aee8d` (PR #453), before
subscriptions (#455) and the new top bar (#464). What is still valid, and which images to
recapture: [the release ledger](ios-1.0-readiness-ledger.md). Nothing here has been entered in App Store Connect
and nothing has been submitted.

This replaces the copy, screenshots and review notes in
[app-store-listing.md](app-store-listing.md) (drafted 14 December).

## How this was checked

Re-checked at `c84d1d99`, after #451 turned the new onboarding on in every build: a fresh
install opens on "Your money has a story", and "I already have an account" leads to
sign-in and then Home. The other results below are from `7e8aee8d`.

- Unpatched Release simulator build of `7e8aee8d`, iPhone 18 Pro Max, iOS 27.2.
- Local database built from the RC's migrations, local web server from the RC plus the
  Plan fix on this branch, feature switches `MOBILE_API_ENABLED`, `SUPPORT_ENABLED` and
  `ACCOUNT_DELETION_ENABLED` on.
- Demo account created with `scripts/demo-account/seed-demo-account.mjs --months 1`.
- **Not** checked: the production server, the production demo account, a signed build,
  TestFlight or a physical iPhone.

## Plan contradiction

Cause: application logic. `web/lib/budget-math.ts` derived the status only from the
share of the target already spent (274,500 of 390,000 = 70%, under the 75% line), and
never compared the pace forecast (607,821) with the target.

Fix: an otherwise healthy allocation whose forecast is above its target is now `watch`,
with the alert "… has used N% of its target and is on pace to go over." No forecast is
made in the first fifth of a period, so a few early purchases do not flag every budget.
The change also reaches the web app and report emails. It is a server
change. The app already renders `watch`, so no new binary is needed, but **the web app
must be deployed before review** or the reviewer sees the old status.

Verified with unit tests and in the RC build against the fixed server. The seed
script produces the state in the Plan screenshot: Wants at 57% and forecast to go over,
the other three allocations on track.

## Listing copy

| Field | Value |
|---|---|
| Name | `OneLedger: Financial Companion` (unchanged) |
| Subtitle | `Money records, in one place` (27 characters). "Your money records, in one place" is 32 and the limit is 30. Previous: `Track, Organize & Manage Money` |
| Keywords | `budget,expense,spending,tracker,money,savings,goals,finance,income,cash,ledger,RWF,Rwanda` (removed `wallet`) |
| Marketing URL | `https://www.oneledger.me` |
| Support URL | `https://www.oneledger.me/help` |
| Privacy Policy URL | `https://app.oneledger.me/legal/privacy` |
| Privacy Choices URL | `https://app.oneledger.me/legal/privacy-choices` |
| Copyright | `2026 CyberSafeHills & Partners Ltd` |

Promotional text:

> Your money records, in one place. Follow your budgets and savings goals, and record what you spend and receive by hand, from a CSV file or with an Apple Shortcut.

Description:

> OneLedger helps you keep a clear record of your money.
>
> Record what you spend and receive, sort it into categories, and follow your budgets and savings goals.
>
> RECORD YOUR MONEY
> - Add transactions by hand
> - Import past transactions from a CSV file into a Rwandan franc account
> - Set up an Apple Shortcut to record MTN MoMo messages in RWF
> - Organise transactions with categories and rules
>
> PLAN AHEAD
> - Set a budget and see how much is left
> - See when your spending is on pace to go over
> - Create savings goals and track your progress
>
> STAY IN CONTROL
> - Hide balances with privacy mode
> - Lock the app with Face ID or your passcode
> - Turn on two-step verification for your account
> - Export your data, or delete your account from Settings
>
> GOOD TO KNOW
> OneLedger is a record-keeping and budgeting app. It is not a bank or a mobile money provider. It does not hold your money and it does not send payments for you. Automatic recording currently covers MTN MoMo messages in RWF and needs a one-time Shortcut setup. You can use OneLedger without it. An account is required.
>
> Paid plans are optional auto-renewing subscriptions, billed by Apple. They renew until you cancel in your Apple Account settings.
> Terms of Use: https://app.oneledger.me/legal/terms
> Privacy Policy: https://app.oneledger.me/legal/privacy

Removed: "All-in-one MoMo & wallet companion", "Money Companion for your daily MoMo
needs", "MoMo + wallets + budgets", "Keep wallets … together", "Pay in a few taps".

## Screenshots

Nine cards in [app-store-screenshots/ios-1.0](app-store-screenshots/ios-1.0/),
1320 x 2868 (6.9-inch), no alpha. Upload them in file order and **remove all ten
current images first**.

| File | Headline | Screen | Depends on |
|---|---|---|---|
| `01-hero` | Your money records, in one place | none (mascot) | nothing |
| `02-transactions` | Every entry, in one list | Transactions | demo data |
| `03-plan` | See when a budget is running hot | Plan | web deploy of the Plan fix |
| `04-goals` | Track what you are saving for | More > Goals | demo data |
| `05-categories` | See where it went | More > Categories | demo data |
| `06-add` | Record cash and other spending | Transactions > Add | nothing |
| `07-import` | Bring in a CSV statement | Settings > Import a statement | the seed fix on this branch |
| `08-shortcut` | Record MoMo messages with an Apple Shortcut | Automatic Tracking, step 1, not yet set up | owner: confirm the Shortcut works on a real phone, otherwise drop it |
| `09-your-data` | Export your data or delete your account | Settings > Delete account | deletion working in production |

Left out on purpose: Home (the demo account has no balance, so it opens on "No wallet
balance available"), Insights (behind a server switch), Send money (reads as the app
paying, and `*`/`#` dialling is unproven on iPhone), and the old Home and More images
(they showed Automatic Tracking as "Receiving" through a patched build). The Privacy
choices page was not used because it mentions Android (Guideline 2.3.10).

The older images one folder up are superseded. Do not upload them.

**App preview: remove it.** The existing 20-second video shows the Plan defect,
Insights and the old Home state. A preview is optional. Re-record from TestFlight later
if wanted.

## What the reviewer's account shows

| Path | Result in the RC build | Still depends on |
|---|---|---|
| Sign in with email and password, no code | Works | production demo account |
| Home, Transactions, Plan, Goals, Categories | Work | nothing |
| Settings > Import a statement | Works with the fixed seed: picked a one-row CSV from Files, previewed it, imported it | production demo account |
| Settings > Privacy Policy, Privacy choices | Open inside the app | nothing |
| Settings > Delete account | Opens the 30-day deletion page. "Export my data" produces the export file. Deletion not scheduled in this run | `ACCOUNT_DELETION_ENABLED` and the RC migrations in production |
| More > Help & support | **Needs two switches.** With `SUPPORT_ENABLED=true` alone the row shows and the screen says "Couldn't load this". With `support_channel_controls.in_app_support` also on, it loads. No request was sent | both switches in production, or `SUPPORT_ENABLED` off so the row is hidden |
| More > Automatic Tracking | Opens the three-step Shortcut setup. The iCloud Shortcut link in the build resolves | a real iPhone to go further |
| Settings > App lock, Sign-in & security | Present (fingerprint, face or passcode lock; two-step verification) | nothing |
| Plans, paywall, prices | Not checked. In 1.0 since #455 | subscriptions switched on, and the demo Space allowed in the sandbox |

No screen above needs an administrator role or a per-user allowlist. Production switch
values were not read; step 3 of the owner's list confirms them.

One product issue found on the way: Import a statement only lists accounts that have a
financial source. The "MTN MoMo (Primary)" account every new user starts with has none,
so a self-registered user sees "No franc account yet". The seed script works around it
for the demo account. Fixed on 17 December by `20270318000000`.

## Sponsored offers

- Architecture matches the App Privacy answers and the policy: no view or tap tracking,
  links open with no user identifier, offers are not chosen from the user's records.
  `partner_offer_events` holds staff review actions only. Nothing to change.
- **The only approved offer in production is a loan advertisement** (resilience.co.rw).
  Its end date was 14 December, so nothing is served today. Do not extend it, and keep
  every credit offer off until review is over: the review notes say the app offers no
  loans, and a loan ad brings Apple's personal-loan rules into scope.
- Owner: confirm the age-rating answer on advertising says yes, since offers can appear.
- **20 December 2026:** anonymous offer counts were added, behind an owner switch that is OFF
  (`docs/partner-offer-counts.md`). The OFFERS note below stays true while it is off. For the first
  submission after counting is turned on, use this instead:

  > Some screens can show offers labelled as sponsored. We count, per offer and per day, how many times an offer was shown, opened and followed to the company's site. These are totals only, not linked to the person, account or device. Links carry no user identifier, offers are not chosen from anyone's records, and nothing is used for tracking.

## Demo account

Not created in production. Script and owner instructions:
[scripts/demo-account/README.md](../../scripts/demo-account/README.md). Tested end to
end on the RC schema: create, repeat run, sign in from the RC app, teardown.

Username: `contact+appreview@cybersafehills.com`. The owner enters the password in App
Store Connect. It is not in this repository.

## App Review information

Contact: Yves NIYOYO, `contact@cybersafehills.com`, and the phone number supplied on
15 December (kept out of Git). Sign-in required: yes.

Notes:

> OneLedger is a budgeting and record-keeping app. It does not hold funds, process payments, or offer loans, trading or investment services.
>
> SIGN IN
> Use the demo account in the sign-in fields. On the first screen, tap "I already have an account", then sign in with email and password. No code is needed. If iOS offers to save the password or the app offers a short guide, tap "Not now". The account holds invented sample data.
>
> WHERE THINGS ARE
> - Home, Transactions and Plan are tabs. Add a record with "Add" at the top of Transactions.
> - More > Categories and More > Goals.
> - More > Settings > Import a statement (CSV).
> - More > Settings > Privacy Policy, and Privacy choices.
> - More > Help & support.
>
> ACCOUNT DELETION
> More > Settings > Delete account (at the bottom), "Yes, continue to delete", then hold "Hold to schedule deletion". Deletion happens 30 days later and can be cancelled from the same screen until then.
>
> PAYMENTS
> The Pay button only prepares a USSD code for the user's own mobile operator. Any payment is completed by the user with the operator. The app never sends money and never asks for a mobile money PIN. The codes work only on Rwandan mobile networks; elsewhere they will not connect, and the code can be copied instead.
>
> APPLE SHORTCUT (optional)
> More > Automatic Tracking walks through adding the "OneLedger Capture" Shortcut, which sends the text of mobile money messages to the user's own OneLedger account. Receiving real messages needs a Rwandan MTN MoMo number. Everything else works without it.
>
> OFFERS
> Some screens can show offers labelled as sponsored. Views and taps are not recorded, links carry no user identifier, and nothing is used for tracking.
>
> HOME STYLE
> The app opens in the Classic style. Express, which opens on Pay, is optional in More > Settings > Appearance.
>
> SUBSCRIPTIONS
> More > Settings > Explore plans. Choose a plan and a period, then subscribe. The screen shows the price, period, automatic renewal, Restore Purchases, Terms and Privacy. Personal and VIP offer a free week to eligible Apple Accounts; Business has none. Our server applies the plan after it verifies the App Store transaction.

Enter the subscriptions note only once the server sells and the demo Space can use the sandbox. Re-read
every path on the final build. If `REFERRALS_ENABLED` is on during review, also add:

> INVITE FRIENDS
> More > Invite friends. A new customer can say who invited them, and both people then receive free days of a plan from us. It is a promotion, not a sale: the code is a friend's invitation, it cannot be bought, and it does not replace the subscriptions, which use In-App Purchase.

## Territories

Five countries: **Rwanda, Kenya, Uganda, Tanzania and the Democratic Republic of the
Congo**. Chosen by the owner and set in App Store Connect on 16 December 2026 (previously
145), verified after a reload. All five show "Available on App Release"; the other 170
show "Not Available".

Outside Rwanda, automatic recording and the USSD codes do not apply. Users there get
manual entry, budgets and goals.

## Before "Add for Review"

1. Merge the RC and this branch; deploy the web app (Plan fix, policy pages).
2. Confirm the RC migrations are in production and run one real account deletion on a
   throwaway account.
3. Create the production demo account and run the five checks in the README on the
   TestFlight build. For Help & support, turn `in_app_support` on in
   `support_channel_controls` (and have someone read the queue), or turn
   `SUPPORT_ENABLED` off and delete that line from the review notes.
4. Produce the signed build and select it. None has been uploaded.
5. Test a USSD code on a physical iPhone; iOS may refuse to dial `*` and `#`.
6. Replace the screenshots, remove the preview, enter the copy and notes above.
7. Keep credit offers off. Release option: Manual.
8. Decide on the marketing and support URLs: both pages show paid plan prices that
   cannot be bought in the app, and mention Android. They load today.
9. Accepted risk, unchanged: the seller is an individual (Guideline 3.2.1(viii)).

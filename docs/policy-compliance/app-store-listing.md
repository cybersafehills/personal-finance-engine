> **Superseded for copy, screenshots and App Review text (16 December 2026).** Use
> [ios-1.0-store-materials.md](ios-1.0-store-materials.md). Do not enter the older text
> from this file in App Store Connect.

# iOS 1.0 listing and review materials (draft)

Drafted 14 December 2026. Source read: branch `claude/oneledger-policy-compliance-207d84`
at `78474d2b` plus the contact, version and layout changes committed with this file.
No build has been uploaded to App Store Connect, so every product statement here is
provisional until the submission build is identified.

## State in App Store Connect (14 December 2026)

- Saved: promotional text, description, keywords, marketing URL, support URL,
  copyright, version 1.0.0.
- App Privacy: published with Emails or Text Messages added (13 data types).
- Availability: Rwanda, Kenya, Uganda, Tanzania and DR Congo, on app release.
  Burundi, South Sudan, Somalia and Ethiopia are not in Apple's list.
- Not saved: review notes, review contact, demo sign-in ("Sign-in required" is
  checked). Price, release option and accessibility are not set. Not submitted.

## Promotional text (170 max)

See where your money goes. Keep wallets, budgets and savings goals together, and record MTN MoMo messages automatically with an Apple Shortcut.

## Description (4,000 max)

OneLedger helps you keep a clear record of your money.

Add your mobile money, bank and cash accounts, record what you spend and receive, and see it all in one place.

RECORD YOUR MONEY
- Add transactions by hand
- Import past transactions from a CSV file
- Set up an Apple Shortcut to record MTN MoMo messages in RWF
- Organise transactions with categories and rules

PLAN AHEAD
- Set budgets and follow how much is left
- Create savings goals and track your progress
- Review reports on your income and spending

STAY IN CONTROL
- Hide balances with privacy mode
- Lock the app with Face ID or your passcode
- Turn on two-step verification for your account
- Read the privacy policy, export your data or ask to delete your account

GOOD TO KNOW
OneLedger is a record-keeping and budgeting tool. It is not a bank or a mobile money provider and it does not hold your money. Automatic recording currently covers MTN MoMo messages in RWF and needs a one-time Shortcut setup. You can use OneLedger with manual entries without it. An account is required.

## Keywords (100 max)

budget,expense,spending,tracker,money,savings,goals,finance,wallet,income,cash,ledger,RWF,Rwanda

## Other version fields

| Field | Value |
|---|---|
| Marketing URL | `https://www.oneledger.me` |
| Copyright | `2026 CyberSafeHills & Partners Ltd` |
| What's New | Not requested for a first version |
| Support URL | `https://www.oneledger.me/help` (contact details appear after the marketing deploy) |

## Review contact

Yves NIYOYO, `contact@cybersafehills.com`, phone number needed from the owner.
App Store Connect will not save the contact or the notes without it.

## App Review notes (not yet entered; finish once a build exists)

OneLedger is a budgeting and record-keeping app. It does not hold funds, process
payments or offer loans, trading or investment services.

Sign in: use the demo account in the sign-in fields. It is already email-verified
and has sample data. Two-step verification is off on it, so no code is needed. It
can be turned on under Settings, then Sign-in & security.

New accounts can also be created in the app with an email address; a code is sent
by email to confirm it.

Where to find things:
- Home, Transactions and Plan tabs: balances, records, budgets and goals
- Add button on Transactions: add a transaction by hand
- Settings > Import a statement: CSV import
- Settings > Privacy Policy / Privacy choices: shown inside the app (also "Read our
  Privacy Policy" on the sign-up screen)
- Settings > Delete account (also reached from Settings > Privacy)

Apple Shortcuts (optional): Automatic Tracking (from Home or More) walks through installing the
"OneLedger Capture" Shortcut and its Messages automation. The Shortcut sends the
text of MoMo messages to the user's own OneLedger account. It needs a Rwandan
MTN MoMo number to receive real messages, so it cannot be exercised without one.

Payments: the app only prepares a USSD code for the user's mobile operator. The
user completes any payment with the operator, on the phone's own screen. The app
never sends money and never asks for a mobile money PIN. These codes work only on
a Rwandan mobile network.

Subscriptions: none can be bought in this version and no prices are shown.

## Demo account setup (owner action)

Address chosen: `contact+appreview@cybersafehills.com`, so the confirmation code
reaches the contact mailbox. If the mail host rejects the `+` form, use
`contact@cybersafehills.com`. The account does not exist yet.

1. Create the account in the iPhone app (not on the website: until 1 January 2027
   web sign-ups are held behind the launch countdown and cannot sign in). Choose a
   password used nowhere else.
2. Confirm the email code. Leave two-step verification off.
3. Add two accounts (MTN MoMo in RWF, cash), about ten invented transactions, one
   budget and one goal.
4. Enter the email and password in App Review Information yourself.

## Screenshots

Seven portrait PNGs in [app-store-screenshots](app-store-screenshots/), 1206 x 2622, no
alpha channel, **not uploaded**: Home, Transactions, Plan, Goals, Insights, More, Send
money.

- Source: one Release simulator build (iPhone 18 Pro), version 1.0.0, pointed at a
  throwaway local database, not production.
- Data is invented (user "Aline Uwase", local only).
- Payee pictures in Quick transfer and Send money are drawn avatars and shop images
  chosen by the number or code. They do not depict the real payee.
- `01-home.png` shows Home once the introduction is done and Automatic Tracking is
  set up. The simulator cannot run the Shortcut, so the set-up record was written
  into the local database and the build carried a temporary patch (not committed)
  pointing at it. `06-more.png` shows the same "Receiving" state.
- Server feature switches were turned on locally. Before uploading, confirm each
  screen looks the same on the release build against production.
- `03-plan.png` shows "On track" above a pace forecast (about RWF 607,821) that is
  higher than the Essentials allocation (RWF 390,000). Check this wording or leave
  that image out.
- Apple's page marks the 6.1/6.3-inch class as required; its large-display rule is
  unclear. If App Store Connect asks for a large set, capture it on a Pro Max simulator.

## Subscriptions are not live

The plans shown on the website cannot be bought anywhere yet, and iOS 1.0 keeps
them hidden. Selling them on iOS needs Apple in-app purchase (Guideline 3.1.1):

- The billing engine is on unmerged PR #419; PR #435 is marked do not merge.
- The mobile app has no purchase library and `billingAvailable()` returns false.
- No in-app purchase products exist in App Store Connect.
- Apple server keys and root certificates are not configured.
- The IremboPay contract for web payments is unconfirmed.
- The Paid Apps agreement and banking must be complete.
- Another session reported `ENTITLEMENTS_ENABLED` already true in production;
  the owner should check that nobody is limited by a plan they cannot buy.

## Blockers

1. **No build.** Nothing in TestFlight and no local archive.
2. **Seller identity.** The account is an individual. Guidelines 3.2.1(viii) and
   5.1.1(ix) expect financial apps from the legal entity providing the service. The
   owner chose to release as an individual and transfer to the company later; review
   may still reject it.
3. **Account deletion.** The job passed a local test. It is not active in production
   until the migration, web deploy, execute flag and cron script are applied.
4. **iPhone dialling.** Apple's URL scheme reference says the Phone app does not dial
   `tel:` codes containing `*` or `#`. Payment utilities may do nothing on iPhone.
   Test on a device before submitting (Guideline 2.1).
5. **Policy text.** Not legally reviewed. The live web policy changes only when this
   branch is deployed. After editing the web text, run
   `node oneledger-mobile/scripts/legal-content.js`.
6. **Mailboxes.** `privacy@cybersafehills.com` is in use per the owner;
   `contact@cybersafehills.com` delivery is not confirmed.
7. **Review contact, demo account, price, release option** (see above). With the
   launch hold active, choose manual release.

## Other checks

- Encryption: the build bundles SQLCipher compiled to use Apple's CommonCrypto
  (`SQLCIPHER_CRYPTO_CC`), with `usesNonExemptEncryption: false`. Consistent; the
  account holder still answers for the declaration.
- Age rating: already set, 4+ in 172 countries or regions.
- Content rights: already answered. Categories: Productivity, then Finance.
- China mainland is not offered, which avoids its separate filings.
- Rules checked: App Review Guidelines (page dated 16 October 2026).

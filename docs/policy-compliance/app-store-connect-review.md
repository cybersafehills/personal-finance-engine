# App Store Connect: App Privacy review sheet

App: OneLedger: Financial Companion, Apple ID 6846672560, bundle
`me.oneledger.app`. Prepared 14 December 2026 from source at `99d18c22` plus
this branch. **Nothing has been entered or published in App Store Connect**, and
this audit did not open the record.

Caveat that applies to every row: no iOS build artifact was examined. Confirm
the submitted build matches this source before publishing the answers.

Apple's test for "collected" is that data leaves the device and stays readable
for longer than needed to serve the request. No third-party analytics or
advertising SDK is in the app, and the crash SDK added on 26 December 2026 is off
until a build sets its address (`docs/error-reports.md`), and no data is linked with third-party
data for advertising or sent to a data broker, so **every row is "not used for
tracking"**.

## The 11 existing types

| Type | Collected | Purpose | Linked | Tracking | Evidence | Caveat or open question |
|---|---|---|---|---|---|---|
| Name | Yes | App Functionality | Yes | No | Profile `display_name`; recipient and requester names | |
| Email Address | Yes | App Functionality | Yes | No | Supabase Auth sign-up, codes, report emails | Add Developer's Advertising or Marketing only if account emails are used for marketing. Owner to confirm |
| Phone Number | Yes | App Functionality | Yes | No | Recipient numbers in `trusted_recipients`, `payment_intents`, `payment_requests` | |
| Other Financial Info | Yes | App Functionality | Yes | No | Transactions, balances, budgets, goals, fees | |
| Contacts | Yes | App Functionality | Yes | No | One picked contact's name and number can be saved to the account. The address book is never uploaded | Conservative reading: Apple lists "social graph". Saved people qualify |
| Photos or Videos | Yes | App Functionality | Yes | No | Profile photo upload (`profile-avatars`). Scan and poster images stay on the device | |
| Customer Support | **Owner decision: possible removal.** No collection found in the app | n/a | n/a | No | No in-app support form or chat found. Service suggestions are free text (declare as Other User Content if kept) | If support is by email only, outside the app, it is not collected by the app |
| User ID | Yes | App Functionality | Yes | No | Supabase user id | Already saved in the draft; matches |
| Device ID | Yes | App Functionality | Yes | No | Expo push token; capture device pairing credential | No advertising identifier |
| Purchase History | Yes | App Functionality, Analytics | Yes | No | Transaction history records the user's purchases, and App Store subscription records are kept. With usage sharing on, that a trial or subscription started, and its plan, is counted | Analytics added for Build 6 (558). Not yet changed in App Store Connect |
| Product Interaction | Yes | App Functionality (add Analytics if growth telemetry is enabled) | Yes | No | Notification read state, `service_recent_usage`; `growth_events` behind consent | Growth onboarding is off in the `production` profile of `eas.json`; EAS environment variables could override. **Verify** |

## Recommended additions (owner to approve; the category list was not changed)

| Type | Why | Purpose | Linked |
|---|---|---|---|
| Emails or Text Messages | The iPhone Shortcut the app sets up sends message text to OneLedger, which stores it in full | App Functionality | Yes |
| Payment Info | Recipient bank account numbers typed or picked in the app are stored | App Functionality | Yes |
| Other User Content | Notes on transactions and service suggestions are free text that is stored. Statement CSVs are parsed on the phone; their rows count as Other Financial Info | App Functionality | Yes |

"Other Financial Info" and "Payment Info" stay distinct: amounts and history are
the former; account numbers are the latter. OneLedger receives no card numbers
and no billing credentials.

## Gender, build 4 (approved by the owner, 21 December 2026)

The owner approved these answers. Nothing has been entered or published yet.
Publish before submitting build 4.

| Question | Answer |
|---|---|
| Data type | **Other Data > Other Data Types** |
| Collected | Yes. Optional in the app, but stored with the account, so Apple's optional-disclosure exception does not apply |
| Purposes | App Functionality and Product Personalization |
| Linked to the user | Yes |
| Used for tracking | No |

Apple names no gender type, and its "Sensitive Info" list (race or ethnicity,
sexual orientation, pregnancy, disability, beliefs, union membership, politics,
genetics, biometrics) does not include it. "Other Data Types" covers anything not
named. Checked at developer.apple.com/app-store/app-privacy-details on
21 December 2026.

Sticker skin tone is part of the chosen avatar id, is used only to draw it, and
is **not** declared as Sensitive Info. It must not be used to infer anything
about a person.

## Not recommended

| Type | Reason |
|---|---|
| Advertising Data | Partner offers are shown, but no view or tap is recorded **while the counting switch is OFF**. Before it is turned on, add Advertising Data as Not linked, not tracking (see `docs/partner-offer-counts.md`) |
| Crash Data, Performance Data, Other Diagnostic Data | None in builds 4 and 5. Add Crash Data (App Functionality, not linked, not tracking) with the first build that has `EXPO_PUBLIC_SENTRY_DSN` set: `docs/error-reports.md` |
| Location, Health, Browsing History, Search History, Sensitive Info | Not collected |

## URLs

- Privacy Policy URL: `https://app.oneledger.me/legal/privacy` (live, unchanged).
- User Privacy Choices URL: blank today. Propose
  `https://app.oneledger.me/legal/privacy-choices`, **only after this branch is
  deployed** (the route does not exist in production yet).

## Review risks to clear before submission

1. Account deletion must work end to end (register D1). Apple 5.1.1(v).
2. Plans and prices are hidden until billing works (D11); confirm on the build.
3. Terms of Use link once subscriptions are offered (D6).
4. Reviewer notes should explain the Shortcuts setup and provide a demo
   account with sample data.
5. Apple 3.2.1(viii) asks that money-management apps be submitted by the
   institution providing the service: the developer account was recorded as an
   **Individual** account, while the operator is a company. Check the account
   type and seller name, and get a legal view.

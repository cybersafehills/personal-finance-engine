# App Privacy

App Store Connect > App Privacy. On 22 December, 13 types were published, all linked to the
person, none for tracking.

## Changes to make

1. **Add Analytics to Product Interaction.** Usage Data > Product Interaction > Edit: tick
   **App Functionality** and **Analytics**. Linked: yes. Tracking: no.
2. **Add Other Data Types.** Other Data > Other Data Types: tick **App Functionality** and
   **Product Personalization**. Linked: yes. Tracking: no. This is the optional gender answer.
3. **Read back Other Financial Info.** The app's manifest gives it App Functionality **and
   Product Personalization**. The audit did not record its published purposes. If the second
   is missing, tick it.
4. Publish when Build 4 is attached, reload, and compare all 14 rows below.

## The four sources side by side

Manifest means `oneledger-mobile/app.json`. Policy means the live page dated 21 December 2026.
F = App Functionality, P = Product Personalization, A = Analytics. Every row is linked and
not used for tracking.

| Type | Manifest | What the app does | Policy says | Published | Action |
|---|---|---|---|---|---|
| Name | F | Profile name; names of people paid | Account; Payment details | Yes | Keep |
| Email Address | F | Sign-in | Account | Yes | Keep |
| Phone Number | F | Optional own number; recipients' numbers | Mobile number; Payment details | Yes | Keep |
| Payment Info | F | Recipient bank account numbers. No card numbers | Payment details | Yes | Keep |
| Other Financial Info | F, P | Wallets, transactions, budgets, goals | Financial records | Yes | Read back P |
| Contacts | F | One person picked and saved. The address book is not uploaded | Contacts | Yes | Keep |
| Emails or Text Messages | F | MoMo message text from the Shortcut | Messages | Yes | Keep |
| Photos or Videos | F | Profile photo | Photos | Yes | Keep |
| Customer Support | F | Support requests | Support and waitlist | Yes | Keep |
| User ID | F | Account id | Account | Yes | Keep |
| Device ID | F | Alert token; pairing credential | Devices | Yes | Keep |
| Purchase History | F, A (A from Build 6) | Subscription records; that a trial or subscription started and its plan, if the person agrees | App Store subscriptions; Usage sharing | **F only** | **Add A with Build 6** |
| Product Interaction | F, A | Setup and plan screens seen, if the person agrees | Use of the service; Usage sharing | **F only** | **Add A** |
| Other Data Types | F, P | Optional gender, for the avatar and stickers | Gender (optional) | **No** | **Add** |

The audit gave the count of published types and the two gaps. The 13 names come from the
manifest and the team's ledger, so tick them off one by one on the page.

## Owner decision: Other User Content

People can type a note on a transaction, and upload a bill where bills are switched on. Both
are stored. Apple has a type for this, **User Content > Other User Content**, and neither the
manifest nor the published answers name it. My recommendation is to add it: App
Functionality, linked, no tracking. The manifest should then get the same row in the next
build.

## Do not add

| Type | Why |
|---|---|
| Advertising Data | Offers record no views or taps while counting is off. Add it **before** counting is ever switched on |
| Crash or Performance Data | No crash or diagnostics service is in builds 4 and 5. A build with `EXPO_PUBLIC_SENTRY_DSN` set needs **Crash Data**: App Functionality, not linked, no tracking (`docs/error-reports.md`) |
| Location, Health, Browsing, Search History | Not collected |
| Sensitive Info | Apple's list does not include gender |

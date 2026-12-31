# Google Play setup for OneLedger

Checked 29 December 2026. Nothing has been created, accepted or paid. Company numbers and
addresses stay out of this file: the repository is public.

**Use the company's Google account for everything here**, not a personal one. It also owns the Firebase
project `oneledgercompanion`, which already has the Android app `me.oneledger.companion`.
Check the address shown on the page before any step: the account that signs up owns the developer account for good.

## Account type: an organization

- Google requires an organization account for
  ["financial products and services"](https://support.google.com/googleplay/android-developer/answer/10788890?hl=en).
  A money tracker is not named there, but OneLedger also helps people pay, so a personal account is a risk.
- A new personal account must first run a
  [closed test with 12 testers for 14 days](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en).
  That page names personal accounts only.

## Have ready before the sign-up

Source: [required information](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en).

- [ ] The company's D-U-N-S number. Google may not find a new one for some days.
- [ ] Legal name and address **exactly as Dun & Bradstreet holds them**.
- [ ] Company website, and a company phone number that can receive a code.
- [ ] A public developer email and phone. Both are shown on Google Play. Google asks for a company
      address here, not a personal or generic one.
- [ ] A government ID for the contact person, and company documents if Google asks.
- [ ] A Visa, Mastercard or American Express card, not prepaid. The fee is
      [US$25, once](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en),
      and is not refunded if the identity details are wrong.

## Order of work

| # | Step | Who |
|---|---|---|
| 1 | Open Play Console sign-up, check the account, choose "An organization" | Claude, on the day |
| 2 | Company details | Claude fills in what the owner has confirmed |
| 3 | Developer agreement, codes, ID and card | Owner |
| 4 | Wait for Google to verify the company | Google |
| 5 | Create the app: OneLedger, app, free | Claude, after a yes |
| 6 | App content: Data safety, financial features, notification access, content rating, 18+ | Claude, from `policy-compliance/google-play-and-web.md` |
| 7 | Upload the store build to **Internal testing**, up to 100 testers | Claude, after a yes |

## Still missing for the store page

- Feature graphic, 1024 x 500.
- Phone screenshots from the new Android build.
- A short video of notification access being turned on.
- A decision on plans: Android has no way to buy one yet.

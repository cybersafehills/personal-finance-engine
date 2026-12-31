# Privacy Policy changes for Android

**Wording approved by the owner and applied to the code, 31 December 2026. Not live.** It is not
legal advice. Google requires the policy to match the [Data safety answers](../../../oneledger-mobile/store/google-play/forms.md).

New words are in **bold** in the "New" column. Everything not listed stays as it is, including the minimum age of 16.

## Privacy Policy

| # | Section and entry | Now | New | Why |
|---|---|---|---|---|
| 1 | Information we collect > Messages | "the full text of mobile-money and similar transaction messages sent to OneLedger..." | "the full text of mobile-money, **bank, electricity-token** and similar transaction messages sent to OneLedger..." | Says plainly what kinds are read |
| 2 | Information we collect > Devices | "pairing credentials and, if you turn on alerts, a push token and your phone's platform." | "pairing credentials, **your phone's model when you connect an Android phone for Automatic Tracking** and, if you turn on alerts, a push token and your phone's platform." | The Android app sends the model when it connects |
| 3 | Information we collect > Use of the service | "...referrals and suggestions you send us, and technical logs..." | "...referrals and suggestions you send us, **the words you search for in your transactions, which are sent to our servers to find them and may remain in technical logs,** and technical logs..." | Search runs on our server |
| 4 | Information we collect | (nothing) | See "New entry" below | Google's libraries send technical data by themselves |
| 5 | Phone permissions > Camera | "Posters are read on your phone and the photo is deleted afterwards." | "**Codes and** posters are read on your phone, and the photo **of a poster** is deleted afterwards. **On Android this uses Google's scanning software, described under Google software on Android.**" | Links the camera to entry 4 |
| 6 | Phone permissions > Photos | "only the picture you choose as your profile photo is uploaded." | "only the pictures you choose are uploaded: **your profile photo and, where bills are available, a picture or file of a bill.**" | **Wrong today**: bills can be uploaded where that feature is on |
| 7 | Phone permissions > Android notification access | "Only messages that match a known financial provider are sent to your account, with the time, the sending app and the app version. Others are discarded on the phone. You can turn access off in Android settings." | See "Notification access" below | **Wrong today**: the name of the sending app is not sent. The rest needs to be clearer |
| 8 | Who can see your information > Service providers | "Expo, Apple and Google (alerts)" | "Expo, Apple and Google (alerts **and, on Android, reading codes and posters**)" | Matches entry 4 |
| 9 | Cookies and storage | "We do not use advertising cookies or third-party analytics." | "We do not use advertising cookies, **and we do not use another company's analytics service to follow what you do in OneLedger. Google software on Android, described above, sends Google limited technical data.**" | "No third-party analytics" is too broad: Google calls part of its data "usage analytics" |
| 10 | Cookies and storage | (nothing) | "**On Android, a money message waiting to be sent stays in the app's private storage on your phone until it is sent.**" | The policy speaks of an encrypted copy; this queue is not encrypted |
| 11 | Top of the page | "Last updated: 26 December 2026" | The day it goes live | |

**New entry (4), after Error reports:**

> **Google software on Android:** the Android app includes Google software that delivers alerts and reads codes and
> posters. It sends Google technical data, such as an identifier for this installation of the app, your phone's model
> and software version, the app version, how fast scanning worked and any error codes. Google uses it to deliver
> alerts and to check and improve its software. This technical data does not
> include your financial records. The text of an alert also passes through Google, as described under Alerts.

**Notification access (7):**

> **Android notification access:** if you turn it on, the app checks the notifications that appear on your phone, from
> any app. It looks for money messages: mobile money, bank alerts and electricity tokens. The whole text of those
> messages is sent to your account, with the time and the app version. The text can include names, phone numbers and
> your balance. Other notifications are discarded on the phone. The app does not read your SMS inbox. To stop it,
> disconnect your phone in the app or turn access off in Android settings. Newer versions of the app also stop when you sign out.

## Privacy choices page

Add after "Get a copy of your data":

> **Delete some of your data**
> To have particular records deleted without closing your account, write to privacy@cybersafehills.com from the email
> address on the account and tell us which ones. Removing a transaction in the app takes it out of your balance and
> reports, but keeps it on record so that you can put it back.

Then the Data safety form can answer **Yes** to deleting some data. It is a promise: someone must do it by hand within
the 30 days the page already gives.

## Before it goes live

- [x] The owner approved the wording, 31 December 2026.
- [ ] A lawyer's reading is advisable for entries 4, 9 and the deletion promise.
- [x] Applied to `web/components/legal/PrivacyPolicy.tsx` and `web/app/legal/privacy-choices/page.tsx`, and copied into the app with
      `oneledger-mobile/scripts/legal-content.js`.
- [ ] On the day it goes live, set "Last updated" on both pages to that day and run the script again.
- [ ] The sign-out sentence is true once [PR 573](https://github.com/cybersafehills/personal-finance-engine/pull/573) is
      in a released build. "Newer versions" is correct for people still on Build 15.
- [ ] Publish the website before the app is sent to Google. The app's own copy changes only with a new build.

## Not certain

- Google's published list covers its barcode scanner and alerts, not its text reader for posters. Entry 4 treats all three alike.
- Google also uses this data to improve its own software, so a lawyer should confirm that calling it a service provider (row 8) is right.
- That search words stay in technical logs was not seen in the logs. "May" is deliberate: they travel in the request's address.
- The Terms, not this policy, say plans are "sold only in the iPhone and iPad app". That needs its own decision.

Facts checked in: `CaptureWire.kt`, `OneLedgerCaptureModule.kt`, `ProviderMatchers.kt`, `features/transactions/queries.ts`,
`bills.tsx`, Google's [ML Kit](https://developers.google.com/ml-kit/android-data-disclosure) and
[Firebase](https://firebase.google.com/docs/android/play-data-disclosure) pages.

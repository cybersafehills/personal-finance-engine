# Google Play forms: approved answers

**Approved by the owner on 31 December 2026, with the four choices below. Nothing has been entered on Google Play.**
Checked against Build 15's code and package, the live switches, and Google's pages read the same day. The forms open
only after Google verifies the account, so match each question to its wording on the page before saving.

## Owner decisions

| # | Decision | Chosen | Why |
|---|---|---|---|
| 1 | Does the app contain ads? | **Yes** | The partner offer spaces are switched on in the live service. Both offers are paused today, but an approved one would appear without an app update. Answer No only if offers stay off on Android |
| 2 | Age group | **18 and over only**, without "Restrict Minor Access" | OneLedger is made for adults, and adding 16-17 may bring in Google's rules for children in some countries. The line about age 16 was taken out of the store text in both languages. The policy's minimum of 16 stays |
| 3 | Financial features | **Other** only | Google has no choice for a money record book. "Mobile payments and digital wallets" would suggest that OneLedger holds or moves money |
| 4 | Reviewer account | **A separate one for Google**, in a Space where staff have given a plan | Google must be able to reach paid features, and nothing can be bought on Android. Apple's account stays on Free on purpose |

## Must be true before sending

- [ ] [PR 573](https://github.com/cybersafehills/personal-finance-engine/pull/573) is in the build sent to Google. Build 15 still says "MoMo" only when it also reads
      Airtel Money, bank and electricity messages, and it keeps reading after sign-out. The notes describe the fixed version.
- [ ] The build has worked on a real Android phone, including Automatic Tracking and the dialer.
- [ ] The reviewer account has been made and tried. The script works again; the steps are in
      [scripts/demo-account](../../../scripts/demo-account/README.md#google-play).
- [ ] `EXPO_PUBLIC_SENTRY_DSN` is still unset for that build. If it is set, add **Crash logs**.
- [ ] The live switches are read again: offers, offer counting, bills, credits, lender summary, AI assessment.
      If offer counting is ever switched on, review App interactions and add Advertising or marketing.
- [ ] The matching Privacy Policy and privacy choices page are live; Google requires it. The wording was approved on
      31 December 2026 and is in the code, but not published. See
      [the changes](../../../docs/policy-compliance/drafts/android-privacy.md).
- [ ] Permissions and libraries are read again from the store build itself. These answers come from the Build 15 test file.
- [ ] The new Terms are in the store build. The owner chose neutral words on 31 December 2026: some versions of the app do
      not sell plans. Google lets an app that sells nothing say in plain words, with no link, where things are sold
      ([its help page](https://support.google.com/googleplay/android-developer/answer/10281818)), so the older sentence
      looked allowed too. An earlier version of this note said the page did not cover that; it does.

## 1. Data safety

| Question | Answer |
|---|---|
| Does the app collect or share the listed data? | **Yes** |
| Is all of it encrypted in transit? | **Yes** (HTTPS only) |
| Can people create an account in the app? | **Yes**, with an email address and password |
| Account deletion address | `https://app.oneledger.me/legal/privacy-choices` |
| Can people ask to delete some data without deleting the account? | **Yes**, with the same address, once the updated page is live. Until then the answer is No |
| Independent security review | **No** |

**Shared: No for every type.** Companies that process data for us are not "sharing" under Google's rules, nor is
something the person chooses to send, such as inviting someone to a Space. Offers send nothing about the person.
Answer **No** to "processed ephemerally" for every type, search words included: they may remain in technical logs.

| Google's type | What it is in OneLedger | Required or optional | Purposes |
|---|---|---|---|
| Personal info > Name | First name at setup; names of people paid | **Required** | App functionality, Account management |
| Personal info > Email address | Sign-in | **Required** | App functionality, Account management, Developer communications |
| Personal info > User IDs | Account number | **Required** | App functionality, Account management |
| Personal info > Phone number | Own number, people's numbers | Optional | App functionality, Fraud prevention, security and compliance |
| Personal info > Other info | Gender, for the picture and stickers | Optional | App functionality, Personalization |
| Financial info > User payment info | Account and wallet numbers. Never card numbers or PINs | Optional | App functionality |
| Financial info > Purchase history | Payments people record. No store purchases on Android | **Required** | App functionality |
| Financial info > Other financial info | Balances, income, budgets, goals | **Required** | App functionality |
| Messages > SMS or MMS | Text of recognised money messages, read from notifications | Optional | App functionality |
| Messages > Other in-app messages | The same text when it comes from another app, such as a bank's own app: any app's notification can match | Optional | App functionality |
| Photos and videos > Photos | Profile photo; a photo of a bill | Optional | App functionality |
| Files and docs | A bill uploaded as a file, with its name | Optional | App functionality |
| Contacts | The one person picked. Never the whole address book | Optional | App functionality |
| App activity > App interactions | Services used, notifications read; setup and plan screens only if the person agrees | **Required** | App functionality, Analytics |
| App activity > In-app search history | Words searched in Transactions go to our server | Optional | App functionality |
| App activity > Other user-generated content | Notes on transactions, support messages | Optional | App functionality |
| App activity > Other actions | Setup answers, such as what OneLedger is for | **Required** | App functionality, Personalization |
| App info and performance > Diagnostics | Google's scanner library sends phone model, speed and error codes to Google | **Required** | Analytics |
| Device or other IDs | Alert address, the phone's tracking key, install numbers from Google's libraries | **Required** | App functionality, Analytics |

**Do not tick:** location, address, race, beliefs, sexual orientation, credit score, health, fitness, emails,
videos, audio, calendar, installed apps, web browsing, crash logs, other app performance data.

"Required" follows Google's strict rule: choose it if anyone cannot avoid it, or if the main feature needs it.

Changed from the earlier draft in `docs/policy-compliance/google-play-and-web.md`:

- Name is required, not optional: setup does not continue without a first name.
- App interactions and device IDs are required: nobody can turn all of them off.
- Added: other in-app messages, files, search history, user content, other actions, diagnostics.
- Not certain: Google's list of what its scanner collects does not cover the text reader used for merchant posters. It is
  treated like the barcode scanner here.

## 2. Financial features

Tick **Other** (under support services) and nothing else. If there is a box to explain:

> OneLedger is a record book for personal and small-business money. People add or import their own transactions. For supported services in Rwanda it can prepare a mobile money provider's own USSD code and open it in the phone's dialer; the person makes the call and enters the PIN with the provider. OneLedger does not hold, receive or move money, and offers no loans, credit, insurance, investments or personalized financial advice.

Lender summary and AI assessment are off in the live service. Check this form again before either is switched on.

## 3. Content rating

Certificate email: contact@cybersafehills.com. Category: the one for **all other app types** (not a game, not social).
Google does not publish the questions, so these are answers by subject.

| Subject | Answer |
|---|---|
| Violence, fear, sexual content, bad language, drugs, alcohol, tobacco, gambling | **No** |
| People can interact or share content with each other | **Yes**: only people invited to the same Space, who can see its records and notes |
| Shares the person's location with others | **No** |
| Gives personal information to third parties | **No** |
| Digital purchases in the app | **No** on Android: plans and credit packs are sold only through Apple |
| Web browser, search engine, news or educational product | **No** |
| Shared content is the main content of the app | **No**: records are mostly the person's own |
| Block people or content; report people or content; chat moderation | **No**: the app has none of these and no chat. A Space owner can remove a member |
| Sharing can be limited to invited people | **Yes**: a Space is by invitation only |
| Content that is not in the download (online content) | **Yes**: partner offers, tips and AI Insights come from the server |
| Cash rewards, gift cards, crypto or transferable assets | **No**: invite rewards are plan days or credits, never cash |

The last five were added on 2027-01-01, when Google's questions were first seen.

## 4. Audience, ads and the other forms

| Form | Answer |
|---|---|
| Target age | **18 and over** (decision 2) |
| Could the store page appeal to children without meaning to? | **No**. The banner has a drawn character, so Google may look twice. It is reading a receipt, and the page is about money |
| Contains ads | **Yes** (decision 1) |
| Privacy policy | `https://app.oneledger.me/legal/privacy` |
| Uses an advertising ID | **No**. Build 15 does not have the permission |
| Government app | **No**. The government payments screen says OneLedger is independent of the Government of Rwanda and Irembo |
| News app; health features | **No** |
| Sensitive permission form | None expected: no SMS, call log, location or all-files permission. Contacts and notification access are explained to the reviewer |

## 5. Sign-in details for the reviewer

Choose **All or some functionality is restricted**, add one set, and paste [review-notes-short.txt](review-notes-short.txt) into "Any other information required to access your app": Google allows 500 characters there. [review-notes.txt](review-notes.txt) is the full version, for anywhere with more room.
Lines in [BRACKETS] are not true yet: confirm each one, then remove its brackets. Nothing may be pasted while one is left.

| Field | Value |
|---|---|
| Name | OneLedger reviewer account |
| Username | The reviewer account's email address, filled in on the day |
| Password | Typed by the owner straight into Play Console. **Never write it here** |

The account needs invented records, two-step verification off, a Space with a plan given by staff, and a password that
does not expire. Its setup must already be finished, so the reviewer lands on Home. Sign in with it once on a clean phone first,
and from outside Rwanda if possible. New sign-ups are held until launch, so the reviewer cannot rely on making an account.

A short video of Automatic Tracking on a real phone should go with it: the reviewer cannot receive a Rwandan money message.
If the page has no place for a video, add a link to the notes.

## Google's pages used

Data safety [10787469](https://support.google.com/googleplay/android-developer/answer/10787469) ·
Account deletion [13327111](https://support.google.com/googleplay/android-developer/answer/13327111) ·
Financial features [13849271](https://support.google.com/googleplay/android-developer/answer/13849271) ·
Content rating [9859655](https://support.google.com/googleplay/android-developer/answer/9859655) ·
Audience [9867159](https://support.google.com/googleplay/android-developer/answer/9867159) ·
App content and ads [9859455](https://support.google.com/googleplay/android-developer/answer/9859455) ·
Sign-in details [15748846](https://support.google.com/googleplay/android-developer/answer/15748846) ·
User data [10144311](https://support.google.com/googleplay/android-developer/answer/10144311) ·
Google's scanner [ML Kit](https://developers.google.com/ml-kit/android-data-disclosure) ·
Alerts [Firebase](https://firebase.google.com/docs/android/play-data-disclosure)

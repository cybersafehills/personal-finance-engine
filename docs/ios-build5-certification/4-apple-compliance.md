# 4. Apple rules and submission

[Apple's guidelines](https://developer.apple.com/app-store/review/guidelines/) (updated by Apple on 16 October 2026) and [upcoming requirements](https://developer.apple.com/news/upcoming-requirements/) were read on 25 December 2026. App Store Connect was read the same day.

**Risk if submitted today: CRITICAL.** The reviewer cannot sign in and the attached build has expired. After every step in report 6 passes: **MODERATE**, mainly because a person sells a money app.

| Rule | State | Status |
|---|---|---|
| 2.1(a) Final build, working sign-in | Build 2 expired; sign-in empty; placeholder in the notes | FAILED |
| 2.1(b) Purchases ready for review | No review pictures | FAILED |
| 2.3, 2.3.3 Honest listing and pictures | Text new; pictures and video old | FAILED |
| 2.5.16 Widgets fit the app | Built; not tried on an iPhone | NOT VERIFIED |
| 3.1.1, 3.1.2 Subscriptions | Price, period, renewal, restore and terms shown; not tried on Build 5 | PARTLY VERIFIED |
| 3.2.1(viii) Money apps come from the institution, with licences | A person sells it; the notes explain. OneLedger holds and moves no money | OWNER DECISION |
| 4.5.4 Alerts optional, no sensitive content | Asked only after a tap; not tried on Build 5 | PARTLY VERIFIED |
| 5.1.1(i) Privacy policy | Live; also the choices page | VERIFIED |
| 5.1.1(v) Delete the account in the app | Built; never done for real | PARTLY VERIFIED |
| 5.1.1(ix) Sensitive fields: a company should submit | As 3.2.1(viii) | OWNER DECISION |
| 5.1.2(i) Permission before sharing with outside AI | Asked for bills and AI Insights in Build 5 | FIXED IN SOURCE |
| App Privacy label | Three gaps | FAILED |
| Build tools | Xcode 27.1; Apple needs Xcode 26 or later | VERIFIED on Build 4 |

## App Store Connect, read 25 December

| Page | Found | Needed |
|---|---|---|
| Version | 1.0.0, Prepare for Submission, expired Build 2 | Build 5 |
| Description, promotional text, keywords | New English text | KEEP. Read the French |
| Name, subtitle | OneLedger: Financial Companion; Track, Organize & Manage Money | KEEP |
| Support, marketing, privacy addresses | All open | KEEP |
| Categories | Finance, then Productivity | Owner confirms |
| Age | 16+ | KEEP |
| Ten pictures | Nine retaken and uploaded 25 December, video removed. The owner kept the mascot poster first: a drawn poster, not the app in use | DONE, with a 2.3.3 risk on the poster |
| Video | Old design | REMOVE |
| Subscription pictures | None | CREATE six |
| Subscriptions | Six, all for sale. The two weekly ones were deleted on 25 December, about 17:20 Kigali, on the owner's yes | Submit all six |
| Personal Monthly | One country; English and French text; one seat; note entered; no picture | Picture |
| Grace period, Streamlined Purchasing | Not set; on | 16 days; off |
| App country | One | KEEP Rwanda |
| App Privacy | 13 types | Add Other Data Types, Other User Content, and Analytics for Product Interaction |
| Review notes | Entered, with a placeholder | UPDATE |
| Sign-in fields | Empty | Fill |
| Agreements | Free and Paid Apps active | KEEP |
| Release | Manual | KEEP |

The six prices, the free week and the French text were read by the Build 4 session on 24 December, not again.

**One slip while reading:** a drag moved the picture "See all your money in one place" from second to last place, and the site saved it. It was put back at once, and a reload showed all ten in the original order. Nothing else was changed.

## Findings

Open or waiting: P0 0, P1 7 (one is fixed in source and waits for Build 5), P2 14, P3 11. B4-22 is closed: the notes now describe Invite friends.

| ID | Severity | Finding | Evidence | How to see it | Effect on people | Apple | What closes it | Status | New build |
|---|---|---|---|---|---|---|---|---|---|
| B4-02 | P1 | Reviewer cannot sign in | ASC, 25 Dec: both sign-in fields empty | Open version 1.0.0, Sign-In Information | None | 2.1(a) rejection | Create the reviewer account and enter it | Closed 26 Dec: account live, both fields saved, MT-03 passed on the owner's report | No |
| B4-03 | P1 | Expired Build 2 is attached | ASC, 25 Dec | Open version 1.0.0, Build | None | 2.1(a) rejection | Attach the final build | Open | Yes |
| B4-04 | P1 | Subscriptions have no review pictures | ASC, 25 Dec: Prepare for Submission | Open any product | Nobody can buy | 2.1(b) | One picture each, from Build 5; attach six | Open | No |
| B4-05 | P1 | No iPhone evidence | No filled test sheet | Not applicable | Unknown faults | 2.1(a) | Run the Build 5 tests | Open | Yes |
| B4-06 | P1 | Old pictures and video | ASC, 25 Dec: old green design, "All-in-one MoMo & wallet companion" | Open App Previews and Screenshots | Wrong expectations | 2.3, 2.3.3 | New pictures; remove the video | Open | No |
| B4-07 | P1 | App Privacy is short of three entries | App: 15 types. Apple: 13. Missing Other Data Types and Other User Content; Product Interaction lacks Analytics | Compare the page with the app's manifest | Wrong label | 5.1.1, 5.1.2 | Add the three and publish | Open | No |
| B4-29 | P1 | AI Insights did not ask first | Source of Build 4 and of #545 | Build 4: Settings > Report schedule | Build 4 cannot turn it on; the server refuses | 5.1.2(i) | Build 5, then test N-08 | It asks first on Build 5 (owner's screenshot, 25 Dec), but N-08 failed: the switch was not kept. Fixed in source, needs a new build | Yes |
| B5-01 | P2 | A placeholder is in the live review notes, and the message text is out of date | ASC, 25 Dec: "[CONFIRM ON THE SUBMITTED BUILD: TEST N-08]". Airtel Money and banks are not mentioned | Read the notes | None | 2.1(a) | Rewrite after the tests | Open | No |
| B5-02 | P2 | Three plans or four | The new assignment repeats the three-plan text of the Build 4 assignment. The owner chose four on 23 Dec, after that text; app, server and App Store have four | Compare | Wrong products sold | 2.1(b) | Keep four unless the owner says otherwise | Owner decision | Only if three |
| B5-03 | P2 | New message reading has little live proof | 21 of 21 MTN messages read since #546. No Airtel, bank or unsure message yet | Not applicable | Payments missed or asked about | 2.3.1 | N-10 and N-12, or do not advertise it | Open | Maybe |
| B5-04 | P2 | 63 stored messages were never read | Live count for 17 to 24 Dec: 239 read, 63 waiting | Live count | Some payments may be missing from records | None | Count which are payments, then decide on reading them again | Open | No |
| B4-11 | P2 | A person, not the company, sells a money app | ASC account type | Not applicable | None | 3.2.1(viii), 5.1.1(ix) | Legal advice; the notes already explain it | Owner decision | No |
| B4-13 | P2 | Account deletion never done for real | 0 live requests | Live count | Unknown | 5.1.1(v) | MT-23 on a throwaway account | Open | No |
| B4-14 | P2 | Older console dial-code functions skip the second sign-in step | 24 Dec record | Source | Staff could change a code | None | Database update | Open | No |
| B4-15 | P2 | Water codes with {meter} always fail safely | 24 Dec record | Source | Bill cannot be paid | None | Do not publish such a code | Open | No |
| B4-16 | P2 | A dial number may hold letters | 24 Dec record | Source | Wrong dial | None | Digits only when publishing | Open | No |
| B4-17 | P2 | Grace period not set; Streamlined Purchasing on | ASC, 25 Dec | Subscriptions page | A purchase outside the app may give no plan | 3.1.1 | Change both | Open | No |
| B4-18 | P2 | Glass bars cannot be switched off remotely | 24 Dec record | Source | A drawing fault needs a new build | None | N-03 | Open | Maybe |
| B4-19 | P2 | Text stops growing at 125% | 24 Dec record | Source | Hard to read for some | None | After 1.0 | Post-1.0 | Yes |
| B4-20 | P2 | No crash alerts; restore from backup never proven | No evidence found | Not applicable | Slow recovery | None | Rehearse a restore | Open | No |
| B4-21 | P2 | Encryption answer not confirmed | App says exempt | app.json | None | Export rules | Owner confirms | Owner decision | No |
| B5-05 | P3 | No signal for over an hour: Plan says "Please sign in again" | Simulator, 25 Dec; `api/bearer.ts` treats an expired session as signed out | N-13 | Confusing. Records stay on the phone | None | Say offline instead | Post-1.0 | Yes |
| B5-06 | P3 | Check-message shows the amount in the message even when amounts are hidden | Source of `check-message.tsx` | Hide amounts, open a check | Less private | None | Hide it too | Post-1.0 | Yes |
| B5-07 | P3 | 8 Safari website tests fail | GitHub, run 51672870445 | Read the job | Unknown for Safari website users | None | Repair, then make the step block | Post-1.0 | No |
| B5-08 | P3 | A message with no matching wallet is dropped | `capture/handler.ts` | Bank message, no bank wallet | Not recorded | None | Explain it in setup | Post-1.0 | No |
| B5-09 | P3 | Categories differ from the plan | ASC: Finance, then Productivity. Plan: Productivity, then Finance | App Information | None | Finance may draw attention to 3.2.1(viii) | Owner chooses | Owner decision | No |
| B4-23 | P3 | Settings still offers other countries and currencies | 24 Dec record | Source | Confusing | None | After 1.0 | Post-1.0 | Yes |
| B4-24 | P3 | Utilities can open the dialler without a record if settings fail to load | 24 Dec record | Source | Payment not followed | None | Before any bill code goes live | Open | Yes |
| B4-25 | P3 | Bill page button always says Electricity | 24 Dec record | Source | Wrong title | None | After 1.0 | Post-1.0 | Yes |
| B4-26 | P3 | A paused dial code can stay offline for 7 days | 24 Dec record | Source | Old code dialled | None | Accept or shorten | Post-1.0 | No |
| B4-27 | P3 | Transactions label cut at 125% text | 24 Dec record | Simulator | Cosmetic | None | After 1.0 | Post-1.0 | Yes |
| B4-28 | P3 | Permission requests are in English only | 24 Dec record | Source | French users | None | After 1.0 | Post-1.0 | Yes |

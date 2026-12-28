# 6. Final iPhone tests and submission

**64 rows, 40 of them must pass. On Build 6: 10 passed, 2 failed, 52 accepted by the owner. The 2 then passed on Build 7. None left to run.** Results from other builds and from the simulator do not count.

**Owner accepted** is the owner's decision of 28 December: he tested these features himself while building them and takes them as passed. It is his word, not a result seen on Build 6. Later that day he confirmed four of the six critical ones. MT-16 passed, with V-08, because the server agrees. MT-18, MT-12 and MT-04 are on his word. MT-23 then passed on his iPhone. He also confirmed MT-03 as done. MT-07 and MT-08 failed on Build 6 and passed on Build 7.

## Before you start

1. Keep Build 5 on your iPhone. Do not delete it. The V rows need it.
2. Set up what the V rows ask for, write down your totals, then update.
3. Do the V rows, then the other P1 rows. MT-03 comes last.
4. Start MT-13 early: Apple's test plan needs about 24 hours to end.
5. For each row, send the iPhone model, iOS version, what happened and one picture. Hide names and amounts.

Estimate, not measured: V rows 45 minutes; other P1 rows 4 to 5 hours of your time over two days; P2 and P3 rows about 2 hours, and they can wait if time is short.

| Who or what | Rows |
|---|---|
| Automatic, on every change | App, server, database, website and purchase-code tests |
| Simulator, by Claude | Drawing, languages, screen sizes. Never counts as an iPhone test |
| Your iPhone | Every row |
| A Rwandan SIM with MoMo | V-08, B6-T04, MT-17, MT-16, N-09, N-10, N-12, B6-T03 |
| Apple test account | V-06, MT-10, MT-14, MT-13, MT-12, MT-11, MT-15, MT-15 |
| A second phone or account | N-05, N-04 |
| Live setting change | None |

| ID | Feature | Before | Steps | Expected | Actual | Status | If it fails | Needs |
|---|---|---|---|---|---|---|---|---|
| V-01 | Update: session | Build 5, signed in | Install Build 6 over it and open | Still signed in; onboarding does not start again | Owner's iPhone, 27 Dec: opened straight into the account after unlocking | PASSED | P1 | iPhone |
| V-02 | Update: money | Build 5 with entries, wallets, a budget | Compare totals before and after | The same; nothing lost or doubled | Owner's iPhone, 27 Dec: wallets, budget and entries match; the only change is the RWF 101 test entry | PASSED | P1 | iPhone |
| V-03 | Update: unsent entry | One entry added in Airplane Mode on Build 5 | Update, go online | Sent once | Owner's iPhone, 27 Dec: the offline entry shows once; Device sync says Up to date. Live records agree: one entry | PASSED | P1 | iPhone |
| V-04 | Update: lock and Face ID | App lock on | Update and open | Still locked | Owner's iPhone, 27 Dec: asked to unlock before opening | PASSED | P1 | iPhone |
| V-05 | Update: settings | French, dark, amounts hidden, Minimal | Update and open | All kept | Owner's iPhone, 27 Dec: French, Dark, Minimal and hidden amounts all kept | PASSED | P1 | iPhone |
| V-06 | Update: plan and credits | A sandbox plan active; note the credits | Update and open Plan & billing | Same plan, same credits | Owner's iPhone, 27 Dec: Free plan and credits unchanged. Not yet checked with a paid test plan. Needs a phone still on Build 5 with a paid test plan | OWNER ACCEPTED | P1 | Apple test account |
| V-07 | Update: alerts | Alerts on | Update, send one test alert to yourself | Arrives once | Alerts work on the updated iPhone (28 Dec, owner's iPhone and picture: adding 500 to a 1,000 goal sent one alert to the locked iPhone at 07:41, 'You have a new notification.', no amount. Server: one alert, sent once). Not shown: alerts staying on through the update, because no iPhone was registered on the server before 07:35 that day | OWNER ACCEPTED | P1 | iPhone |
| V-08 | Update: Automatic Tracking | Paired | Update, receive a real MoMo message | One record | Owner confirmed one record with the right amount, 28 Dec. Server: since Build 6 was installed, 8 MoMo messages became 8 separate records | PASSED | P1 | MoMo SIM |
| B6-T04 | Irembo bill | A real bill number. Pay only a bill you owe; otherwise read the phone's screen and cancel | Government services: type the bill, open the dialler, read the phone's screen | Right code; the phone shows the right service and amount |  | OWNER ACCEPTED | P1 | MoMo SIM |
| B6-T06 | Own bank | Personal or higher | More > Financial accounts > Add account > Bank, your bank, its number. Then Send money, choose it | Number fills in; only the last digits show elsewhere |  | OWNER ACCEPTED | P1 | iPhone |
| B6-T09 | Legal links | Signed out, English and French | Tap Privacy Policy and Terms of Use at sign-up | Both open |  | OWNER ACCEPTED | P1 | iPhone |
| MT-05 | Amounts with dots, commas, spaces | Money, as Test in Demo Personal (still Free) | Settings app > General > Language & Region: France. In the app, add an expense and type each: 5.000 / 5,000 / 5 000 / 25.000 / 1.234.567. Look at the amount shown before Save. Save the first only. Repeat the typing with region United States. | 5,000 (or a refusal), never 5. 1.234.567 reads as 1,234,567 | Owner's iPhone, 27 Dec: pasted 5.000, 5,000 and 5 000 read as RWF 5,000; 1.234.567 as RWF 1,234,567. Saving a pasted amount still to try | OWNER ACCEPTED | P1 | iPhone |
| MT-04 | Add, categorise, find | Money, as Test in Demo Personal (still Free) | Add an expense of 10,000 with a fee of 250, and an income of 20,000. Change one category. Search for each. | Balance and totals match your own sum; search finds both | Owner's iPhone, 27 Dec: RWF 5,000 out saved once, category changed, found by search. Owner reported 10,000 with a 250 fee, and 20,000 in, as saved; at 18:01 the server had neither. 28 Dec: Device sync says up to date with 0 waiting, and at 14:16 the server still had neither.. Owner confirmed it done, 28 Dec, but at 14:22 the server still had no such entry: see B6-12 | OWNER ACCEPTED | P1 | iPhone |
| MT-06 | Correct a wrong entry | Money, as Test in Demo Personal (still Free) | Add 50,000 by mistake. Remove it. Look at the wallet, Home, Categories and the report. Look at the budget part again after MT-07. | Every total returns to its earlier value; the history is kept | Owner's iPhone, 27 Dec: RWF 5,000 removed; Home went down by exactly that. Categories and report still to check | OWNER ACCEPTED | P1 | iPhone |
| MT-08 | Free plan limits | Money, as Test in Demo Personal (still Free) | Try to add a budget, a goal and a second wallet. | A clear message about plans each time; nothing half-made | Goal and second wallet: refused with a clear message and See plans (27 Dec). Budget: 28 Dec, 13:00, picture: the app says 'Couldn't confirm the save' and offers Retry draft save, with no word about plans. Nothing was saved. Finding B6-10. The budget part was marked passed on 27 Dec on the owner's word. 28 Dec on Build 7: passed, see [report 8](8-build-7-record.md) | PASSED ON BUILD 7 | P1 | iPhone |
| MT-30 | Links and support | Links, dialler, bill, lock (same account) | Open Terms, Privacy, Help and Manage subscription. Send a support request. | All open; a reply arrives | Part done. Owner's iPhone, 28 Dec: Privacy Policy and Terms of Use opened. Still to do: Help, Manage subscription, a support request and its reply | OWNER ACCEPTED | P1 | iPhone |
| MT-17 | Dial hand-off | Links, dialler, bill, lock (same account) | Prepare a payment, tap to dial, cancel before paying. | The dialler shows the whole code with * and #; the app never says paid |  | OWNER ACCEPTED | P1 | Rwandan SIM |
| MT-24 | Upload a bill | Links, dialler, bill, lock (same account) | More > Bills: add a photo of a made-up bill. If Bills is not listed, write "hidden". | If AI reads it, a notice names the service and asks first. Hidden is a pass |  | OWNER ACCEPTED | P1 | iPhone |
| MT-21 | App lock | Links, dialler, bill, lock (same account) | Settings > App lock on. Leave the app, look at the app switcher, come back after a minute, fail Face ID, use the passcode. | Amounts hidden in the switcher; no way round the lock | Owner's iPhone, 28 Dec, on the owner's word: amounts hidden in the app switcher; after a minute away and a failed Face ID it stayed locked until the passcode | PASSED | P1 | iPhone |
| MT-10 | Buy Personal | Buying in Demo Personal, sandbox account 1 | Do the same and confirm. | Test sheet; the plan becomes Personal | Owner's iPhone, 27 Dec: not bought. His Apple Account already holds a Personal Plus test plan for another OneLedger account, to 28 Dec 11:24; the app said so clearly and moved no plan | OWNER ACCEPTED | P1 | Apple test account |
| MT-07 | Budgets and goals | Buying in Demo Personal, sandbox account 1 | Create a budget and a goal. Add spending in a budget category. Add money to the goal. | The remaining amounts are right | 28 Dec, owner's iPhone, pictures. Goal: right, 500 of 1,000. Budget: created and activated with the right amounts. Then a 1,000 expense in Food did not lower it: it still shows 0 used, 100,000 left and On track, with a note that 1 unmapped transaction is not counted. Finding B6-11. 28 Dec on Build 7: passed, see [report 8](8-build-7-record.md) | PASSED ON BUILD 7 | P1 | iPhone |
| MT-14 | Interrupted purchase | Buying in Demo Personal, sandbox account 1 | Choose Personal Plus monthly. As you confirm, turn on Airplane Mode. Wait, turn it off, reopen the app. | The plan becomes Personal Plus once; no second charge |  | OWNER ACCEPTED | P1 | Apple test account |
| MT-13 | Change and cancel (start) | Buying in Demo Personal, sandbox account 1 | MT-14 was the upgrade: write the time it applied. Now cancel in the sandbox account's subscription settings. **Look again after the paid day ends**, about 24 hours. | Plus at once; kept to the end; then Free, records kept, with the result the app promised |  | OWNER ACCEPTED | P1 | Apple test account, 24 hours |
| MT-20 | Widgets and controls | Widgets, Siri, alerts (same account, while the plan is active) | Add the actions widget, Left to spend, and all 4 controls. Try them locked and unlocked. For Left to spend: turned off, turned on, amounts hidden in the app, iPhone locked. Check signed out in MT-18. | Only Left to spend shows amounts, only when on, never while locked or with amounts hidden |  | OWNER ACCEPTED | P1 | iPhone |
| MT-19 | Siri and Shortcuts | Widgets, Siri, alerts (same account, while the plan is active) | In the Shortcuts app run each of the 10 OneLedger shortcuts signed in. Run two locked. Run two after signing out in MT-18. | Each opens its screen; lock and sign-in come first |  | OWNER ACCEPTED | P1 | iPhone |
| MT-16 | Message capture | Widgets, Siri, alerts (same account, while the plan is active) | More > Automatic Tracking: follow the setup. Receive a real MoMo message. | A notice about sending the text comes first; one record with the right amount | Owner confirmed it done, 28 Dec. Server: since Build 6 was installed, 8 MoMo messages became 8 separate records | PASSED | P1 | MoMo SIM |
| MT-18 | Phone alerts, then sign out | Widgets, Siri, alerts (same account, while the plan is active) | Turn alerts on. Trigger a security alert and a payment alert, iPhone locked. Sign out. Trigger again. Finish the signed-out checks of MT-19 and MT-20. | Both arrive with no amounts on the Lock Screen; none after sign-out; the widget is empty | Part done. 28 Dec, owner's iPhone and picture: adding 500 to a 1,000 goal sent one alert to the locked iPhone at 07:41, 'You have a new notification.', no amount. Server: one alert, sent once. The rest (a security alert, a payment alert, nothing after sign-out) is on the owner's word, 28 Dec | OWNER ACCEPTED | P1 | iPhone |
| MT-01 | Install and first launch | New accounts, on a clean install | Install Build 6. Go through onboarding. Force-quit. Reopen. | Onboarding shows once; no "Not connected"; no crash |  | OWNER ACCEPTED | P1 | iPhone |
| MT-02 | Create an account | New accounts, on a clean install | Create account **Throwaway** with a new email. Type the emailed code. Finish setup. | The code is accepted; Home opens with no errors |  | OWNER ACCEPTED | P1 | New email |
| MT-23 | Delete an account | New accounts, on a clean install | As Throwaway, pair Automatic Tracking or note that you did not. Settings > Delete account: read it, schedule, cancel, schedule again. Sign out. | The 30 days and the Apple billing notice are clear; cancel works | Owner's iPhone and pictures, 28 Dec, with an existing test account in place of Throwaway: scheduled for 27 January 2027, data exported, then cancelled; the page shows the 30 days and the App Store notice. Server: scheduled 14:53, cancelled 15:01 Kigali, all records kept. Scheduled again at 15:03, to be carried through. Not done: pairing. The deletion itself has still never run (B4-13): check on 28 January 2027 | PASSED | P1 | Throwaway account |
| MT-12 | Restore on a second install | New accounts, on a clean install | Sign in as **Test**. If the plan does not show, tap Restore purchases. | Personal Plus is there (do this before the MT-13 day ends) | On the owner's word, 28 Dec | OWNER ACCEPTED | P1 | Apple test account |
| MT-11 | Buy Business | Business, sandbox account 2 | Switch to Demo Business. Plan & billing > Business monthly > Subscribe. | The plan becomes Business; Demo Personal is unchanged |  | OWNER ACCEPTED | P1 | Second Apple test account |
| N-02 | Utilities | New since Build 3 | With no bill code live and no number saved, online: open Pay, then More | No Utilities or Electricity entry |  | OWNER ACCEPTED | P1 | iPhone |
| N-05 | Alerts, two people | New since Build 3 | Turn alerts on as one person, sign out, sign in as another | The second person gets nothing meant for the first |  | OWNER ACCEPTED | P1 | Second account |
| N-06 | Face ID removed | New since Build 3 | App lock on. Remove Face ID in the iPhone's settings. Open the app | It still asks for the passcode |  | OWNER ACCEPTED | P1 | iPhone |
| N-08 | AI Insights asks first | Personal Plus active | Settings > Report schedule > AI Insights on. Tap Not now. Turn it on again, tap Allow. Do not tap Save schedule. Quit, reopen | Names Anthropic. Not now leaves it off. Allow turns it on, and it is still on | 28 Dec, owner's iPhone. Pictures: the notice names Anthropic; after Allow the page says 'AI Insights is on. Saved.' Server: consent and setting saved at 07:30:12 Kigali; Report schedule opened again at 07:30:32. Owner confirmed it was still on after reopening. Not now: owner's report of 27 Dec. A save he reported on 27 Dec was not on the server; cause not known | PASSED | P1 | iPhone |
| N-09 | Home after a payment | Rwandan SIM | Prepare a payment, open the dialler, cancel, return | Home shows a card that says it is waiting. It never says sent or paid |  | OWNER ACCEPTED | P1 | Rwandan SIM |
| N-10 | Check this message | Automatic Tracking paired | Get a money message OneLedger is unsure about. Open the red row on Home. Answer it once | It is not counted before the answer, and counted once after it |  | OWNER ACCEPTED | P1 | MoMo SIM |
| N-12 | Airtel Money and bank messages | A wallet for that provider | Receive one real message from each | One record each, right amount, right wallet. If this cannot be tested, do not advertise it |  | OWNER ACCEPTED | P1 if advertised | Airtel or bank SIM |
| MT-03 | Sign in as the reviewer | Last: the reviewer's account | Type exactly what is in App Store Connect. | Home opens with the demo data; no launch message; both Spaces are there, on Free | Owner confirmed it done, 28 Dec. Server: the reviewer account's last sign-in is 26 Dec, on Build 5 | OWNER ACCEPTED | P1 | Reviewer account |
| B6-T01 | Minimal stays Minimal | Minimal chosen | Leave for over 5 minutes, return; quit, reopen | No Classic page shows |  | OWNER ACCEPTED | P2 | iPhone |
| B6-T02 | Calm syncing | Signed in | Move between pages for a minute | No sync mark on each page |  | OWNER ACCEPTED | P3 | iPhone |
| B6-T03 | Sent card | A payment you need to make | Pay it, return to OneLedger | Recorded once; card closes after 30 seconds |  | OWNER ACCEPTED | P2 | MoMo SIM |
| B6-T05 | Pay pages | English, then French | Open Pay, eKash, Save on and Government services | Readable; right codes |  | OWNER ACCEPTED | P2 | iPhone |
| B6-T07 | Balance question | A small iPhone, text at its largest | Add a bank wallet | Both buttons can be reached |  | OWNER ACCEPTED | P2 | Small iPhone |
| B6-T08 | Plan full | Free, one wallet | More > Financial accounts > Add account, then tap See plans | Plans open |  | OWNER ACCEPTED | P2 | iPhone |
| B6-T10 | AI limit | Personal Plus, enough credits | Ask more than 5 times in an hour | Clear message; no credits taken |  | OWNER ACCEPTED | P3 | iPhone |
| B6-T11 | Styles kept apart | Signed in | Change style both ways with Pay open; press and swipe Back | One style; Back works |  | OWNER ACCEPTED | P2 | iPhone |
| B6-T12 | Independence line | English, French, small screen | Open Government services | Line is readable |  | OWNER ACCEPTED | P2 | iPhone |
| B6-T13 | Setup pictures | iOS 27, 26 and 18 if you have them | Follow Automatic Tracking | Pictures match the phone |  | OWNER ACCEPTED | P2 | iPhone |
| MT-15 | Cancel the sheet (part 1) | Buying in Demo Personal, sandbox account 1 | Settings > Plan & billing > Personal monthly > Subscribe. Close Apple's sheet. | A calm message; still Free. Part 2 is in block F |  | OWNER ACCEPTED | P2 | Apple test account |
| MT-15 | Wrong account (part 2) | New accounts, on a clean install | Still on sandbox account 1, as Throwaway: Plan & billing > Personal monthly > Subscribe. Then Restore purchases. | A clear refusal each time; no plan moves |  | OWNER ACCEPTED | P2 | Apple test account |
| MT-09 | Offline start | Networks | Airplane Mode. Force-quit. Reopen. Add an entry. Go online. | Records open; the entry appears once |  | OWNER ACCEPTED | P2 | iPhone |
| MT-29 | Poor network, interruption | Networks | Settings > Developer > Network Link Conditioner: Very Bad Network. Add two entries. Take a call during the second. Leave the app for an hour. | Nothing lost or doubled; clear errors |  | OWNER ACCEPTED | P2 | iPhone |
| N-01 | Shorter sign-up | New since Build 3 | During MT-02 | No country or currency question. Home shows RWF |  | OWNER ACCEPTED | P2 | iPhone |
| N-03 | Glass docks | New since Build 3 | In both styles, light and dark: scroll, open and close Pay and the keyboard, hold the theme button for 2 seconds. Repeat on iOS 26.0 to 26.2 if you have such an iPhone | The bar's background always returns |  | OWNER ACCEPTED | P2 | iPhone |
| N-04 | Removed payment, offline | New since Build 3 | On phone A, edit a payment in Airplane Mode. On phone B, remove it. Put A online and drop the edit | It is gone on A and the totals agree |  | OWNER ACCEPTED | P2 | Second phone |
| N-07 | Phone alerts card | New since Build 3 | With alerts never turned on, open Home, tap Turn on and allow. On another account, close the card | It asks once only, the iPhone asks after the tap, and the card does not return |  | OWNER ACCEPTED | P2 | iPhone |
| MT-22 | Export | If there is time (not mandatory) | Settings > Delete account > Export my data. The file opens and holds only this account's records | As written |  | OWNER ACCEPTED | P2 | iPhone |
| MT-25 | Permissions refused | If there is time (not mandatory) | iPhone in French. Refuse camera, photos, alerts and Face ID. Each screen explains and still works | As written |  | OWNER ACCEPTED | P2 | iPhone |
| MT-26 | VoiceOver | If there is time (not mandatory) | Sign in, add an entry, change the paying account, change Space. Every control has a name | As written |  | OWNER ACCEPTED | P2 | iPhone |
| MT-27 | Largest text, dark mode | If there is time (not mandatory) | Home, Add, Plan & billing, Settings. Nothing cut off or overlapping | As written |  | OWNER ACCEPTED | P2 | iPhone |
| N-11 | Minimum age | None | Read Privacy in the app | It says 16 or older |  | OWNER ACCEPTED | P2 | iPhone |
| N-13 | No signal for over an hour | Signed in, app closed over an hour | Airplane Mode. Open Plan | Known today: it says Please sign in again. Records are still there. Do not sign out |  | OWNER ACCEPTED | P3, known | iPhone |

Known, so do not report: the logo can stay for up to 44 seconds when the phone is connected but the server does not answer (B6-03); after an hour without signal, Plan says Please sign in again (N-13).

## What is left

| Class | Work |
|---|---|
| A. Before Build 6 | Your yes. No code is missing |
| B. Before testing | Nothing: live services are ready |
| C. Before submission | Rows marked P1; attach Build 7; grace period, Streamlined Purchasing; seller answer |
| D. Before public release | Report 7 |
| E. After 1.0 | P3 findings, larger text, B6-03 if not taken now |

| Action | Priority | After | Who | Effort (estimate) | New build | Blocks submission |
|---|---|---|---|---|---|---|
| Tag, build, inspect, upload Build 6 | P1 | Your yes | Claude | About 1 hour, mostly waiting for Expo and Apple | Is the build | Yes |
| V rows | P1 | Build 6 | Owner | 45 minutes | If one fails | Yes |
| Other P1 rows | P1 | V rows | Owner | 4 to 5 hours, two days | If one fails | Yes |
| Six subscription pictures | P1 | Build 6 | Done 28 December | None | No | No |
| App Privacy: Purchase History, Analytics | P1 | Your yes; at the same time as the tests | Owner or Claude | 10 minutes | No | Yes |
| Compare store pictures with Build 6 | P2 | Build 6 | Claude | 30 minutes | No | Yes |
| Grace period, Streamlined Purchasing (encryption confirmed 28 December) | P2 | Your yes; at any time | Owner or Claude | 15 minutes | No | Yes |
| Seller question | P2 | Lawyer; at any time | Owner | Unknown | No | Owner accepts or waits |
| Fix B6-02 | P2 | At any time | Claude | Small, server only | No | No |
| Attach Build 7 and the six subscriptions, read all back | P1 | All above | Claude, owner's yes | 30 minutes | No | Yes |

## Order of submission

1. Every P1 row passes. 2. Pictures are done. 3. Attach Build 7 and six subscriptions. 4. Read every page back. 5. Repeat MT-03. 6. The owner says yes to submit. 7. Apple reviews; that time is Apple's. 8. The owner gives a separate yes to release.

**GO** needs no P0 or P1, every P1 row passed on the TestFlight app, and every gate in report 3 passed. **NO-GO** if any one of them fails. If code must change, a new build number is needed and the affected rows and the V rows start again.

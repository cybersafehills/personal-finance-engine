# 6. Final tests and submission

Every row except N-08 and MT-03 is NOT RUN on Build 5. Results from other builds do not count. Do the V rows first, on an iPhone that still has Build 4. The U rows need Build 3 and may be skipped if no iPhone has it.

| ID | Feature | Preconditions | Steps | Expected | Actual | Status | Severity if it fails |
|---|---|---|---|---|---|---|---|
| MT-28 | Upgrade over an old build | Before you update: Build 1 on the iPhone | Install Build 5 over it. Open it. | Still signed in; the entry is there | | NOT RUN | P1 |
| U-02 | Totals | More update checks, from Build 3 | Set up in the older build: Entries, wallets, a budget. Update, open, look again | The same totals | | NOT RUN | P1 |
| U-03 | Unsent entry | More update checks, from Build 3 | Set up in the older build: One entry added in Airplane Mode. Update, open, look again | Sent once when online | | NOT RUN | P1 |
| U-04 | App lock | More update checks, from Build 3 | Set up in the older build: On. Update, open, look again | Still locked | | NOT RUN | P1 |
| U-05 | Alerts | More update checks, from Build 3 | Set up in the older build: On. Update, open, look again | A test alert arrives once | | NOT RUN | P1 |
| U-06 | Settings | More update checks, from Build 3 | Set up in the older build: French, dark mode, amounts hidden. Update, open, look again | All kept | | NOT RUN | P1 |
| U-07 | Automatic Tracking | More update checks, from Build 3 | Set up in the older build: Paired. Update, open, look again | A real MoMo message gives one record | | NOT RUN | P1 |
| U-08 | Plan | More update checks, from Build 3 | Set up in the older build: A sandbox plan is active. Update, open, look again | Plan kept | | NOT RUN | P1 |
| MT-05 | Amounts with dots, commas, spaces | Money, as Test in Demo Personal (still Free) | Settings app > General > Language & Region: France. In the app, add an expense and type each: 5.000 / 5,000 / 5 000 / 25.000 / 1.234.567. Look at the amount shown before Save. Save the first only. Repeat the typing with region United States. | 5,000 (or a refusal), never 5. 1.234.567 reads as 1,234,567 | | NOT RUN | P1 |
| MT-04 | Add, categorise, find | Money, as Test in Demo Personal (still Free) | Add an expense of 10,000 with a fee of 250, and an income of 20,000. Change one category. Search for each. | Balance and totals match your own sum; search finds both | | NOT RUN | P1 |
| MT-06 | Correct a wrong entry | Money, as Test in Demo Personal (still Free) | Add 50,000 by mistake. Remove it. Look at the wallet, Home, Categories and the report. Look at the budget part again after MT-07. | Every total returns to its earlier value; the history is kept | | NOT RUN | P1 |
| MT-08 | Free plan limits | Money, as Test in Demo Personal (still Free) | Try to add a budget, a goal and a second wallet. | A clear message about plans each time; nothing half-made | | NOT RUN | P1 |
| MT-30 | Links and support | Links, dialler, bill, lock (same account) | Open Terms, Privacy, Help and Manage subscription. Send a support request. | All open; a reply arrives | | NOT RUN | P1 |
| MT-17 | Dial hand-off | Links, dialler, bill, lock (same account) | Prepare a payment, tap to dial, cancel before paying. | The dialler shows the whole code with * and #; the app never says paid | | NOT RUN | P1 |
| MT-24 | Upload a bill | Links, dialler, bill, lock (same account) | More > Bills: add a photo of a made-up bill. If Bills is not listed, write "hidden". | If AI reads it, a notice names the service and asks first. Hidden is a pass | | NOT RUN | P1 |
| MT-21 | App lock | Links, dialler, bill, lock (same account) | Settings > App lock on. Leave the app, look at the app switcher, come back after a minute, fail Face ID, use the passcode. | Amounts hidden in the switcher; no way round the lock | | NOT RUN | P1 |
| MT-15 | Cancel the sheet (part 1) | Buying in Demo Personal, sandbox account 1 | Settings > Plan & billing > Personal monthly > Subscribe. Close Apple's sheet. | A calm message; still Free. Part 2 is in block F | | NOT RUN | P2 |
| MT-10 | Buy Personal | Buying in Demo Personal, sandbox account 1 | Do the same and confirm. | Test sheet; the plan becomes Personal | | NOT RUN | P1 |
| MT-07 | Budgets and goals | Buying in Demo Personal, sandbox account 1 | Create a budget and a goal. Add spending in a budget category. Add money to the goal. | The remaining amounts are right | | NOT RUN | P1 |
| MT-14 | Interrupted purchase | Buying in Demo Personal, sandbox account 1 | Choose Personal Plus monthly. As you confirm, turn on Airplane Mode. Wait, turn it off, reopen the app. | The plan becomes Personal Plus once; no second charge | | NOT RUN | P1 |
| MT-13 | Change and cancel (start) | Buying in Demo Personal, sandbox account 1 | MT-14 was the upgrade: write the time it applied. Now cancel in the sandbox account's subscription settings. **Look again after the paid day ends**, about 24 hours. | Plus at once; kept to the end; then Free, records kept, with the result the app promised | | NOT RUN | P1 |
| MT-20 | Widgets and controls | Widgets, Siri, alerts (same account, while the plan is active) | Add the actions widget, Left to spend, and all 4 controls. Try them locked and unlocked. For Left to spend: turned off, turned on, amounts hidden in the app, iPhone locked. Check signed out in MT-18. | Only Left to spend shows amounts, only when on, never while locked or with amounts hidden | | NOT RUN | P1 |
| MT-19 | Siri and Shortcuts | Widgets, Siri, alerts (same account, while the plan is active) | In the Shortcuts app run each of the 10 OneLedger shortcuts signed in. Run two locked. Run two after signing out in MT-18. | Each opens its screen; lock and sign-in come first | | NOT RUN | P1 |
| MT-16 | Message capture | Widgets, Siri, alerts (same account, while the plan is active) | More > Automatic Tracking: follow the setup. Receive a real MoMo message. | A notice about sending the text comes first; one record with the right amount | | NOT RUN | P1 |
| MT-18 | Phone alerts, then sign out | Widgets, Siri, alerts (same account, while the plan is active) | Turn alerts on. Trigger a security alert and a payment alert, iPhone locked. Sign out. Trigger again. Finish the signed-out checks of MT-19 and MT-20. | Both arrive with no amounts on the Lock Screen; none after sign-out; the widget is empty | | NOT RUN | P1 |
| MT-01 | Install and first launch | New accounts, on a clean install | Install Build 5. Go through onboarding. Force-quit. Reopen. | Onboarding shows once; no "Not connected"; no crash | | NOT RUN | P1 |
| MT-02 | Create an account | New accounts, on a clean install | Create account **Throwaway** with a new email. Type the emailed code. Finish setup. | The code is accepted; Home opens with no errors | | NOT RUN | P1 |
| MT-15 | Wrong account (part 2) | New accounts, on a clean install | Still on sandbox account 1, as Throwaway: Plan & billing > Personal monthly > Subscribe. Then Restore purchases. | A clear refusal each time; no plan moves | | NOT RUN | P2 |
| MT-23 | Delete an account | New accounts, on a clean install | As Throwaway, pair Automatic Tracking or note that you did not. Settings > Delete account: read it, schedule, cancel, schedule again. Sign out. | The 30 days and the Apple billing notice are clear; cancel works | | NOT RUN | P1 |
| MT-12 | Restore on a second install | New accounts, on a clean install | Sign in as **Test**. If the plan does not show, tap Restore purchases. | Personal Plus is there (do this before the MT-13 day ends) | | NOT RUN | P1 |
| MT-11 | Buy Business | Business, sandbox account 2 | Switch to Demo Business. Plan & billing > Business monthly > Subscribe. | The plan becomes Business; Demo Personal is unchanged | | NOT RUN | P1 |
| MT-09 | Offline start | Networks | Airplane Mode. Force-quit. Reopen. Add an entry. Go online. | Records open; the entry appears once | | NOT RUN | P2 |
| MT-29 | Poor network, interruption | Networks | Settings > Developer > Network Link Conditioner: Very Bad Network. Add two entries. Take a call during the second. Leave the app for an hour. | Nothing lost or doubled; clear errors | | NOT RUN | P2 |
| MT-03 | Sign in as the reviewer | Last: the reviewer's account | Type exactly what is in App Store Connect. | Home opens with the demo data; no launch message; both Spaces are there, on Free | Works. Owner's report, 26 December; iPhone model, iOS version and screenshots not supplied | PASS | P1 |
| N-01 | Shorter sign-up | New since Build 3 | During MT-02 | No country or currency question. Home shows RWF | | NOT RUN | P2 |
| N-02 | Utilities | New since Build 3 | With no bill code live and no number saved, online: open Pay, then More | No Utilities or Electricity entry | | NOT RUN | P1 |
| N-03 | Glass docks | New since Build 3 | In both styles, light and dark: scroll, open and close Pay and the keyboard, hold the theme button for 2 seconds. Repeat on iOS 26.0 to 26.2 if you have such an iPhone | The bar's background always returns | | NOT RUN | P2 |
| N-04 | Removed payment, offline | New since Build 3 | On phone A, edit a payment in Airplane Mode. On phone B, remove it. Put A online and drop the edit | It is gone on A and the totals agree | | NOT RUN | P2 |
| N-05 | Alerts, two people | New since Build 3 | Turn alerts on as one person, sign out, sign in as another | The second person gets nothing meant for the first | | NOT RUN | P1 |
| N-06 | Face ID removed | New since Build 3 | App lock on. Remove Face ID in the iPhone's settings. Open the app | It still asks for the passcode | | NOT RUN | P1 |
| N-07 | Phone alerts card | New since Build 3 | With alerts never turned on, open Home, tap Turn on and allow. On another account, close the card | It asks once only, the iPhone asks after the tap, and the card does not return | | NOT RUN | P2 |
| MT-22 | Export | If there is time (not mandatory) | Settings > Delete account > Export my data. The file opens and holds only this account's records | As written in the steps | | NOT RUN | P2 |
| MT-25 | Permissions refused | If there is time (not mandatory) | iPhone in French. Refuse camera, photos, alerts and Face ID. Each screen explains and still works | As written in the steps | | NOT RUN | P2 |
| MT-26 | VoiceOver | If there is time (not mandatory) | Sign in, add an entry, change the paying account, change Space. Every control has a name | As written in the steps | | NOT RUN | P2 |
| MT-27 | Largest text, dark mode | If there is time (not mandatory) | Home, Add, Plan & billing, Settings. Nothing cut off or overlapping | As written in the steps | | NOT RUN | P2 |
| N-08 | AI Insights asks first | Personal Plus active | Settings > Report schedule > AI Insights on. Tap Not now. Turn it on again, tap Allow, Save, reopen | The message names Anthropic. Not now leaves it off. Allow turns it on and it stays on | The message named Anthropic and Allow turned it on, but it was off again after leaving the app without Save schedule (owner, 25 December, 15:42 to 15:43, screenshots). The account was on Free, not Personal Plus, and the server shows nothing saved that day, so an earlier PASS entry was wrong. Fixed in source after Build 5: the switch saves by itself. Repeat on the next build | FAIL | P1 |
| N-09 | Home after a payment | Rwandan SIM | Prepare a payment, open the dialler, cancel, return | Home shows a card that says it is waiting. It never says sent or paid | | NOT RUN | P1 |
| N-10 | Check this message | Automatic Tracking paired | Get a money message OneLedger is unsure about. Open the red row on Home. Answer it once | It is not counted before the answer, and counted once after it | | NOT RUN | P1 |
| N-11 | Minimum age | None | Read Privacy in the app | It says 16 or older | | NOT RUN | P2 |
| N-12 | Airtel Money and bank messages | A wallet for that provider | Receive one real message from each | One record each, right amount, right wallet. If this cannot be tested, do not advertise it | | NOT RUN | P1 if advertised |
| N-13 | No signal for over an hour | Signed in, app closed over an hour | Airplane Mode. Open Plan | Known today: it says Please sign in again. Records are still there. Do not sign out | | NOT RUN | P3, known |
| V-01 | Update from Build 4: session | Build 4, signed in | Install Build 5 over it and open | Still signed in, no onboarding again | | NOT RUN | P1 |
| V-02 | Update from Build 4: money | Build 4 with entries, wallets, a budget | Compare totals before and after | The same | | NOT RUN | P1 |
| V-03 | Update from Build 4: unsent entry | One entry added in Airplane Mode on Build 4 | Update, go online | Sent once | | NOT RUN | P1 |
| V-04 | Update from Build 4: lock, alerts, language, plan | All switched on, a sandbox plan active | Update and open | All kept. One test alert arrives once | | NOT RUN | P1 |
| V-05 | Update from Build 4: AI Insights already on | AI Insights on in Build 4 | Update, open Report schedule | No figures are sent until Allow is tapped in Build 5 | | NOT RUN | P1 |

## Who does what

| Work | Who |
|---|---|
| Database, server, website and app tests on every change | Automatic |
| Reading the signed build, live settings and App Store pages | Claude |
| Every row above: iPhone, SIM, Face ID, Apple sandbox account | Owner |
| Reviewer password, legal answer, App Privacy publish, submission | Owner |

## What is left

| Class | Work |
|---|---|
| A. Before Build 5 | Plan answer; merge; tag; build |
| B. On Build 5 | The tests above; pictures |
| C. In App Store Connect | Sign-in, notes, build, pictures, subscriptions, App Privacy, grace period |
| D. Before public release | Backup restore, account deletion for real, B4-14 |
| E. After 1.0 | Every P3, larger text |

| Action | Priority | Depends on | Owner | Effort | New build | Blocks submission |
|---|---|---|---|---|---|---|
| Confirm four plans | P1 | Nothing | Owner | One answer | Only if three | Yes |
| Merge, tag, build, inspect, upload Build 5 | P1 | That answer, your yes | Claude, or the Build 4 session | Small | Is the build | Yes |
| Update tests from Build 4 | P1 | Build 5 | Owner | Small | If one fails | Yes |
| All other iPhone tests | P1 | Build 5, SIM, sandbox accounts | Owner | Large; MT-13 needs about 24 hours | If a P1 fails | Yes |
| New pictures: app and six subscriptions | P1 | Screens pass | Owner, Claude can prepare | Medium | No | Yes |
| Reviewer account; final notes | P1 | N-08, N-12 | Owner | Small | No | Yes |
| App Privacy: three entries, publish | P1 | Owner's yes | Owner | Small | No | Yes |
| Attach Build 5 and six subscriptions | P1 | All above | Owner | Small | No | Yes |
| Seller question | P2 | Lawyer | Owner | Unknown | No | Owner accepts or waits |
| Encryption, grace period, Streamlined Purchasing | P2 | Nothing | Owner | Small | No | Yes |
| 63 unread messages | P2 | Nothing | Claude | Small | No | No |

**Shortest path:** plan answer, merge, Build 5, update tests, buy and cancel in the sandbox, other tests while the test plan runs out, pictures, App Store pages, read everything back, your yes to submit. Release stays manual.

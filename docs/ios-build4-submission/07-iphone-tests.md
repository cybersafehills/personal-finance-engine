# iPhone test sheet, Build 4

The 26 mandatory tests from report 07, in the order that needs the fewest installs,
sign-ins and purchases. Stop and report at the first failure in blocks A, B, F or I.

| Fill in | |
|---|---|
| Build number (TestFlight) | 1.0.0 ( ____ ) |
| Commit | ____________________ |
| iPhone model and iOS version | ____________________ |
| Tester and date | ____________________ |

## Before you start

- [ ] Build 4 is in TestFlight, and the web version that matches it is live.
- [ ] **Test** and the reviewer account exist, with all four Spaces on the sandbox list
      ([05](05-reviewer-data.md)). Take passwords from the password manager.
- [ ] A new email address for **Throwaway**.
- [ ] Two **new** sandbox Apple Accounts. Sign in with one under the iPhone's Settings > Developer.
- [ ] A Rwandan MTN SIM in the iPhone, Face ID set up, Developer Mode on.
- [ ] An iPhone on iOS 18 or later, for the controls.

For each test keep a picture or recording named like `MT-05-pass-2026-12-23.png`. Hide names,
numbers and real amounts. Result: write **Pass**, **Fail** or **Not run**, with the time.

## A. Before you update: Build 1 on the iPhone

Build 1 or 3 from TestFlight, signed in as **Test**, with one entry added.

| Test | Do | Expect | If it fails | Result, time, evidence |
|---|---|---|---|---|
| **MT-28** Upgrade over an old build | Install Build 4 over it. Open it. | Still signed in; the entry is there | Blocks | |

### More update checks, from Build 3

Set these up in Build 3 first, then look again after the update.

| Test | Before | Expect after | Result, time, evidence |
|---|---|---|---|
| **U-02** Totals | Entries, wallets, a budget | The same totals | |
| **U-03** Unsent entry | One entry added in Airplane Mode | Sent once when online | |
| **U-04** App lock | On | Still locked | |
| **U-05** Alerts | On | A test alert arrives once | |
| **U-06** Settings | French, dark mode, amounts hidden | All kept | |
| **U-07** Automatic Tracking | Paired | A real MoMo message gives one record | |
| **U-08** Plan | A sandbox plan is active | Plan kept | |

## B. Money, as Test in Demo Personal (still Free)

Write down the wallet balance, and this month's income and spending, before you start.

| Test | Do | Expect | If it fails | Result, time, evidence |
|---|---|---|---|---|
| **MT-05** Amounts with dots, commas, spaces | Settings app > General > Language & Region: France. In the app, add an expense and type each: 5.000 / 5,000 / 5 000 / 25.000 / 1.234.567. Look at the amount shown before Save. Save the first only. Repeat the typing with region United States. | 5,000 (or a refusal), never 5. 1.234.567 reads as 1,234,567 | Blocks | |
| **MT-04** Add, categorise, find | Add an expense of 10,000 with a fee of 250, and an income of 20,000. Change one category. Search for each. | Balance and totals match your own sum; search finds both | Blocks | |
| **MT-06** Correct a wrong entry | Add 50,000 by mistake. Remove it. Look at the wallet, Home, Categories and the report. Look at the budget part again after MT-07. | Every total returns to its earlier value; the history is kept | Blocks | |
| **MT-08** Free plan limits | Try to add a budget, a goal and a second wallet. | A clear message about plans each time; nothing half-made | Blocks | |

## C. Links, dialler, bill, lock (same account)

A Rwandan SIM is needed for MT-17.

| Test | Do | Expect | If it fails | Result, time, evidence |
|---|---|---|---|---|
| **MT-30** Links and support | Open Terms, Privacy, Help and Manage subscription. Send a support request. | All open; a reply arrives | Blocks | |
| **MT-17** Dial hand-off | Prepare a payment, tap to dial, cancel before paying. | The dialler shows the whole code with * and #; the app never says paid | Blocks if advertised | |
| **MT-24** Upload a bill | More > Bills: add a photo of a made-up bill. If Bills is not listed, write "hidden". | If AI reads it, a notice names the service and asks first. Hidden is a pass | Blocks if reading is on | |
| **MT-21** App lock | Settings > App lock on. Leave the app, look at the app switcher, come back after a minute, fail Face ID, use the passcode. | Amounts hidden in the switcher; no way round the lock | Blocks | |

## D. Buying in Demo Personal, sandbox account 1

Check the sheet says it is a test **before** you confirm. **Start this block in the morning:** MT-13 ends a day later.

| Test | Do | Expect | If it fails | Result, time, evidence |
|---|---|---|---|---|
| **MT-15** Cancel the sheet (part 1) | Settings > Plan & billing > Personal monthly > Subscribe. Close Apple's sheet. | A calm message; still Free. Part 2 is in block F | Should pass | |
| **MT-10** Buy Personal | Do the same and confirm. | Test sheet; the plan becomes Personal | Blocks | |
| **MT-07** Budgets and goals | Create a budget and a goal. Add spending in a budget category. Add money to the goal. | The remaining amounts are right | Blocks | |
| **MT-14** Interrupted purchase | Choose Personal Plus monthly. As you confirm, turn on Airplane Mode. Wait, turn it off, reopen the app. | The plan becomes Personal Plus once; no second charge | Blocks | |
| **MT-13** Change and cancel (start) | MT-14 was the upgrade: write the time it applied. Now cancel in the sandbox account's subscription settings. **Look again after the paid day ends**, about 24 hours. | Plus at once; kept to the end; then Free, records kept, with the result the app promised | Blocks | |

## E. Widgets, Siri, alerts (same account, while the plan is active)

Hide real notifications first.

| Test | Do | Expect | If it fails | Result, time, evidence |
|---|---|---|---|---|
| **MT-20** Widgets and controls | Add the actions widget, Left to spend, and all 4 controls. Try them locked and unlocked. For Left to spend: turned off, turned on, amounts hidden in the app, iPhone locked. Check signed out in MT-18. | Only Left to spend shows amounts, only when on, never while locked or with amounts hidden | Blocks while included | |
| **MT-19** Siri and Shortcuts | In the Shortcuts app run each of the 10 OneLedger shortcuts signed in. Run two locked. Run two after signing out in MT-18. | Each opens its screen; lock and sign-in come first | Blocks while included | |
| **MT-16** Message capture | More > Automatic Tracking: follow the setup. Receive a real MoMo message. | A notice about sending the text comes first; one record with the right amount | Blocks if advertised | |
| **MT-18** Phone alerts, then sign out | Turn alerts on. Trigger a security alert and a payment alert, iPhone locked. Sign out. Trigger again. Finish the signed-out checks of MT-19 and MT-20. | Both arrive with no amounts on the Lock Screen; none after sign-out; the widget is empty | Blocks while the switch is shown | |

## F. New accounts, on a clean install

Delete the app first. This is the only clean install you need for four tests.

| Test | Do | Expect | If it fails | Result, time, evidence |
|---|---|---|---|---|
| **MT-01** Install and first launch | Install Build 4. Go through onboarding. Force-quit. Reopen. | Onboarding shows once; no "Not connected"; no crash | Blocks | |
| **MT-02** Create an account | Create account **Throwaway** with a new email. Type the emailed code. Finish setup. | The code is accepted; Home opens with no errors | Blocks | |
| **MT-15** Wrong account (part 2) | Still on sandbox account 1, as Throwaway: Plan & billing > Personal monthly > Subscribe. Then Restore purchases. | A clear refusal each time; no plan moves | Should pass | |
| **MT-23** Delete an account | As Throwaway, pair Automatic Tracking or note that you did not. Settings > Delete account: read it, schedule, cancel, schedule again. Sign out. | The 30 days and the Apple billing notice are clear; cancel works | Blocks | |
| **MT-12** Restore on a second install | Sign in as **Test**. If the plan does not show, tap Restore purchases. | Personal Plus is there (do this before the MT-13 day ends) | Blocks | |

## G. Business, sandbox account 2

Still as Test. Change the sandbox account in the iPhone's Settings > Developer.

| Test | Do | Expect | If it fails | Result, time, evidence |
|---|---|---|---|---|
| **MT-11** Buy Business | Switch to Demo Business. Plan & billing > Business monthly > Subscribe. | The plan becomes Business; Demo Personal is unchanged | Blocks | |

## H. Networks

Leave the app signed in and closed for over an hour first.

| Test | Do | Expect | If it fails | Result, time, evidence |
|---|---|---|---|---|
| **MT-09** Offline start | Airplane Mode. Force-quit. Reopen. Add an entry. Go online. | Records open; the entry appears once | P2, does not block alone | |
| **MT-29** Poor network, interruption | Settings > Developer > Network Link Conditioner: Very Bad Network. Add two entries. Take a call during the second. Leave the app for an hour. | Nothing lost or doubled; clear errors | Should pass | |

## I. Last: the reviewer's account

Delete the app, install it again. **Do not buy, add or delete anything.**

| Test | Do | Expect | If it fails | Result, time, evidence |
|---|---|---|---|---|
| **MT-03** Sign in as the reviewer | Type exactly what is in App Store Connect. | Home opens with the demo data; no launch message; both Spaces are there, on Free | Blocks | |

## J. New in Build 4

| Test | Do | Expect | If it fails | Result, time, evidence |
|---|---|---|---|---|
| **N-01** Shorter sign-up | During MT-02 | No country or currency question. Home shows RWF | Should pass | |
| **N-02** Utilities | With no bill code live and no number saved, online: open Pay, then More | No Utilities or Electricity entry | Blocks | |
| **N-03** Glass docks | In both styles, light and dark: scroll, open and close Pay and the keyboard, hold the theme button for 2 seconds. Repeat on iOS 26.0 to 26.2 if you have such an iPhone | The bar's background always returns | Should pass | |
| **N-04** Removed payment, offline | On phone A, edit a payment in Airplane Mode. On phone B, remove it. Put A online and drop the edit | It is gone on A and the totals agree | Should pass | |
| **N-05** Alerts, two people | Turn alerts on as one person, sign out, sign in as another | The second person gets nothing meant for the first | Blocks | |
| **N-06** Face ID removed | App lock on. Remove Face ID in the iPhone's settings. Open the app | It still asks for the passcode | Blocks | |
| **N-07** Phone alerts card | With alerts never turned on, open Home, tap Turn on and allow. On another account, close the card | It asks once only, the iPhone asks after the tap, and the card does not return | Should pass | |

## After the tests

- [ ] About a day later, read the end of **MT-13** and write the result: ____________________
- [ ] Remove the sandbox account from the iPhone.
- [ ] The Rwandan SIM's real messages are in the Test account now. Erase it with
      `--teardown` once the pictures are taken.

## If there is time (not mandatory)

| Test | Do | Result |
|---|---|---|
| **MT-22** Export | Settings > Delete account > Export my data. The file opens and holds only this account's records | |
| **MT-25** Permissions refused | iPhone in French. Refuse camera, photos, alerts and Face ID. Each screen explains and still works | |
| **MT-26** VoiceOver | Sign in, add an entry, change the paying account, change Space. Every control has a name | |
| **MT-27** Largest text, dark mode | Home, Add, Plan & billing, Settings. Nothing cut off or overlapping | |

## Sign-off

| | Name | Date |
|---|---|---|
| All 26 mandatory tests, U-02 to U-08 and N-01 to N-07 passed on the build named above | | |

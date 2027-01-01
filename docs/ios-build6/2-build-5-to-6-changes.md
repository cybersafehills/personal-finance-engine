# 2. Changes from Build 5 to Build 6

**BUILD 6 SOURCE CONSOLIDATED.** Candidate: `main` at `6ff89e4fdd559ecf54835e80185814037e9ca6e1`. It holds ten merged pull requests since Build 5: 337 files, of which 157 are in the app.

| Group | Change | Pull request | Build 5 | Build 6 | Risk | In the build | Test |
|---|---|---|---|---|---|---|---|
| Corrected | AI Insights saves on Allow | #550 | Lost when leaving the app | Stays on | Medium | Yes | N-08 |
| Corrected | Plan page explains a purchase held by another account | #550 | Showed Free, no reason | Says why | Low | Yes | MT-13 |
| Corrected | No Classic flash in Minimal; syncing no longer runs on each page | #551 | Flashed; synced often | Calm | Medium | Yes | B6-T01, T02 |
| Corrected | The sent card closes after 30 seconds | #551 | Stayed | Closes | Low | Yes | B6-T03 |
| New | Government services and Irembo bill codes | #551, #552 | Absent | Page and dialler | Medium: codes never dialled for real | Yes | B6-T04 |
| Payments | Codes, fees and lists come from the console | #552, #555 | Fixed in the app | Changed without an app update | Medium | Yes, and server | B6-T05 |
| New | Add wallet; save own bank number; balance question | #554 | Absent | Works in the simulator | Medium | Yes, and database | B6-T06, T07 |
| Subscriptions | See plans beside the button; one wallet on Free | #554 | Message only | Opens the plans | Medium | Yes, and database | B6-T08 |
| Automatic Tracking | General bank reader, and the right wallet | #554, #556 | MTN mostly | Many banks | High: no real bank text seen | Server | N-12 |
| Corrected | A message cut off while being read is read again | #557 | Could be lost | Read again | Low | Server | None |
| Corrected | Spaces, AI limit of 5 an hour, legal links at sign-up | #558 | Missing | Present | Low | Yes, and database | B6-T09, T10 |
| Privacy | Purchase History also used for Analytics | #558, #553 | Not declared | Declared in the app | Medium: Apple's page must match | Yes | B6-01 |
| iPhone settings | Error-report library added, switched off | #558 | Absent | No iPhone part of it in the app | Low | Yes | None |
| Display | Classic and Minimal kept apart on Pay and Home | #560 | Could mix | One style | Medium | Yes | B6-T11 |
| Display | Independence line; new setup pictures; build number 6 | #553 | Absent | Present | Low | Yes | B6-T12, T13 |
| Website only | Published codes, limits and amounts | #555 | Old values | Live | Low | No | None |

Nothing changed in sign-in, encryption, app lock, account deletion, support, credits prices, phone alerts or Apple purchase code. The iPhone permissions, widgets, Siri actions and build profile are the same.

## Review of these changes

No P0, P1 or P2 was found in the app changes. Four P3 were (report 4). Two other P2 are older: B6-02 is in server code, B6-03 is in the app since before Build 5.

## What was left out

| Work | State | Decision |
|---|---|---|
| #422, 423, 425, 426, 400, 409, 413, 531, 290, 312, 316, 318 to 320, 324 | Their content is on `main` | Nothing to do |
| #428 | Replaced by database update `20270312000000` | Do not merge |
| #487 | Replaced by later plan work | Do not merge |
| Branch with commit `02e4c06a` | The Build 5 correction | Included in pull request 561 |
| `fix/b4-09-accessibility`, `check/b4-large-text` | Unfinished | After 1.0 |
| Shortcut 3.3 file, in another working folder | Not published | Owner decides; hidden in Build 6 |
| 11 unsaved text files of the Build 4 submission, in another working folder | Partly out of date; the only copy | Keep; not needed for the build |
| 16 old working folders that no longer exist, older saved stashes | Contents not all known | Left alone; nothing in them was shown to belong to 1.0 |

Nothing was deleted. This review created one branch, `docs/ios-build-6-certification`, with records only. No app code was changed.

## Features in the app

| Feature | State in Build 6 | Proof so far |
|---|---|---|
| Sign-up, sign-in, two-step, app lock | On | Tests; sign-in seen in the simulator |
| Home, entries, search, categories, wallets | On | Tests; seen in the simulator |
| Budgets, goals, reports, statements | On, by plan | Tests |
| Pay, eKash, Scan to pay, airtime, codes | On; opens the dialler, never pays by itself | Tests; pages seen |
| Government services | On | Page seen; codes never dialled for real |
| Electricity and water bills | Hidden until a code is published | Tests |
| Automatic Tracking | On; Shortcut 3.3 hidden | Real MTN messages; no real Airtel or bank message |
| AI Insights | On for Personal Plus and higher, after permission | Simulator |
| Plans and Apple purchases | On; four plans | Server record of test purchases |
| Buying credits | Off | Live setting |
| Household and business Spaces | On, by plan | Tests |
| Widgets, Siri, controls, phone alerts | On | Tests; not on an iPhone with Build 5 |
| Offline use | On | Simulator; slow start, B6-03 |
| Error reports to Sentry | Off | Not set |

# 3. Scorecard

The same 12 categories, weights and 99 checks as before. 100 is proven where it will run, 75 proven by tests or a live read, 50 partly proven, 25 a large gap, 0 not run or missing. A test that was not run is 0.

| Category | Weight | A: before Build 4 | B: after Build 4 | C: now, checked independently | D: after today's work | D, weighted |
|---|---|---|---|---|---|---|
| Security, authentication and isolation | 12 | 61.1% | 66.7% | 66.7% | 66.7% | 8.00 |
| Core functionality | 12 | 56.2% | 68.8% | 68.8% | 68.8% | 8.25 |
| Financial accuracy | 10 | 62.5% | 67.5% | 67.5% | 67.5% | 6.75 |
| Privacy | 10 | 55.6% | 61.1% | 58.3% | 58.3% | 5.83 |
| Apple App Review compliance | 10 | 39.6% | 43.8% | 47.9% | 47.9% | 4.79 |
| Stability and performance | 10 | 32.1% | 35.7% | 32.1% | 32.1% | 3.21 |
| Subscriptions, credits and monetization | 8 | 46.9% | 62.5% | 65.6% | 65.6% | 5.25 |
| Backend and production | 8 | 40.6% | 78.1% | 78.1% | 78.1% | 6.25 |
| Native iOS | 6 | 33.3% | 79.2% | 62.5% | 62.5% | 3.75 |
| UI, UX and accessibility | 6 | 45.8% | 58.3% | 58.3% | 58.3% | 3.50 |
| App Store Connect and review materials | 5 | 25.0% | 28.6% | 42.9% | 42.9% | 2.14 |
| Testing, CI and release management | 3 | 50.0% | 100.0% | 50.0% | 90.0% | 2.70 |
| **Overall** | **100** | **47.6%** | **61.0%** | **59.2%** | **60.4%** | **60.43** |

| Evidence, 99 checks | Fully proven (100) | Partly proven (25 to 75) | Not run or missing (0) |
|---|---|---|---|
| B | 22 | 61 | 16 |
| C | 10 | 76 | 13 |
| D | 13 | 73 | 13 |


## How much closer are we

**About 13 points closer than before Build 4, and no closer than when Build 4 finished.** D leaves out GitHub's checks on the final code; if all pass, it rises by 0.15. The App Store text moved forward. The new source took back some proof, because Build 5 has not been built. Only a signed Build 5, iPhone tests and the App Store pages can raise the score now.

| Category | Change from B to D | Why |
|---|---|---|
| Native iOS | Down 16.7 | Signed-app proof belongs to Build 4, not to the new code |
| Stability and performance | Down 3.6 | Safari website failures counted |
| Privacy | Down 2.8 | The manifest changed and is not yet in a signed app |
| Testing and release management | Down 10.0 | The tag and the checks on the final code are still to come |
| App Store Connect | Up 14.3 | Text, notes and country entered |
| Apple compliance | Up 4.1 | Notes, subscriptions and listing moved forward |
| Subscriptions | Up 3.1 | Products advanced; one sandbox purchase is on the server |

**Every category is under 95%.** No iPhone test is recorded, which holds back most of them. For each:

| Category | What else it needs |
|---|---|
| Security | Sign-out, lock and two-person alert tests; safer console dial-code functions |
| Core functionality | A real message for each provider; payment and add tests |
| Financial accuracy | The money tests on an iPhone; every automated test already passes |
| Privacy | Three App Privacy entries; one real account deletion |
| Apple compliance | Reviewer sign-in, Build 5 attached, seller question, encryption answer |
| Stability | Update, poor network, speed and memory; crash alerts |
| Subscriptions | Restore, change, cancel and expiry; six review pictures |
| Backend | A proven restore from backup; a proven uptime alert |
| Native iOS | A signed Build 5; widgets, Siri and controls |
| UI and accessibility | VoiceOver and large text on an iPhone; text stops growing at 125% |
| App Store Connect | Build, pictures, sign-in, App Privacy |
| Testing and release | The final tag, and GitHub's checks counted on the final code |

**The score does not decide.** Missing sign-in, the wrong build, missing subscription pictures, the privacy answers and missing iPhone tests each block submission alone.

## Every check

| Category | Check | A | B | C | D | Evidence for C |
|---|---|---|---|---|---|---|
| Security, authentication and isolation | Sign-up and sign-in with emailed codes | 50 | 75 | 75 | 75 | Live code length now 6, read back; website and app match (24 Dec evidence; no change found) |
| Security, authentication and isolation | Two-step verification and sessions | 75 | 75 | 75 | 75 | Database and app tests (24 Dec evidence; no change found) |
| Security, authentication and isolation | App lock, also after Face ID is removed (D3) | 75 | 75 | 75 | 75 | Tests; phone check outstanding (24 Dec evidence; no change found) |
| Security, authentication and isolation | Each person sees only their own Spaces | 75 | 75 | 75 | 75 | Database access tests, 23 Dec (24 Dec evidence; no change found) |
| Security, authentication and isolation | Saved data encrypted; removed at sign-out | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Security, authentication and isolation | Phone alerts reach only the right person (D2) | 50 | 75 | 75 | 75 | Late sign-in race fixed with a test (24 Dec evidence; no change found) |
| Security, authentication and isolation | Package security audits | 100 | 100 | 100 | 100 | Three audits pass on GitHub (24 Dec evidence; no change found) |
| Security, authentication and isolation | Console dial-code functions | 50 | 50 | 50 | 50 | Older functions still open to some staff roles (24 Dec evidence; no change found) |
| Security, authentication and isolation | iPhone security tests (MT-02, 03, 18, 21) | 0 | 0 | 0 | 0 | Not run |
| Core functionality | Add, categorise and search entries | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Core functionality | Remove a wrong entry | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Core functionality | Budgets and goals | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Core functionality | Sign-up questions | 50 | 75 | 75 | 75 | Country and currency removed; seen in the simulator (24 Dec evidence; no change found) |
| Core functionality | Statement import without phone pairing | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Core functionality | Automatic Tracking | 50 | 50 | 50 | 50 | 21 of 21 live messages read since #546; 63 older ones never read; no live Airtel, bank or unsure message yet |
| Core functionality | Pay and dial codes | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Core functionality | Utilities | 25 | 75 | 75 | 75 | Bills with no live code are now hidden; tests (24 Dec evidence; no change found) |
| Core functionality | Offline start and edits | 50 | 75 | 75 | 75 | Simulator today: started offline over saved data, added 5,000, survived a restart once |
| Core functionality | Household and business Spaces | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Core functionality | Website version the app needs is live | 50 | 100 | 100 | 100 | Live at 18037286; only 4 cosmetic lines behind |
| Core functionality | iPhone core tests | 0 | 0 | 0 | 0 | Not run |
| Financial accuracy | Amounts typed with dots, commas or spaces | 75 | 75 | 75 | 75 | Tests, and 5.000 read as RWF 5,000 in the simulator today |
| Financial accuracy | Same payment not counted twice | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Financial accuracy | Totals return after removing an entry | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Financial accuracy | Own transfers are not income or spending | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Financial accuracy | Statement over captured messages | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Financial accuracy | Hand-set balance stays | 75 | 75 | 75 | 75 | Tests; fix live on the website since 21:42 (24 Dec evidence; no change found) |
| Financial accuracy | Phone and website totals agree | 75 | 75 | 75 | 75 | Tests; fixes live since 21:42 (24 Dec evidence; no change found) |
| Financial accuracy | A payment removed elsewhere stops counting offline | 25 | 75 | 75 | 75 | Fixed with tests (24 Dec evidence; no change found) |
| Financial accuracy | Offline entries sent once only | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Financial accuracy | iPhone money tests (MT-04 to 06, 09) | 0 | 0 | 0 | 0 | Not run |
| Privacy | Privacy policy live | 100 | 100 | 100 | 100 | Read live (24 Dec evidence; no change found) |
| Privacy | App Privacy answers match the app | 25 | 25 | 25 | 25 | Three gaps: the app now declares 15 types, Apple shows 13 |
| Privacy | Consent before a bill is read by AI | 75 | 75 | 75 | 75 | Tests; live since 21:42 (24 Dec evidence; no change found) |
| Privacy | Notice before message capture | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Privacy | Privacy manifest | 75 | 100 | 75 | 75 | Changed since Build 4; not yet inside a signed build |
| Privacy | Account deletion | 50 | 50 | 50 | 50 | Built; never run for real (24 Dec evidence; no change found) |
| Privacy | Only needed questions at sign-up | 50 | 75 | 75 | 75 | Two questions removed (24 Dec evidence; no change found) |
| Privacy | No amounts in alerts or on the lock screen | 50 | 50 | 50 | 50 | Tests; phone check outstanding (24 Dec evidence; no change found) |
| Privacy | iPhone privacy tests (MT-20, 23, 24) | 0 | 0 | 0 | 0 | Not run |
| Apple App Review compliance | 2.1 Reviewer can sign in | 0 | 0 | 25 | 25 | Notes and contact entered; user name and password empty; a placeholder is still in the notes |
| Apple App Review compliance | 2.1 Finished build attached | 0 | 0 | 0 | 0 | Expired Build 2 attached (24 Dec evidence; no change found) |
| Apple App Review compliance | 2.1(b) Subscriptions complete | 25 | 25 | 50 | 50 | Rwanda, names and notes entered; no review pictures |
| Apple App Review compliance | 2.3 Accurate listing | 25 | 25 | 50 | 50 | English text entered; old pictures and preview |
| Apple App Review compliance | 3.1 Purchase screens | 75 | 75 | 75 | 75 | Price, renewal, restore and terms shown (24 Dec evidence; no change found) |
| Apple App Review compliance | 3.2.1(viii) Individual seller | 25 | 25 | 25 | 25 | Owner and lawyer (24 Dec evidence; no change found) |
| Apple App Review compliance | 4.5.4 Phone alerts | 50 | 75 | 75 | 75 | One real alert seen on Build 3; registration fixed (24 Dec evidence; no change found) |
| Apple App Review compliance | 5.1.1(v) Account deletion in the app | 50 | 50 | 50 | 50 | Not rehearsed (24 Dec evidence; no change found) |
| Apple App Review compliance | 5.1.2(i) Consent for outside AI | 75 | 75 | 75 | 75 | AI Insights asks first since #545; the 24 Dec mark was too high while B4-29 was open |
| Apple App Review compliance | 2.5.16 Widgets and Siri | 50 | 50 | 50 | 50 | Not run on an iPhone (24 Dec evidence; no change found) |
| Apple App Review compliance | Current Apple tools | 75 | 100 | 75 | 75 | Proven on Build 4; Build 5 not built |
| Apple App Review compliance | Encryption answer | 25 | 25 | 25 | 25 | Owner to confirm (24 Dec evidence; no change found) |
| Stability and performance | Full automated test suites | 75 | 100 | 75 | 75 | All blocking suites pass; 8 Safari website tests fail in a step that does not block |
| Stability and performance | Page errors recover without closing the app | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Stability and performance | No crashes in TestFlight | 75 | 75 | 75 | 75 | Build 4: 38 sessions, 3 installs, none reported |
| Stability and performance | Update from Build 3 over saved data | 0 | 0 | 0 | 0 | Not run |
| Stability and performance | Poor network and interruption (MT-29) | 0 | 0 | 0 | 0 | Not run |
| Stability and performance | Launch time and memory on an iPhone | 0 | 0 | 0 | 0 | Not measured |
| Stability and performance | Crash alerts | 0 | 0 | 0 | 0 | None beyond Apple's own reports (24 Dec evidence; no change found) |
| Subscriptions, credits and monetization | Apple purchase code tests | 75 | 75 | 75 | 75 | 18 of 18 run again today on the candidate |
| Subscriptions, credits and monetization | Server checks before giving a plan | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Subscriptions, credits and monetization | Plans end and return correctly | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| Subscriptions, credits and monetization | Plan limits live | 75 | 75 | 75 | 75 | four_plan_enabled is on, read live (24 Dec evidence; no change found) |
| Subscriptions, credits and monetization | Four plans, prices decided | 50 | 100 | 75 | 75 | Four plans decided 23 Dec; the new assignment repeats the older three-plan text, so confirm once |
| Subscriptions, credits and monetization | Products in App Store Connect | 25 | 25 | 50 | 50 | Six ready except pictures; one read back today |
| Subscriptions, credits and monetization | Billing upkeep jobs | 0 | 75 | 75 | 75 | Scheduled; first runs succeeded and changed nothing (24 Dec evidence; no change found) |
| Subscriptions, credits and monetization | Buy, restore, change, cancel on an iPhone | 0 | 0 | 25 | 25 | One sandbox purchase renewed on 23 and 24 Dec on the server; restore, change, cancel and expiry not proven |
| Backend and production | Database matches the code | 75 | 100 | 100 | 100 | 273 of 273 live |
| Backend and production | Website deployed | 50 | 100 | 100 | 100 | 8f5dbb42 (24 Dec evidence; no change found) |
| Backend and production | Console and public site deployed | 25 | 100 | 100 | 100 | Same code as 8f5dbb42 (24 Dec evidence; no change found) |
| Backend and production | Scheduled jobs running | 75 | 100 | 100 | 100 | 21 jobs; new ones seen running (24 Dec evidence; no change found) |
| Backend and production | Build service points to the live database | 0 | 100 | 100 | 100 | Read today (24 Dec evidence; no change found) |
| Backend and production | Way back for each deployment | 50 | 75 | 75 | 75 | Addresses recorded (24 Dec evidence; no change found) |
| Backend and production | Uptime check | 50 | 50 | 50 | 50 | Runs; alert not proven (24 Dec evidence; no change found) |
| Backend and production | Backup restore proven | 0 | 0 | 0 | 0 | No evidence (24 Dec evidence; no change found) |
| Native iOS | App settings and version | 75 | 100 | 75 | 75 | Set to 5 in source; not in a signed build |
| Native iOS | Widget and Siri code checks | 75 | 75 | 75 | 75 | Pass (24 Dec evidence; no change found) |
| Native iOS | Compile of the exact final code | 50 | 100 | 75 | 75 | iPhone native code unchanged since Build 4; app bundle made today |
| Native iOS | New signing for the widget | 0 | 100 | 100 | 100 | App Group and lock-screen protection in the signature (24 Dec evidence; no change found) |
| Native iOS | Signed build inspected | 0 | 100 | 50 | 50 | Build 4 inspected again; Build 5 does not exist |
| Native iOS | Widgets, Siri, controls on an iPhone | 0 | 0 | 0 | 0 | Not run |
| UI, UX and accessibility | English and French complete | 75 | 75 | 75 | 75 | Tests (24 Dec evidence; no change found) |
| UI, UX and accessibility | No button leads nowhere | 25 | 75 | 75 | 75 | 365 links checked against 109 screens in source; Utilities fixed; not tapped on a phone (24 Dec evidence; no change found) |
| UI, UX and accessibility | Light and dark | 75 | 75 | 75 | 75 | Simulator (24 Dec evidence; no change found) |
| UI, UX and accessibility | VoiceOver | 50 | 50 | 50 | 50 | Tests; no pass on a phone (24 Dec evidence; no change found) |
| UI, UX and accessibility | Large text | 25 | 25 | 25 | 25 | Capped at 125% (24 Dec evidence; no change found) |
| UI, UX and accessibility | Glass docks | 25 | 50 | 50 | 50 | Simulator only (24 Dec evidence; no change found) |
| App Store Connect and review materials | Build attached | 0 | 0 | 0 | 0 | Expired Build 2 (24 Dec evidence; no change found) |
| App Store Connect and review materials | Listing text | 25 | 25 | 75 | 75 | English read back; French per the 24 Dec record |
| App Store Connect and review materials | Screenshots | 0 | 0 | 0 | 0 | Old look (24 Dec evidence; no change found) |
| App Store Connect and review materials | Reviewer account and notes | 0 | 0 | 25 | 25 | Notes only |
| App Store Connect and review materials | App Privacy | 25 | 25 | 25 | 25 | Three gaps |
| App Store Connect and review materials | Countries | 25 | 50 | 75 | 75 | One country, read live; the 24 Dec record says Rwanda |
| App Store Connect and review materials | Agreements, tax, age rating, contact | 100 | 100 | 100 | 100 | Read live (24 Dec evidence; no change found) |
| Testing, CI and release management | Checks on GitHub | 75 | 100 | 75 | 75 | Pass on 6427129c; the Build 5 commit had not run |
| Testing, CI and release management | One named, frozen candidate | 25 | 100 | 25 | 75 | No Build 5 candidate existed; now a named branch, tag after merge |
| Testing, CI and release management | Change inventory | 25 | 100 | 50 | 100 | Stopped at Build 4; now covers Build 5 |
| Testing, CI and release management | iPhone test sheets | 75 | 100 | 75 | 100 | Named Build 4; Build 5 sheet written |
| Testing, CI and release management | One current ledger | 50 | 100 | 25 | 100 | Said no Build 4 exists; updated |

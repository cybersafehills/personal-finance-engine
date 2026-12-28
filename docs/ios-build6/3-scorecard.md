# 3. Scorecard

**73.6% on 28 December, once the owner confirmed the encryption answer; 73.2% when Build 7 was attached to the App Store version; 72.4% when both budget fixes passed on it; 72.2% with the subscription pictures, 71.7% earlier that day. It was 63.7% on 27 December, 60.4% before that, and the target is 95%.** The same 12 categories, weights and 99 checks. 100 is proven where it runs, 75 has only a small gap or is proven by tests, 50 is partly proven, 25 is a large gap, 0 is not run or missing.

- **A:** before Build 4. **B:** after Build 4.
- **C:** the last recorded score, 25 December, just before Build 5 was made. No later score exists.
- **D:** today, before these records. **E:** once these records are merged (pull request 561). Until then D is the true score. No app code differs between them.
- **F:** 28 December, after the iPhone tests of Build 6 and the three checks of Build 7. A check the owner accepted on his own word counts as 50. If those six were counted as not run, the score would be 68.7%; as almost proven, 73.9%. The subscription pages were read again on 28 December; the rest of App Store Connect was last read on 27 December.

| Category | Weight | A | B | C | D | E | E, weighted | F |
|---|---|---|---|---|---|---|---|---|
| Security, authentication and isolation | 12 | 61.1% | 66.7% | 66.7% | 66.7% | 66.7% | 8.00 | 72.2% |
| Core functionality | 12 | 56.2% | 68.8% | 68.8% | 68.8% | 68.8% | 8.25 | 75.0% |
| Financial accuracy | 10 | 62.5% | 67.5% | 67.5% | 65.0% | 65.0% | 6.50 | 70.0% |
| Privacy | 10 | 55.6% | 61.1% | 58.3% | 61.1% | 61.1% | 6.11 | 80.6% |
| Apple App Review compliance | 10 | 39.6% | 43.8% | 47.9% | 58.3% | 58.3% | 5.83 | 75.0% |
| Stability and performance | 10 | 32.1% | 35.7% | 32.1% | 32.1% | 32.1% | 3.21 | 50.0% |
| Subscriptions, credits and monetization | 8 | 46.9% | 62.5% | 65.6% | 75.0% | 75.0% | 6.00 | 78.1% |
| Backend and production | 8 | 40.6% | 78.1% | 78.1% | 78.1% | 78.1% | 6.25 | 78.1% |
| Native iOS | 6 | 33.3% | 79.2% | 62.5% | 62.5% | 62.5% | 3.75 | 87.5% |
| UI, UX and accessibility | 6 | 45.8% | 58.3% | 58.3% | 58.3% | 58.3% | 3.50 | 58.3% |
| App Store Connect and review materials | 5 | 25.0% | 28.6% | 42.9% | 71.4% | 71.4% | 3.57 | 85.7% |
| Testing, CI and release management | 3 | 50.0% | 100.0% | 90.0% | 60.0% | 90.0% | 2.70 | 95.0% |
| **Overall** | **100** | **47.6%** | **61.0%** | **60.4%** | **62.8%** | **63.7%** | **63.68** | **73.6%** |

| Evidence, 99 checks | Fully proven (100) | Partly proven (25 to 75) | Not run or missing (0) |
|---|---|---|---|
| C | 13 (13%) | 73 (74%) | 13 (13%) |
| D | 12 (12%) | 77 (78%) | 10 (10%) |
| E | 15 (15%) | 74 (75%) | 10 (10%) |
| F | 26 (26%) | 70 (71%) | 3 (3%) |

The three checks still at zero: launch time and memory on an iPhone, crash alerts, and the backup restore.

## Why each category moved, and what 95% needs

| Category | Since C | Still needed |
|---|---|---|
| Security, authentication and isolation | Unchanged | iPhone lock, sign-out and alert tests; B4-14 |
| Core functionality | Unchanged | iPhone tests; real Airtel and bank messages |
| Financial accuracy | Down 2.5: B6-02 found | Fix B6-02; iPhone money tests |
| Privacy | Up 2.8: App Privacy published, one entry short | B6-01; one real deletion |
| Apple App Review compliance | Up 10.4: sign-in, pictures and notes done | Final build, seller answer, encryption |
| Stability and performance | Unchanged | Update, poor network, speed, crash alerts |
| Subscriptions, credits and monetization | Up 9.4: a full test purchase cycle is on the server | Restore, change |
| Backend and production | Unchanged | A restore from backup; a proven alert |
| Native iOS | Unchanged | A signed Build 6; widgets and Siri on an iPhone |
| UI, UX and accessibility | Unchanged | VoiceOver and large text on an iPhone |
| App Store Connect and review materials | Up 28.6: pictures, sign-in, App Privacy, build attached | Final build |
| Testing, CI and release management | Records brought up to date | The tag; the Safari step |

**Real progress or better checking?** Mostly real: the store pages, reviewer sign-in and a full test purchase happened after C. The drop in financial accuracy is better checking, not new damage.

**Have repeated checks helped?** A little. Build 4's work added about 13 points. Two rounds of checking since added about 3. No report can add more; iPhone tests can.

## Gates

28 December: 8 pass, none fails, 5 are not proven. **Every gate must pass before submission, whatever the score.**

| Gate | State | Reason |
|---|---|---|
| No P0 | PASS | None found |
| No P1 | PASS | None open. Build 7 attached 28 December |
| No critical security failure | PASS | None found in tests or code |
| Money is right | NOT PROVEN | Tests pass; no iPhone result. B6-02 is known and does not fail this gate: see below |
| Apple's rules met | NOT PROVEN | Subscription pictures added 28 December. Encryption confirmed by the owner the same day. Seller is the owner's to settle |
| Reviewer can sign in | PASS | Owner's report on Build 5 |
| Account deletion works | NOT PROVEN | Schedule and cancel passed on Build 6. The final erasure has never run; one is due 27 January |
| Buy and restore work | NOT PROVEN | Restore not shown |
| Live services match | PASS | Read live |
| Build settings valid | PASS | Build 6 signed, inspected and accepted by Apple |
| Privacy answers match | PASS | Published 27 December |
| No critical iPhone failure | PASS | N-08 passed; both budget faults passed on Build 7. The rest is on the owner's word |
| Proof on the final app | NOT PROVEN | Build 7 is made and inspected and its three checks passed. The other rows were not run again on it |

**B6-02 and the money gate.** A bank can send two messages for one payment. The server joins them on purpose, otherwise such a payment would count twice. The price is a rare case: two equal payments within 15 minutes, each missing a different message, are kept as one. No such case has been seen, and bank messages are not yet proven at all (B5-03). It is therefore a P2 that must be fixed before the app promises bank tracking, and before public release. If a real payment is lost this way, it becomes a P1.

## By stage

| Stage | Checks | Proven | Partly | Failed | Not run | Readiness | Verdict | Left to do |
|---|---|---|---|---|---|---|---|---|
| Engineering | 32 | 4 | 28 | 0 | 0 | 76% | GO | iPhone proof; B4-14, B6-02 |
| Production | 8 | 5 | 2 | 0 | 1 | 78% | GO | Restore, alert |
| Build 6 | 7 | 1 | 6 | 0 | 0 | 75% | GO | Owner's yes |
| TestFlight tests | 64 | 0 | 0 | 0 | 64 | 0% | CONDITIONAL GO | Build 6; then report 6 |
| App Store Connect | 7 | 1 | 5 | 1 | 0 | 79% on 28 December | NO-GO | Final build |
| Submission | 13 | 6 | 0 | 2 | 5 | 6 of 13 gates | NO-GO | Every gate |
| Public launch | 11 | 2 | 3 | 2 | 4 | 2 of 11 areas | NO-GO | Report 7 |

"Checks" are the matching rows below, the gates above, the rows of report 6, or the areas of report 7. Stages share some checks, so do not add them up.

## Every check

| Category | Check | A | B | C | D | E | F | Evidence |
|---|---|---|---|---|---|---|---|---|
| Security, authentication and isolation | Sign-up and sign-in with emailed codes | 50 | 75 | 75 | 75 | 75 | 75 | Tests; sign-in in the simulator, 27 Dec |
| Security, authentication and isolation | Two-step verification and sessions | 75 | 75 | 75 | 75 | 75 | 75 | Database and app tests (earlier evidence, kept) |
| Security, authentication and isolation | App lock, also after Face ID is removed (D3) | 75 | 75 | 75 | 75 | 75 | 75 | Tests; phone check outstanding (earlier evidence, kept) |
| Security, authentication and isolation | Each person sees only their own Spaces | 75 | 75 | 75 | 75 | 75 | 75 | Database access tests, 23 Dec (earlier evidence, kept) |
| Security, authentication and isolation | Saved data encrypted; removed at sign-out | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| Security, authentication and isolation | Phone alerts reach only the right person (D2) | 50 | 75 | 75 | 75 | 75 | 75 | Late sign-in race fixed with a test (earlier evidence, kept) |
| Security, authentication and isolation | Package security audits | 100 | 100 | 100 | 100 | 100 | 100 | No high finding, 27 Dec; 22 moderate |
| Security, authentication and isolation | Console dial-code functions | 50 | 50 | 50 | 50 | 50 | 50 | Older functions still open to some staff roles (earlier evidence, kept) |
| Security, authentication and isolation | iPhone security tests (MT-02, 03, 18, 21) | 0 | 0 | 0 | 0 | 0 | 50 | MT-21 passed on Build 6; Owner accepted, 28 Dec for the rest |
| Core functionality | Add, categorise and search entries | 75 | 75 | 75 | 75 | 75 | 75 | Tests; bank account and balance saved in the simulator |
| Core functionality | Remove a wrong entry | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| Core functionality | Budgets and goals | 75 | 75 | 75 | 75 | 75 | 75 | Goals right; two budget faults seen on Build 6 (B6-10, B6-11), fixed and passed on Build 7 |
| Core functionality | Sign-up questions | 50 | 75 | 75 | 75 | 75 | 75 | Country and currency removed; seen in the simulator (earlier evidence, kept) |
| Core functionality | Statement import without phone pairing | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| Core functionality | Automatic Tracking | 50 | 50 | 50 | 50 | 50 | 75 | 8 MoMo messages became 8 records on Build 6; still no real Airtel or bank message |
| Core functionality | Pay and dial codes | 75 | 75 | 75 | 75 | 75 | 75 | Tests; own bank picked and filled in the simulator |
| Core functionality | Utilities | 25 | 75 | 75 | 75 | 75 | 75 | Bills with no live code are now hidden; tests (earlier evidence, kept) |
| Core functionality | Offline start and edits | 50 | 75 | 75 | 75 | 75 | 75 | Simulator: opens with no server and shows saved entries, but slowly (B6-03) |
| Core functionality | Household and business Spaces | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| Core functionality | Website version the app needs is live | 50 | 100 | 100 | 100 | 100 | 100 | 929f825d; nothing after it needs deploying |
| Core functionality | iPhone core tests | 0 | 0 | 0 | 0 | 0 | 50 | Owner accepted, 28 Dec; MT-07 and MT-08 passed on Build 7 |
| Financial accuracy | Amounts typed with dots, commas or spaces | 75 | 75 | 75 | 75 | 75 | 75 | Tests, and 5.000 read as RWF 5,000 in the simulator today (earlier evidence, kept) |
| Financial accuracy | Same payment not counted twice | 75 | 75 | 75 | 50 | 50 | 50 | Tests pass, but two real bank payments can be kept as one (B6-02) |
| Financial accuracy | Totals return after removing an entry | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| Financial accuracy | Own transfers are not income or spending | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| Financial accuracy | Statement over captured messages | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| Financial accuracy | Hand-set balance stays | 75 | 75 | 75 | 75 | 75 | 75 | Tests; fix live on the website since 21:42 (earlier evidence, kept) |
| Financial accuracy | Phone and website totals agree | 75 | 75 | 75 | 75 | 75 | 75 | Tests; fixes live since 21:42 (earlier evidence, kept) |
| Financial accuracy | A payment removed elsewhere stops counting offline | 25 | 75 | 75 | 75 | 75 | 75 | Fixed with tests (earlier evidence, kept) |
| Financial accuracy | Offline entries sent once only | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| Financial accuracy | iPhone money tests (MT-04 to 06, 09) | 0 | 0 | 0 | 0 | 0 | 50 | V-02 passed; Owner accepted, 28 Dec for the rest; B6-12 is open |
| Privacy | Privacy policy live | 100 | 100 | 100 | 100 | 100 | 100 | Read live (earlier evidence, kept) |
| Privacy | App Privacy answers match the app | 25 | 25 | 25 | 50 | 50 | 100 | Published 27 Dec with Analytics on Purchase History, and read back |
| Privacy | Consent before a bill is read by AI | 75 | 75 | 75 | 75 | 75 | 75 | Tests; live since 21:42 (earlier evidence, kept) |
| Privacy | Notice before message capture | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| Privacy | Privacy manifest | 75 | 100 | 75 | 75 | 75 | 100 | Read in the signed Build 6 |
| Privacy | Account deletion | 50 | 50 | 50 | 50 | 50 | 75 | Schedule and cancel passed on Build 6; a real one is due 27 January |
| Privacy | Only needed questions at sign-up | 50 | 75 | 75 | 75 | 75 | 75 | Two questions removed (earlier evidence, kept) |
| Privacy | No amounts in alerts or on the lock screen | 50 | 50 | 50 | 50 | 50 | 75 | One locked-screen alert on Build 6, no amount |
| Privacy | iPhone privacy tests (MT-20, 23, 24) | 0 | 0 | 0 | 0 | 0 | 50 | MT-23 passed; Owner accepted, 28 Dec for MT-20 and MT-24 |
| Apple App Review compliance | 2.1 Reviewer can sign in | 0 | 0 | 25 | 75 | 75 | 75 | Both fields saved; works on the owner's report. Repeat on Build 6 |
| Apple App Review compliance | 2.1 Finished build attached | 0 | 0 | 0 | 50 | 50 | 100 | Build 7 attached 28 Dec, and read back |
| Apple App Review compliance | 2.1(b) Subscriptions complete | 25 | 25 | 50 | 50 | 50 | 75 | Rwanda, names, notes and six review pictures in place, read back 28 Dec; not yet submitted |
| Apple App Review compliance | 2.3 Accurate listing | 25 | 25 | 50 | 75 | 75 | 75 | New text and pictures; the first is a drawn poster |
| Apple App Review compliance | 3.1 Purchase screens | 75 | 75 | 75 | 75 | 75 | 75 | Price, renewal, restore and terms shown (earlier evidence, kept) |
| Apple App Review compliance | 3.2.1(viii) Individual seller | 25 | 25 | 25 | 25 | 25 | 25 | Owner and lawyer (earlier evidence, kept) |
| Apple App Review compliance | 4.5.4 Phone alerts | 50 | 75 | 75 | 75 | 75 | 75 | One real alert seen on Build 3; registration fixed (earlier evidence, kept) |
| Apple App Review compliance | 5.1.1(v) Account deletion in the app | 50 | 50 | 50 | 50 | 50 | 75 | MT-23 passed on Build 6; never carried to the end |
| Apple App Review compliance | 5.1.2(i) Consent for outside AI | 75 | 75 | 75 | 75 | 75 | 100 | N-08 passed on Build 6, and saved on the server |
| Apple App Review compliance | 2.5.16 Widgets and Siri | 50 | 50 | 50 | 50 | 50 | 50 | Not run on an iPhone |
| Apple App Review compliance | Current Apple tools | 75 | 100 | 75 | 75 | 75 | 100 | Signed and accepted by Apple as Build 6 |
| Apple App Review compliance | Encryption answer | 25 | 25 | 25 | 25 | 25 | 75 | Owner confirmed, 28 Dec; every use comes from iOS, read in the code. The US yearly report is not settled |
| Stability and performance | Full automated test suites | 75 | 100 | 75 | 75 | 75 | 75 | Every blocking suite passes; 6 Safari website tests fail in a step that does not block |
| Stability and performance | Page errors recover without closing the app | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| Stability and performance | No crashes in TestFlight | 75 | 75 | 75 | 75 | 75 | 75 | Build 5: 67 sessions, 5 installs, none reported |
| Stability and performance | Update from Build 3 over saved data | 0 | 0 | 0 | 0 | 0 | 75 | Build 5 to 6 on the owner's iPhone: V-01 to V-05 and V-08 passed |
| Stability and performance | Poor network and interruption (MT-29) | 0 | 0 | 0 | 0 | 0 | 50 | Owner accepted, 28 Dec |
| Stability and performance | Launch time and memory on an iPhone | 0 | 0 | 0 | 0 | 0 | 0 | Not measured |
| Stability and performance | Crash alerts | 0 | 0 | 0 | 0 | 0 | 0 | Reporting is in the code but switched off, by choice |
| Subscriptions, credits and monetization | Apple purchase code tests | 75 | 75 | 75 | 75 | 75 | 75 | 18 of 18, 27 Dec |
| Subscriptions, credits and monetization | Server checks before giving a plan | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| Subscriptions, credits and monetization | Plans end and return correctly | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| Subscriptions, credits and monetization | Plan limits live | 75 | 75 | 75 | 75 | 75 | 75 | four_plan_enabled is on, read live (earlier evidence, kept) |
| Subscriptions, credits and monetization | Four plans, prices decided | 50 | 100 | 75 | 100 | 100 | 100 | Owner confirmed four again on 25 Dec |
| Subscriptions, credits and monetization | Products in App Store Connect | 25 | 25 | 50 | 50 | 50 | 75 | Six, texts and review pictures done, 28 Dec; Prepare for Submission |
| Subscriptions, credits and monetization | Billing upkeep jobs | 0 | 75 | 75 | 100 | 100 | 100 | Running with no failure, and an expiry was handled live |
| Subscriptions, credits and monetization | Buy, restore, change, cancel on an iPhone | 0 | 0 | 25 | 50 | 50 | 50 | Server shows buy, cancel, expiry, buy again and renewal. Restore and change not proven |
| Backend and production | Database matches the code | 75 | 100 | 100 | 100 | 100 | 100 | 277 of 277 live |
| Backend and production | Website deployed | 50 | 100 | 100 | 100 | 100 | 100 | 929f825d |
| Backend and production | Console and public site deployed | 25 | 100 | 100 | 100 | 100 | 100 | eb9e788e and 929f825d; one line behind in the console |
| Backend and production | Scheduled jobs running | 75 | 100 | 100 | 100 | 100 | 100 | 21 jobs, all succeeding |
| Backend and production | Build service points to the live database | 0 | 100 | 100 | 100 | 100 | 100 | Read today (earlier evidence, kept) |
| Backend and production | Way back for each deployment | 50 | 75 | 75 | 75 | 75 | 75 | Addresses recorded (earlier evidence, kept) |
| Backend and production | Uptime check | 50 | 50 | 50 | 50 | 50 | 50 | Set for every 5 minutes, but ran 6.5 hours apart on 27 Dec; alert not proven |
| Backend and production | Backup restore proven | 0 | 0 | 0 | 0 | 0 | 0 | No evidence (earlier evidence, kept) |
| Native iOS | App settings and version | 75 | 100 | 75 | 75 | 75 | 100 | Read in the signed Build 6 |
| Native iOS | Widget and Siri code checks | 75 | 75 | 75 | 75 | 75 | 75 | Pass (earlier evidence, kept) |
| Native iOS | Compile of the exact final code | 50 | 100 | 75 | 75 | 75 | 100 | Build 6 made and signed from its tag |
| Native iOS | New signing for the widget | 0 | 100 | 100 | 100 | 100 | 100 | App Group and lock-screen protection in the signature (earlier evidence, kept) |
| Native iOS | Signed build inspected | 0 | 100 | 50 | 50 | 50 | 100 | Build 6 inspected before upload |
| Native iOS | Widgets, Siri, controls on an iPhone | 0 | 0 | 0 | 0 | 0 | 50 | Owner accepted, 28 Dec |
| UI, UX and accessibility | English and French complete | 75 | 75 | 75 | 75 | 75 | 75 | Tests (earlier evidence, kept) |
| UI, UX and accessibility | No button leads nowhere | 25 | 75 | 75 | 75 | 75 | 75 | 365 links checked against 109 screens in source; Utilities fixed; not tapped on a phone (earlier evidence, kept) |
| UI, UX and accessibility | Light and dark | 75 | 75 | 75 | 75 | 75 | 75 | Simulator (earlier evidence, kept) |
| UI, UX and accessibility | VoiceOver | 50 | 50 | 50 | 50 | 50 | 50 | Tests; no pass on a phone (earlier evidence, kept) |
| UI, UX and accessibility | Large text | 25 | 25 | 25 | 25 | 25 | 25 | Capped at 125% (earlier evidence, kept) |
| UI, UX and accessibility | Glass docks | 25 | 50 | 50 | 50 | 50 | 50 | Simulator only (earlier evidence, kept) |
| App Store Connect and review materials | Build attached | 0 | 0 | 0 | 50 | 50 | 100 | Build 7, 28 Dec, and read back |
| App Store Connect and review materials | Listing text | 25 | 25 | 75 | 75 | 75 | 75 | English read back; French per the 24 Dec record (earlier evidence, kept) |
| App Store Connect and review materials | Screenshots | 0 | 0 | 0 | 75 | 75 | 75 | Ten in place; compare with Build 6 |
| App Store Connect and review materials | Reviewer account and notes | 0 | 0 | 25 | 75 | 75 | 75 | Both ready; repeat the sign-in on Build 6 |
| App Store Connect and review materials | App Privacy | 25 | 25 | 25 | 50 | 50 | 100 | Published 27 Dec, and read back |
| App Store Connect and review materials | Countries | 25 | 50 | 75 | 75 | 75 | 75 | One country, read live; the 24 Dec record says Rwanda (earlier evidence, kept) |
| App Store Connect and review materials | Agreements, tax, age rating, contact | 100 | 100 | 100 | 100 | 100 | 100 | Read live (earlier evidence, kept) |
| Testing, CI and release management | Checks on GitHub | 75 | 100 | 75 | 75 | 75 | 75 | All blocking checks pass on 6ff89e4f; Safari step fails |
| Testing, CI and release management | One named, frozen candidate | 25 | 100 | 75 | 75 | 75 | 100 | Tag ios-1.0.0-6 |
| Testing, CI and release management | Change inventory | 25 | 100 | 100 | 50 | 100 | 100 | Was a list of tests; report 2 now covers every change |
| Testing, CI and release management | iPhone test sheets | 75 | 100 | 100 | 75 | 100 | 100 | Build 6 sheet written |
| Testing, CI and release management | One current ledger | 50 | 100 | 100 | 25 | 100 | 100 | Called N-08 passed and had no Build 6; corrected |

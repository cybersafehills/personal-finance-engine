# 4. Apple's rules and the risk of rejection

[Apple's guidelines](https://developer.apple.com/app-store/review/guidelines/), last changed 16 October 2026, were read again on 27 December. App Store Connect was read the same day. **Nothing was changed in it.**

**Risk today: HIGH until the six subscriptions go in with the version.** Build 7 is attached. **After every step of report 6: MODERATE,** because a person sells a money app.

| Area | Rule | Evidence | Likelihood of rejection | If it happens | What to do | New build |
|---|---|---|---|---|---|---|
| App complete | 2.1(a) | Build 7 is in TestFlight and its three checks passed; it is attached to the version | Low | Rejected | None | No |
| Subscriptions | 2.1(b), 3.1.1, 3.1.2 | Six review pictures added 28 December. Price, period, renewal, restore and terms are shown | Low | Subscriptions not approved | Submit them with the app version | No |
| Privacy label | 5.1.1, 5.1.2 | Purchase History now lists Analytics | Low | Rejected, or a wrong public label | None: published 27 December | No |
| Outside AI | 5.1.2(i) | Names Anthropic and asks first | Low | Rejected | N-08 | No |
| Account deletion | 5.1.1(v) | In the app; 30-day wait explained; schedule and cancel passed on Build 6, 28 December; never carried through to the end | Low to moderate | Rejected | MT-23 | If it fails |
| Money app | 3.2.1(viii) | OneLedger holds and moves no money. The notes explain it | Moderate | Apple asks for a licence or a company account | Legal answer ready before submitting | No |
| Seller type | 5.1.1(ix) | Seller is a person; the rule expects a company for sensitive fields | Moderate | Asked to move to a company account | Owner and lawyer | No |
| Store pictures | 2.3.3 | The first picture is a drawn poster | Low to moderate | Asked to replace it | Have an app picture ready | No |
| Government services | None names government services; closest are 4.1(b) and 5.2.1 | Page says OneLedger is independent | Low to moderate | Asked for proof or a change | Owner decides if the review notes mention it | No |
| Reviewer access | 2.1(a) | Both fields saved; sign-in worked on Build 5 | Low | Rejected | Repeat MT-03 last | No |
| Dialler, SIM, Shortcuts | 2.1(a) | Need Rwanda and a real phone; the notes explain it | Low to moderate | Apple asks for a video | Record a short one if asked | No |
| iPhone settings | 2.5.16, tools | Xcode 27; minimum iOS 16.4 | Low | Upload refused | Inspect the signed app | No |

No chance of approval is given as a number: there is no evidence for one.

## App Store Connect

| Page | Found on 27 December | Needed |
|---|---|---|
| Version 1.0.0 | Prepare for Submission, Build 7, manual release | Done 28 December |
| Text and pictures | New text; ten pictures; no video | Compare with Build 6 |
| Support address | `/help` opens | Nothing |
| App Privacy | 15 types, published again 27 December | None; B6-01 is closed |
| Subscriptions | Six, English and French, Prepare for Submission. The group name is in English only. Six review pictures added 28 December | Submit with the app version |
| Grace period, Streamlined Purchasing | 3 days, all renewals, sandbox only (28 December); on | Done. Production is a later choice by the owner |
| Price and countries | Free; 1 of 175. The 24 December record names Rwanda | Keep |
| Mac and Vision Pro | Both off | Keep |
| Reviewer sign-in | Filled. The password was not looked at | Keep |
| Age, agreements | 16+ and active on 25 December; not read again | Look once before submitting |
| Accessibility labels | Not read | Optional |

## Findings

P0 0, P1 7, P2 16, P3 17. Closed since the last list: B4-02, B4-06, B4-07, B5-01, B5-02 and B4-28.

| ID | Severity | Finding | Evidence | How to see it | Effect on people | Apple | What closes it | Status | New build |
|---|---|---|---|---|---|---|---|---|---|
| B4-03 | P1 | Final build not attached | Build 5 attached | Version 1.0.0, Build | None | 2.1(a) | Build 7 attached 28 December | CLOSED | No |
| B4-04 | P1 | Six subscriptions have no review picture | App Store Connect, 27 Dec | Open any product | Nobody can buy | 2.1(b) | One picture each, from Build 6 | Closed 28 December: all six uploaded and still there after a reload | No |
| B4-05 | P1 | No iPhone evidence for the final app | Test sheet | Report 6 | Unknown faults | 2.1(a) | Run report 6 | Open | Yes |
| B4-29 | P1 | AI Insights was not kept (N-08) | Failed on Build 5; works in the simulator | Settings > Report schedule | Choice lost | 5.1.2(i) | N-08 on Build 6 | Fixed, not verified | Yes |
| B6-01 | P1 | App Privacy: Purchase History lacks Analytics | App says both; Apple shows one | Compare | Wrong label | 5.1.1, 5.1.2 | Published with the owner's yes, 27 December, and read back: Analytics and App Functionality, linked, no tracking | Closed | No |
| B6-02 | P2 | Two bank payments of the same amount within 15 minutes can be kept as one | `_shared/same-movement.ts`, by reading it: the first sends only a receipt, the second only an alert | Two such messages | One payment missing | None | PR #562: over 3 minutes apart, both are kept and marked. Closer ones can still join. Not merged or live | Fix ready | No |
| B6-03 | P2 | Slow opening when the server does not answer | Simulator, once each: logo for about 44 seconds; 13 when refused. Likely the retries in `SetupGate.tsx`; cause not confirmed. That file is the same in Build 5, which was not timed | Connected, but no answer | Looks frozen; then opens with saved entries | 2.1(a), unlikely | Remember that setup is finished and check behind the open app | Open | Yes |
| B6-04 | P2 | First store picture is a poster, and the Pay picture may be old | Pay has a new row of amounts | Compare | None | 2.3.3 | Owner kept the poster. Retake Pay from Build 6 | Open | No |
| B6-10 | P1 | Free plan: creating a budget never says a plan is needed | The server refuses a budget on Free (limit 0). `createDraftBudget` in `budget-lifecycle.ts` does not read that answer; creating a goal and activating a budget do. Seen on the owner's iPhone, 28 December | On Free: Plan > Create budget > Save as draft | The app says the save is not confirmed and offers Retry, which can never work. Nothing is saved or lost | 2.1(a), possible | Show the plan message and See plans, and drop the waiting draft. Needs a new build | Fix merged 28 December (PR #563, 01333f9f); passed on Build 7. CLOSED | No |
| B6-11 | P1 | Spending does not count in a budget made on the iPhone | A budget counts a category only after it is linked to Essentials, Investing, Emergency savings or Wants. Only the website has that page (`/budgets/categories`); the app has none, new Spaces start with no links, and the app does not say where to go. Seen on the owner's iPhone, 28 December | Create and activate a budget, add an expense with a category, open Plan | The budget stays at 0 used and says On track. A small note says the payment is not counted. The payment itself is right | 2.1(a), possible: budgets are part of paid plans | Let people link a category to a group in the app. Needs a new build. Until then the website page works | Fix merged 28 December (PR #565, 41e3c23c); passed on Build 7. CLOSED | No |
| B6-12 | P2 | A hand-added entry reported as saved never reached the server | Reported three times, 27 and 28 December (10,000 with a 250 fee; 20,000 in). Sync page: up to date, 0 waiting. Other hand-added entries did arrive. Cause not known: the form may have stopped at 'This may already be recorded', which saves nothing until confirmed | Add an expense of 10,000 with a 250 fee, tap Save, look at the screen | If it is a fault, an entry is lost | None | One picture of the screen after Save, then decide | Open, not proven | No |
| B5-03 | P2 | Little live proof for Airtel and banks | No real message | N-12 | Payments missed | 2.3.1 | N-12, or do not promise it | Open | Maybe |
| B5-04 | P2 | 63 stored messages never read | Live count | Live count | Payments may be missing | None | Count, then decide | Open | No |
| B4-11 | P2 | A person, not a company, sells a money app | Account type | Not applicable | None | 3.2.1(viii), 5.1.1(ix) | Legal advice | Owner decision | No |
| B4-13 | P2 | Account deletion never done for real | One test account scheduled by the owner, 28 December, due 27 January 2027 15:03 Kigali; the nightly job should erase it on 28 January at 05:15 | Live count | Unknown | 5.1.1(v) | MT-23 | Open | No |
| B4-14 | P2 | Older console dial-code functions need a stronger sign-in check | Earlier record | Source | Staff error | None | Database update before launch | Open | No |
| B4-15 | P2 | Water codes with a meter number fail safely | Earlier record | Source | Bill not paid | None | Do not publish one | Open | No |
| B4-16 | P2 | A dial number may hold letters | Earlier record | Source | Wrong dial | None | Digits only when publishing | Open | No |
| B4-17 | P2 | Grace period not set; Streamlined Purchasing on | App Store Connect, 27 Dec | Subscriptions | A purchase made outside the app may give no plan | 3.1.1 | Owner chose 3 days, sandbox only; set and read back 28 December. Streamlined Purchasing stays on: Apple lets it be turned off only for contingent pricing or win-back offers, and none is known here. Do not add either offer before the server can match a purchase made outside the app | CLOSED | No |
| B4-18 | P2 | Glass bars cannot be switched off remotely | Source | N-03 | A drawing fault needs a new build | None | N-03 | Open | Maybe |
| B4-19 | P2 | Text stops growing at 125% | `typography.ts` | Largest text | Hard to read for some | None | After 1.0 | Post-1.0 | Yes |
| B4-20 | P2 | No crash reports, no proven restore, slow uptime check | Reports off; no restore; check ran at 02:01 and 08:34 UTC | GitHub Actions | Slow recovery | None | Report 7 | Open | No |
| B4-21 | P2 | Encryption answer not confirmed | App says exempt | `app.json` | None | Export rules | Confirmed by the owner, 28 December, after the facts in the code were read again: HTTPS, Keychain and SQLCipher all use iOS encryption (`SQLCIPHER_CRYPTO_CC`). Rwanda only. Ask an adviser about the US yearly report; ask again before selling in France | CLOSED | No |
| B6-05 | P3 | Home can say Updating today's activity for ever | `insights-cache.ts` | One Home request fails | Confusing | None | Show it is unavailable | Post-1.0 | Yes |
| B6-06 | P3 | A missed background sync waits until the app is opened again | `OfflineProvider.tsx` | Stay in the app | Late update | None | Try again | Post-1.0 | Yes |
| B6-07 | P3 | Pay form empties the second time you leave it | Review | Leave Pay twice | Type again | None | Keep it | Post-1.0 | Yes |
| B6-08 | P3 | Save schedule can turn off AI Insights after a plan change | Server route | Change plan, save | Choice lost | None | Server fix | Post-1.0 | No |
| B6-09 | P3 | Switching off the whole app server does not hide Pay | Review | Not applicable | None today | None | Use the Pay switches | Accepted | No |
| B6-10 | P3 | Balance question does not scroll | Source | Small iPhone, large text | Button may be hidden | None | B6-T07 decides | Open | Maybe |
| B6-11 | P3 | Small line at sign-up is hard to read over the drawing | Simulator | Sign-up | Cosmetic | None | After 1.0 | Post-1.0 | Yes |
| B5-05 | P3 | No signal for over an hour: Please sign in again | Earlier evidence | N-13 | Confusing | None | After 1.0 | Post-1.0 | Yes |
| B5-06 | P3 | Check-message shows amounts even when hidden | `check-message.tsx` | Hide amounts | Less private | None | After 1.0 | Post-1.0 | Yes |
| B5-07 | P3 | Safari website tests fail | 27 Dec: 6 failed, 5 did not run | CI | Unknown for Safari | None | Repair | Post-1.0 | No |
| B5-08 | P3 | A message with no matching wallet is turned away | `ingest-momo` | Bank text, no bank wallet | Not recorded | None | Explain in setup | Post-1.0 | No |
| B5-09 | P3 | Finance is the first category | App Store Connect | App Information | None | May draw attention to 3.2.1(viii) | Owner chooses | Owner decision | No |
| B4-23 | P3 | Settings offers other countries and currencies | Source | Settings | Confusing | None | After 1.0 | Post-1.0 | Yes |
| B4-24 | P3 | Bill page can dial without a record | Source; cannot be reached today | None now | None now | None | Before any bill code is published | Open | Yes |
| B4-25 | P3 | Bill button always says Electricity | Earlier record | Hidden today | Wrong title | None | After 1.0 | Post-1.0 | Yes |
| B4-26 | P3 | A paused code can stay offline for 7 days | Earlier record | Source | Old code dialled | None | Shorten | Post-1.0 | No |
| B4-27 | P3 | Transactions label cut at large text | Earlier record | Large text | Cosmetic | None | After 1.0 | Post-1.0 | Yes |

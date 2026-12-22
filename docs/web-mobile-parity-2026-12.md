# Bringing the web app up to the mobile app (December 2026)

Goal: everything the phone app does should work on the web app
(app.oneledger.me), so people can use OneLedger while the mobile apps are not
yet released.

**Mobile baseline:** slices 1 to 4 were built from `preview/tracking-live` at
`c333c78` (30 Nov). From slice 5 the baseline is `main` at `8870061`, where the
mobile code is current.

**Status (21 December):** slices 1 to 7 are merged and live. Slice 8 is the list
of differences below. Items 1 to 9 are built on `claude/web-parity-slice8`
(not merged or live). Items 10 to 46 wait for a choice.
The "Web today" column below describes the web before slice 1.

**Why the web looked old before slice 1:** production web was deployed on 30 Nov, so this is not
mainly a missed deploy (the deployed commit was not checked). The newer design
and flows exist only in mobile code. The web already has most of the data layer.

**Rules for each slice**

- The web adopts the mobile page layout at phone width. Desktop keeps a wider grid.
- Web pages call `web/lib/*` directly. They do not call `/api/mobile/*`.
- A feature behind a server flag stays behind the same flag. Turning flags on in
  production is a separate decision.
- One pull request per slice.

## How far each row was checked

This list comes from reading the mobile screen outlines (titles, text, data calls)
and searching the web code. Home was also read line by line on both sides. Check
a row's screens in full before building it.

## Missing on the web

| Mobile feature | Web today | Slice |
|---|---|---|
| Home: recent three with "View all", spending breakdown, cash-flow trend, wallet boxes | Six recent rows; none of the other three | 1 |
| Home: quick transfer (people you paid before) | Missing | 1 |
| Home: budget ring on the balance card, budget forecast card, monthly-report banner | Budget status card only | 2 |
| Cash flow page (money in and out by month) | Missing | 1 |
| Pay: one receiver box that reads phone, merchant code or bank account | Separate forms per payment type | 3 |
| Pay: eKash to another network or a bank account | Missing | 3 |
| Pay: dial pad, one tap to prepare and dial, success sheet, payee card and step trail | Draft form, then a separate review | 4 |
| Save On offered during payment as a pop-up with a fee comparison | Present in an older layout (not compared in detail) | 4 |
| A page for one wallet: this month, activity, add transaction | `/wallets` list only | 5 |
| Goals on the Plan page | Goals on a separate page | 5 |
| Sender's profile photo on a received transfer | Server code only; no web display | 6 |
| Profile photo | No web display found | 6 |
| Save a payee while paying | No web action found | 3 |
| Guides and help (task walkthroughs) | Only connection set-up guides | 7 |
| Search box over the tools in More | Missing | 7 |
| My Banks (a bank's USSD functions in one place) | Missing: mobile first | - |

## On the web already, needing a layout or behaviour comparison

Transactions list (filter chips, wallet filter, lifetime totals), transaction
detail, inbox, notifications, categories and rules, budgets, people, bills,
reports, statements, payment requests (including paying one), payment activity,
templates, saved recipients, QR and poster scanning (the web reads QR; poster
text recognition was not confirmed), USSD directory, money outlook (web:
`/inbox/forecast`), insights, accounts, account sharing, statement import,
Spaces and members, report schedule, profile, plan, privacy, sign-in security,
appearance.

Several of these have newer mobile designs, so "on the web already" does not mean
they look or behave the same.

## Cannot work in a browser

| Mobile feature | What the web can do instead |
|---|---|
| Reading MoMo messages automatically (Android listener, iPhone Shortcut) | Keep the existing connection set-up pages; the phone still does the capture |
| App lock with fingerprint or face | Sign-in, two-step verification and privacy mode |
| Picking or saving phone contacts | Saved recipients |
| Offline ledger and sync queue | None; the web needs a connection |
| Push alerts | In-app notifications and email |
| Holding the Pay button for a shortcut | None needed |
| Opening the dialer | Works from a phone browser with a `tel:` link; on a computer, show the code to copy |

## Left out on purpose

"Design preview" and "Partner placement preview" are mobile preview screens.
Offers and partner placements are also left out until you ask for them.

## Features that depend on flags

Wallets and balance provenance, people and merchants, Insights (spending
breakdown and trends use its data), forecast, payment requests, Save On, fee
estimate, bills, statements, integrations and assisted pay each have their own
server flag, some limited to an allowlist. Shipping web code does not turn them
on.

## Waiting on unmerged mobile work

`preview/tracking-live` also changes server code that is not on `main`
(`web/shared/*`, account deletion and export endpoints, and refactors of
`web/lib/csv.ts`, `statement-import.ts`, `entitlements/plans.ts`,
`account-deletion.ts` and `account-data.ts`). Web slices avoid those files so the
two can merge without conflicts.

## Slices

1. **Home** (merged and deployed). Recent three with "View all", quick transfer,
   spending breakdown, six-month cash-flow chart, wallet boxes, and a new
   `/cash-flow` page with 1, 3, 6 and 12 months or custom dates.
   - Quick transfer needs assisted pay. Spending, the chart and `/cash-flow` need
     the Insights flag. Wallet boxes need balance provenance.
   - A quick-transfer link names a saved recipient or a past transaction, never a
     phone number.
   - The mobile currency chips are not copied: each currency gets its own block.
   - Mobile's pinned and collapsible sections are not copied.
2. **Home extras** (merged and deployed). Budget ring on the balance card,
   budget forecast card, monthly-report banner.
   - The forecast card replaces the "Budget status" card and now shows when no
     budget covers today. A finished month still offers the roll-over card.
   - Home and the Inbox now prefer the active budget that covers today.
   - The banner needs the statements flag. It opens that report (the phone opens
     the statements list) and stays hidden in that browser once opened.
   - The balance eye hides the ring's percent. Full privacy mode also hides the
     forecast amounts and progress bar.
   - Without currency chips, the forecast shows one budget; the ring appears
     only on wallet cards in that budget's currency.
3. **Pay: one receiver box** (merged and deployed). Paying a person, a bank
   account or a merchant from one box, eKash to another network or a bank,
   saving a payee while paying.
   - The receiver decides the route. A number on the paying SIM's network or a
     merchant code becomes a saved draft, reviewed on the next page as before.
     Another network or a bank account goes over eKash and **creates no draft**
     (the server would pick the receiver's network's send code). The code is
     shown to be checked, then dialled on a phone or copied on a computer.
   - The eKash code comes from the published directory entry `ekash-mtn-send`.
     If it is not published, the form says so. Airtel opens its own menu
     (`*500#`) with the steps written out, as on the phone.
   - Unclear, unfinished or invalid receivers block the button. A short
     phone-like merchant code needs a second press. Merchant codes from Airtel
     are refused.
   - The receiver logic is a port of the phone app's, with its tests case for
     case (`lib/pay/receiver.ts`, `lib/pay/ekash.ts`).
   - "Save this payee" saves a phone, a merchant code or a bank account. It
     never blocks a payment. Server-side checks for the merchant code and the
     account reference were added.
   - Kept: the "Send over eKash" capacity split for same-network numbers and
     merchant codes, note, category, budget, saved payees (now a picker) and
     recent payees (now one-tap chips that fill the name and number).
   - Bills, electricity, airtime and government keep their own form.
   - Only RWF mobile-money accounts can pay from this form.
   - Not copied: the dial pad, one-tap prepare and dial, Save On pop-up and
     success sheet (slice 4), phone-contact picking and the paying-account
     ownership rule for households.
4. **Pay: one-tap dial, pop-ups and the review page** (merged and deployed).
   - On a phone browser, the Prepare button also opens the dialer ("Prepare and
     dial · 5,000 RWF"). It dials only a brand-new draft with a valid code, a
     recent sign-in, no link-filled receiver and no Save On suggestion
     pending, and never twice: the request id changes with the receiver,
     account or amount, so a retry returns the old draft and does not dial. If
     the hand-off can't be recorded, the review page says the dialer was
     already opened. A computer, or a link-filled receiver, only prepares.
   - Save On is a banner above the button that opens a pop-up. Pressing the
     button with an unseen suggestion opens it instead of preparing. "Send as
     one transfer" appears only for fee-saving suggestions, never above the
     network's limit.
   - The review page has the step trail (Review, Dial, Confirm) and a payee
     card with initials and the full number.
   - A payment that just went through pops a success sheet. A tick and
     "Money sent" only when the provider's own message confirmed it; a payment
     you marked yourself gets a neutral mark and "Marked as sent". It is not
     shown for an old payment opened later, and once closed it stays closed in
     that browser. It offers Share and a link to choose a category on the
     matched transaction.
   - Quick amounts (500 to 10,000) under the amount box.
   - **Not built: the on-screen dial pad.** A phone browser already shows its
     own number keypad for these boxes. A pad pinned above the bottom bar would
     cover the form and the bar on a long page. This needs your decision.
   - Not copied: the split plan inside the success sheet (it stays on the
     page; close the sheet to reach it), choosing a category inside the sheet,
     and the profile-photo sharing control.
5. **Wallet page and goals on Plan** (merged and live).
   - New `/wallets/[id]`: the balance card, money in and out this month, the
     last 10 transactions and "Add transaction" with the wallet preselected.
     Wallet names and the Home wallet boxes open it.
   - The Plan page (`/budgets`) now shows the first two active goals, with a
     link to all goals.
   - Needs balance provenance. The month totals also need the Insights flag.
   - "View all" opens Transactions narrowed to that wallet (`?wallet=`). The
     Account filter there goes by financial source, which manual entries don't
     carry, so it would have left them out.
   - Not copied: sender photos in the activity list (slice 6).
6. **Profile and sender photos** (merged and live).
   - `/settings/profile` gets a "Make it yours" editor: initials, one of eight
     stickers or a photo, on one of five colours. The photo is cropped to the
     middle square and re-encoded as a 512 px JPEG in the browser, so the
     original and its metadata are never sent. The server re-checks that it is a
     JPEG of at most 512 KB, uploads it to the private `profile-avatars` bucket,
     saves the profile, then deletes the old object (the phone's order; a failed
     save removes the new upload). Names stay with the existing form.
   - The account button shows the avatar once it is customised. A plain account
     keeps the person icon (the phone shows initials), so existing screens and
     their screenshots do not change.
   - "Photos on payments" card with "Stop showing my photo on past payments",
     shown only when the photo is currently shared on a payment.
   - Incoming transactions linked to a payment request show the sender's photo,
     or initials, and "From <name>" when the name differs. This covers Home
     recent, Transactions, wallet activity and transaction detail. The lookup
     runs after the page renders, goes through the same access checks as the
     phone's endpoint, returns inline image data only (no URL, path or id),
     keeps nothing in browser storage and asks again on every load.
   - Needs `PROFILE_PHOTO_SHARING_ENABLED` and `PAYMENT_REQUESTS_ENABLED`.
     With either off nothing is requested and rows are unchanged.
   - **Not copied: the "Share my profile photo" switch on the payment review.**
     It belongs to paying someone's payment request, a path the web does not
     have: only the phone's API creates those payments. Building it means a
     web "pay a request" flow first. Until then a photo can only be shared from
     the phone.
   - Not copied: sender photos in the review queue.
   - The phone's crop box is not copied (the middle square is used).
7. **Guides and More search** (merged and live).
   - **Not copied: the phone's on-screen tour.** The phone moves a highlight
     and a coach card across its screens. The web has written guides instead:
     numbered steps with a link to each page. Building the tour means marking
     targets on most web pages.
   - `/guides` ("Guides & help", from More): the phone's five groups, search,
     and 25 guides rewritten for what the web pages show.
   - A guide is listed only when its page is: the shell and the guides now read
     one shared answer (`lib/more-gates.ts`). The phone shows unavailable
     guides greyed out; the web hides them.
   - Small fix on the way: More listed Bills, the USSD directory and Payment
     templates even when the page's own switch was off. It now reads those too.
   - More has a "Search tools" box over the visible entries, matching names and
     a few hidden words.
   - Not copied with the tour: Start/Resume/Replay progress, the welcome offer,
     the Home "A good place to start" card and the one-off suggestion cards.
   - No appearance guide (the web has no theme choice). The phone's app-lock
     guide became "Protect your sign-in".
8. Screen-by-screen comparison: see "Slice 8: what still differs" at the end.

## Checks run on slice 1 (1 December)

- `deno test` in `web/lib`: 1203 passed. Typecheck passed. Lint: no errors.
- Playwright `chromium-desktop` against a disposable local database with spare
  ports and some services left out: 201 passed, 1 skipped, 12 failed. A separate
  run of the failing spec files on the unchanged code failed the same 12. Six are
  screenshot tests with no macOS baseline. The other six (a 44px touch-target
  check, a scan sheet, a signup email, Space scoping, two household) probably
  come from this local setup, not from `main`; causes were not investigated. CI
  on the pull request decides.
- `e2e/home.spec.ts` covers the new Home and `/cash-flow` with sample data.
- CI's Linux Home screenshots (`home-*-linux.png`) will need regenerating on the
  branch with the "Generate e2e visual-regression baselines" workflow, because
  Home changed on purpose. Commit only the Home images.
- Not run: WebKit and Android projects, a real phone, production data.

## Checks run on slice 2 (1 December)

- `deno test` in `web/lib`: 1210 passed. Typecheck passed. Lint: no errors.
- `e2e/home.spec.ts` locally: 10 passed, including the ring, forecast, banner and
  both privacy states.
- Full `chromium-desktop` run locally: 203 passed, 1 skipped, 12 failed, in the
  same tests that failed locally on slice 1.
- Screenshots checked at 390px and 1280px in the light theme. The dark theme was
  not checked.
- With balance provenance off (a temporary local change), the single balance
  card with the ring and the ended-budget view were checked at 390px.
- Not rendered: wallets in more than one currency.
- The three Linux Home screenshots will need regenerating again.
- Not run: WebKit and Android projects, a real phone, production data.

## Checks run on slice 3 (1 December)

- `deno test` in `web/lib`: about 1230 passed, including the phone app's
  receiver and eKash tests ported case for case. Typecheck passed. Lint: no
  errors.
- New `e2e/pay-receiver.spec.ts` (every receiver kind, an Airtel payer, copying
  on a computer, the dialer on a phone, saving a payee, and a smoke test of the
  airtime and bill forms) plus the existing Pay and Home specs pass locally.
- Full `chromium-desktop` run, nothing else running: 218 passed, 1 skipped, 6
  failed. The six are the same ones that fail locally on the unchanged branch
  (touch-target check, scan sheet, signup email, Space scoping, two household).
  An earlier run while other work used the machine failed 18; the 12 extra
  passed when run alone.
- Checked by screenshot at 390px: the eKash code and the "phone or bank?" prompt.
- Not run: WebKit and Android projects, a real phone dialer, production data.
  The eKash code is a community-compiled entry that is not yet officially
  verified; the form shows the directory's own caution.

## Checks run on slice 4 (2 December)

- `deno test` in `web/lib`: 1233 passed. Typecheck passed. Lint: no errors.
- New `e2e/pay-dial.spec.ts` (a computer never dials; on an Android phone one
  tap dials once and the review page reads "Awaiting verification"; a double
  submit makes one draft and one dial; a link-filled receiver is not dialled),
  and the Pay specs updated for the pop-ups: 58 passed locally.
- Checked by screenshot at 390px: the Save On pop-up, the review page and the
  success sheet for a payment you marked yourself.
- A full `chromium-desktop` run was **not completed**: two attempts hit a
  heavily loaded machine, then the local Docker engine stopped responding mid-run
  (the local database became unreachable, so everything after failed with
  connection errors). It needs re-running once Docker is healthy. The slice's own
  specs and the previous slice's full run were clean.
- **Not testable here: whether a real phone's browser opens the dialer from a
  link after the server has answered.** If it doesn't, the review page is fully
  usable and nothing is lost, but it is untested on a real phone.

## Checks run on slice 5 (8 December)

- `deno test` in `web/lib`: 1269 passed. Build and typecheck passed. Lint: no
  errors.
- Checked by screenshot against a disposable local database: the wallet page on
  desktop and at phone width, the wallet list and Plan at phone width, and the
  preselected wallet on "Add transaction".
- New `e2e/wallet-page.spec.ts` was **not run locally** (no Playwright browsers
  on this machine); CI on the pull request runs it.
- Not checked: the dark theme, the balance eye and privacy mode on the wallet
  page and Plan goals, a real phone, production data.

## Checks run on slice 6 (9 December)

- `deno test` in `web/lib`: 1297 passed, including the phone's avatar tests
  ported (`lib/profile/avatar_test.ts`). Build, typecheck and lint pass (lint:
  4 warnings, no errors).
- Checked by eye against a disposable local database: choosing a sticker and a
  photo, the avatar in the account button after a reload, and the profile page
  at phone width. A 900 x 600 photo was stored as a 512 x 512 JPEG of about
  6.6 KB inside the person's own folder.
- Transactions with the photo flags on and no linked requests: rows unchanged.
- New `e2e/profile-avatar.spec.ts` has **not been run**; CI is its first run.
- **Not checked:** a sender photo actually appearing on a row. It needs a
  verified payment on a payment request, which could not be set up here (a
  stand-in for the lookup was declined). The server rules are covered by the
  existing `transfer_photos_test.ts` and migration tests; the new web code
  that shows the result is not exercised yet. The stop-sharing card with a
  real share, dark theme, a real phone and production data are also unchecked.

## Checks run on slice 7 (10 December)

- `deno test` in `web/lib`: 1302 passed. Build and typecheck pass (lint: 4
  warnings, no errors).
- 44 browser tests passed locally (guides, shell navigation, accessibility,
  people, bills) with only the flags CI has, against a disposable database, in
  the installed Chrome because Playwright's own browser is not on this machine.
- Phone width by eye: the More sheet clearly; the guide list and one guide only
  behind the fading splash screen. With payment requests off, its guide does
  not render.
- **Not checked:** desktop-width layout by eye, dark theme, every guide's
  wording against a populated account, a real phone, production.

## Slice 8: what still differs

Compared at `main` `fd08a755` (21 December) by reading both apps' code. Nothing
was run or viewed, so how screens look was not judged. The main claims were
spot-checked in the web code; check an item's screens before building it.
Open pull requests may change some of this: #332 and #333 (web sign-in and
sign-up), #485 and #492 (recurring payments), #496 and #497 (French on the phone).

Sizes: S is under a day of work, M a few days, L more. They are rough.

### A. Fix first (wrong or risky today)

Built on `claude/web-parity-slice8`. Not covered by item 2: the body of the
forecast notification, which names an amount.

1. Pending, reversed and cancelled transactions show as "Failed" with a zero
   amount. S
2. Full privacy mode leaves amounts visible on budgets, goals, forecast and
   statements. M
3. "Use" on a payment template fills in nothing. S
4. Space members show as "Member 1a2b3c4d" instead of names. S
5. No "are you sure" before: resume or stop sharing, archive an account or goal,
   activate a budget, make someone owner, cancel an invite, remove a saved payee,
   remove an authenticator, sign out other devices. S
6. Admins see role and remove controls on owner rows, and can pick "Owner" for
   someone; only an owner may do either. Admins do manage other members (the
   database allows it, although the phone offers that to owners only). S
7. You cannot create another Space while you are in a shared one. S
8. Statement import offers non-franc accounts that will be refused, and imports
   without a confirm step or money in and out totals. S
9. The account filter (and a wallet's "Transactions" link from the wallet card)
   misses manual entries. S

### B. Pay

10. No "Pay this person" on a person or merchant, and no saved contacts on
    People. M
11. The Pay sheet lacks Request payment (S), a standalone "Use eKash" screen (M)
    and My Banks (M).
12. Cannot pay someone's payment request inside the app, including from a
    scanned request code. This also blocks "share my photo". L
13. No balance while paying, and no "left after sending". S to M
14. Airtime and electricity need a long form, not one tap to dial; Government
    opens a form where the phone opens the USSD directory. M
15. An unfinished payment is lost when you leave the page. M
16. A USSD code typed into Pay cannot be dialled, named or saved. M
17. "Pay again" opens the general form, not the short pay-again screen. S [NOT built yet.]
18. Saved payees cannot be marked trusted later. S [BUILT in slice 9 (Mark as trusted / Remove trust on Recipients).]
19. The review page has no share, and the dial link stays live after use. M
20. The Pay start screen and Classic form differ in layout; no Express
    favourites; no Save On "no offer" line; older Save On page. L in total
21. Scanning a merchant poster (text reading) is missing. L
22. USSD directory: eKash not pinned first, no share, everything expanded. S
23. The on-screen dial pad (your decision, open since slice 4). M

### C. Transactions, Inbox, accounts

24. Transactions stops at 100 rows, with no "Show more". S [BUILT in slice 9 (Show more, up to 1,000).]
25. No period filter and no "To review" filter. S [BUILT in slice 9.]
26. A transaction has no Reference row or clear review state. S [BUILT in slice 9.]
27. Changing a category: no searchable list or "create"; the review queue never
    saves a rule; Inbox suggestions lack "Pick another". M
28. Rows have no initials or merchant logos, and surnames stay in capitals. M
29. Notifications: opening one does not mark it read; support and forecast ones
    are not clickable. S [BUILT in slice 9 (opening reads it; support and forecast link).]
30. Adding an account or transaction has fewer guided choices (no Cash account,
    free-text currency, no starting balance). M

### D. Plan and reports

31. The budget list shows no progress; you must open each budget. M
32. Plan has no Recurring payments section. S [BUILT in slice 9 (next three due, when Recurring is on).]
33. Money outlook: no plain verdict, fixed 30 days, no wallet picker, less
    detail. M to L
34. Goals list: no monthly amount needed or finish date, and contributions only
    on the detail page. M
35. Statements list shows no totals or downloads. M
36. Small Insights, Cash flow and Reports layout differences (period chips,
    links to people and the outlook, "Open latest"). M

### E. Account, settings, first run

37. The web is English only; the phone has English and French. L
38. No guided first run before sign-up, and a different set-up after it. L
39. No dark theme, no Classic or Minimal look, no first-login style choice. L
40. Invite friends, Help and Credits are not in More; Accounts, Statements,
    Import and others are not there either. S [BUILT in slice 9 (Accounts, Import a statement, Statements, Invite friends, Credits, Help & support; each hidden when its flag is off).]
41. Settings: no profile header or current values, no plan card, no legal links,
    no sign-out, delete account buried. M
42. No page to edit your sign-up answers or turn usage sharing off. M
43. Sign-up has no "confirm password"; verify-email is a dead end if the address
    was forgotten; no contact number outside Rwanda. S [PARTLY built in slice 9: confirm password and typing the address on verify-email. Contact numbers outside Rwanda NOT built (the phone-number service accepts Rwandan numbers only).]
44. Credits and Invite friends: claimed bonus button stays, only the next expiry
    is shown, no giveaway banner. S [PARTLY built in slice 9: all expiries listed and the claim button hides once claimed. Giveaway banner NOT built.]
45. Plan page says paid plans are not available even to a subscriber (from code;
    not tested with a subscription). S
46. Old style on email confirmation and invite pages. S [BUILT in slice 9 (sign-in look on both pages).]

The web also has things the phone lacks (bill review, statement packs, bulk
review, rules, fee estimate and more). They are left as they are.

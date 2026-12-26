# Minimal mode: build spec

Status: slice 1 built on branch `claude/one-ledger-minimal-theme-0b216e`, 2026-12-19
(not committed, not run on a device).

**What slice 1 built, and how it differs from the plan below:**

- **Bar and Pay button (revised 2026-12-19 after the live preview):**
  - The bar has three tabs: **Home** (the start screen below), **Activity** and **More**.
    Home is a placeholder until the owner picks the third tab.
  - Pay is not a tab. It is Classic's circle with the paper-plane icon, black in light and
    white in dark, floating
    above Activity on the tabs and sliding to the corner on other pages, as in Classic.
  - It opens the keypad Pay screen (amount on a keypad, as in Faranga). That screen is also
    where Minimal opens.
- **Black and white, amount-first Pay, quieter More (revised 2026-12-19):**
  - Colours: Minimal is black and white. Brand tints become ink on a neutral fill: the
    olive accent, menu icon tiles, hero and icon gradients, and the tracking ring. The
    floating Pay button is ink too (black in light, white in dark). Only the meaning
    colours stay (money in and out, attention, danger, the notification badge).
  - Pay, in steps on the one Pay screen (reordered the same day, receiver first):
    1. Who to pay: a Scan to pay card (QR code or merchant poster) on top, then one
       search field (name, number or code, plus phone contacts), then saved and recent
       people and shops. A pick goes straight on; a typed number needs Next.
    2. The amount on a keypad, with who is being paid (tap to change) and the paying
       account. Send prepares the payment.
    3. The existing payment status page: review, dial, confirm.
    - Back on step 2 returns to step 1.
    - Opened with a known receiver (Recent, a link, a template), it starts on step 2.
    - Classic keeps its one-screen form.
  - More:
    - The App style switch (Classic / Minimal) is at the top in both styles.
    - The Theme switch is gone; the header's own button covers it.
    - In Minimal, the Automatic Tracking banner is gone. Settings keeps the row, and a
      search still finds it.
- **Built**:
  - Minimal palettes, applied only while Minimal is in effect;
  - the 3-tab dock (Pay, Activity, More);
  - the new Pay start screen (`MinimalPay`);
  - App style and Theme switches at the top of More;
  - the phone calls Express "Minimal";
  - an Express launch opens on `/pay`.
- **Pay sheet not built.** Tapping a person opens the existing keypad Pay screen
  (`/pay-new`) with them filled in, on the amount. So paying is still two steps, and
  every check and hand-off in that screen stays the single money path. A future sheet
  should reuse that screen's submit and hand-off logic, not copy it.
- **Classic and Minimal never mix.** The style changes only when the person chooses, or the
  server really answers that Minimal or Pay is off; an expired, failed or "not found" reply
  changes nothing. A page drawn differently in each style sets its whole native header with
  `pageHeader()` (the navigator keeps what the other style left), Minimal-only parts check
  the style themselves, and an "Open Pay" link in Classic opens Classic's own Pay.
  `app-experience/__tests__/keep-apart.test.tsx` checks this.
- **No "Sent to MTN" claim.** After paying, the existing `/pay/[id]` status screen
  shows the honest state: the dialer opened, and the person approves with their PIN.
- **More** keeps today's list, which is built from the feature flags. The two switches
  sit on top of it. No hard-coded rows.
- **The tabs' shared top bar** names each page, so screens have no second large heading.
- **The Wallet chip** in 3.2 is not built yet.
Design: the "OneLedger minimal mode mock-up" canvas (third version), plus the local
preview at `oneledger-mobile/design-previews/minimal-mode.html`.
Scope: the Expo app. The web app is out of scope for v1.

## 1. Why

A tester sent a screen recording of Faranga, a Rwandan mobile-money app. Some people
want an app that only pays and shows what they paid, with nothing else on screen.

OneLedger already has a switch for where the app opens (App Experience: Classic or
Express, files 01–08). Minimal mode goes further. It keeps the same data and
permissions, and changes the layout and look:

- **Three tabs**: Pay · Activity · More.
- **Two steps to pay**: tap a person (or scan), then type the amount and pay, all in one sheet.
- **Scan to pay** is the main button.
- **Everything else in OneLedger** stays one tap away under More.
- **Calm look**: white, Geist type, one dark main button per screen. Dark is an option,
  not the default.

### What we take from Faranga, and what we don't

| Take | Leave out |
|---|---|
| A short path to pay | The amount-first keypad as the start screen, and its layout (our start screen is a person and scan screen) |
| Few tabs, one job per tab | The Premium banner on every screen, and history behind a paywall (our pricing is on hold anyway) |
| Search that highlights matches | The feedback pop-up right after money moves |
| A total that stays visible while you pick | The dark-only look, the yellow accent and the white total bar |

## 2. Decisions (proposed; confirm before building)

1. **Reuse the `express` value; don't add a third.** People would see "Minimal" where
   they see "Express" today. Express is behind `APP_EXPERIENCE_ENABLED` (off), so
   nobody uses it yet. Reusing the value needs no change to the
   `profiles_app_experience_valid` constraint, the `set_app_experience` RPC or
   `parseAppExperience`. Express's rules stay the same: it never changes records,
   access or plans, and it falls back to Classic when Pay isn't available.
   *Alternative:* a third value, `minimal`. That means a migration, contract changes
   and a three-way Settings choice. Only worth it if we want to keep today's Express too.
2. **Theme stays the phone's existing appearance setting** (`ol.theme.v1`: Automatic /
   Light / Dark, default Automatic). Minimal mode does not force dark. Its More tab shows
   the same three-way control.
   *Open:* should Minimal default to Light instead of Automatic? The mock-ups assume
   Light.
3. **Minimal has its own palette in both schemes**: white or near-black ground, one dark
   main button, and green only to mark the selected tab. Classic keeps today's palettes
   exactly.
4. **Mobile only in v1.** The web `/pay` action center stays as it is.

## 3. Screens

### 3.1 Shell

- Minimal gets its own dock of 3 items, **Pay**, **Activity** and **More**, with icon and
  label. The selected one is in text colour with a small accent dot under it. It
  replaces `MotionTabBar` while Minimal is in effect. Home, Plan and Inbox leave the
  dock but stay reachable as routes from More.
- The app opens on Pay. Launch order stays as `startDestination()` decides: security,
  account setup and deep links come first.
- The dock hides while the pay sheet is open.

### 3.2 Pay (start screen)

From top to bottom:

1. **Wallet chip** (left), e.g. "MTN MoMo ▾". It opens the existing `AccountPicker`.
   **Profile avatar** (right) opens More.
2. **"Pay" heading** (34 pt, semibold).
3. **One search field**: "Name, number or merchant code". As you type, a results list
   replaces the sections below. Matches use `phone-contacts`, `recipients` and
   `saved-codes`, with the matched part in bold. A typed number or merchant code
   that matches nobody offers "Pay 078… as a number" or "Pay merchant 204118".
4. **Two big buttons**:
   - **Scan to pay** (primary, filled) opens 3.4.
   - **Request** (soft) opens the existing request flow.

   If `scanToPay` is off, Scan to pay becomes **Merchant code**, which uses the same
   keypad sheet to type a merchant code first.
5. **Recent**: up to 5 round avatars with first names, from `loadQuickContacts()`.
   "See all" opens the full contact list. Tapping a person opens the pay sheet (3.3).
6. **More ways to pay**: 4 icon tiles (Merchant, Airtime, Electricity, Bills). They come
   from `LAUNCHER_ACTIONS`, filtered by `actionAvailableHere`; hide a tile that isn't
   available rather than showing it disabled. Note: pay_bill and electricity have no
   USSD template yet (see the Assisted Pay notes), so until they do, those tiles open
   the existing guided flow, not the sheet.
7. **The Home partner spot** (when one shows): a half-height banner.
8. **Recent transactions**: the latest 3, with "View all" opening Activity.
9. **In progress**: one card per payment still waiting on its provider's SMS, from
   `getPaymentActivity()`. It shows avatar, name, "Waiting for MTN's SMS" and amount, and
   opens it in Activity. It's hidden when nothing is pending.

No balance figure is shown. OneLedger doesn't hold one, and the wallet chip can offer
"Check balance", which dials the provider's code.

### 3.3 The pay sheet (step 2, and the last one)

A bottom sheet over Pay. It replaces the separate review screen for this path.

- **Header**: avatar, name, number and network (or merchant name and code), and a close
  button.
- **Amount**: large and centred, in RWF. Grey while it's 0.
- **One line under it**: "From MTN MoMo · fee shown before your PIN" (the wallet comes
  from the chip).
- **Quick amounts**: 1 000 · 5 000 · 10 000, and later the last amount paid to this
  person.
- **Keypad**: reuse `Keypad` in amount mode, with "000" in the empty bottom-left key.
- **Main button**: "Type an amount" (disabled) until the amount is above 0, then
  "Pay 7 000 RWF".
- **On Pay**: run the existing `launch-action` / USSD hand-off, which uses the same dial
  code, `SafetyNote` text and `recordPayHandoff`. The sheet then switches to the sent
  state:
  - a check mark and "Sent to MTN";
  - the amount;
  - a status line using `PaymentStatus` wording ("Waiting for MTN's confirmation SMS");
  - a **Done** button.

  The payment shows up in Activity and In progress right away.

**Safety must not be lost by removing the review screen.** The sheet must still:
- show the network and the wallet it pays from;
- keep the exact `SafetyNote` hand-off copy, reachable from the line under the amount;
- never prefill the amount for a person paid for the first time;
- keep any confirmation the review screen asks for today on large amounts, as an extra
  step inside the sheet.

### 3.4 Scan to pay

- **Camera** full screen, with a white corner frame, "Point at a MoMo Pay QR code",
  close and torch buttons.
- **Bottom panel**: **Enter code** and **From photo**.
- **Reuse** `app/(app)/scan.tsx` logic: `classifyScan`, `prepareScan`, poster
  recognition.
- **When a merchant is recognised**, open the **same pay sheet** (3.3) with the merchant
  in the header. If the QR carries an amount, it's filled in and can still be changed.
- **Anything that isn't a merchant payment** (unknown QR, transfer photo, request link)
  goes to today's review screens.
- **Gated by** `scanToPay` from `/api/mobile/config`. The flag is dark today, so scan
  needs a rollout before Minimal can lead with it.

### 3.5 Activity

- **Header**: "Activity" heading and a search button.
- **Month summary**: "Sent in December" and "Received", as two figures.
- **Filters**: All · Sent · Received · Pending.
- **List**: grouped by day (Today, Yesterday, then dates), with avatar, name, status line
  and signed amount (received in green).
- **Statuses**: the honest labels from `features/pay/status.ts` (Waiting for SMS,
  Confirmed, Didn't go through).
- **Data**: the same rows as the Transactions tab, for the active Space. No paywall and
  no limit on history.

### 3.6 More

1. **Profile row**: name, Space and wallet count.
2. **App style**: Minimal | Classic, low on the page above Sign out (also under Settings,
   Appearance). This writes the existing App Experience preference, on this phone or the
   account, as Settings does today.
3. **Theme**: Light | Dark | Auto. This writes `ol.theme.v1`.
4. **Grouped lists**:
   - **Money**: Dashboard (Classic Home), Wallets and accounts, Budgets and goals,
     Reports and statements.
   - **People**: Household and shared spaces, Saved people and requests.
   - **Account**: Import and connect, Security and lock, Help and support.

   Every row opens a route that already exists. Nothing new is built behind them.

## 4. Visual tokens (Minimal palette)

| Token | Light | Dark |
|---|---|---|
| background | `#FFFFFF` | `#0B0B0C` |
| soft (fields, tiles, secondary buttons) | `#F4F4F1` | `#18181A` |
| line | `#EBEBE7` | `#232326` |
| text | `#111111` | `#F2F2F2` |
| muted text | `#6B6B6B` | `#A1A1A6` |
| primary button / on primary | `#111111` / `#FFFFFF` | `#F2F2F2` / `#0B0B0C` |
| accent (selected tab dot, check mark) | `#384717` | `#C5DC55` |
| accent soft | `#EEF2E0` | `#232A10` |
| pending text | `#8A5A00` | `#F0C36B` |
| received | `#067A4D` | `#4FD69A` |

**Type**: Geist (already the web font), headings 34 pt semibold, body 16, captions 13.
Amounts use tabular figures.

**Shapes**: buttons and fields 16 px corners, 56 px tall; tiles 56 px with 18 px
corners; avatars round.

**How to apply it**: add `minimalLight` and `minimalDark` palettes in `theme/colors.ts`.
`ThemeProvider` picks them when the effective experience is Minimal. Components keep
reading `colors.*`; no screen imports a palette.

**Accessibility**: muted text must pass 4.5:1 on both backgrounds. Touch targets are at
least 44 pt. Icon-only buttons get labels. The dock and sheet work with VoiceOver and
large text: amounts shrink before they wrap.

## 5. Where it goes in the code

| Area | Change |
|---|---|
| `web/shared/app-experience.ts` | Copy only: "Express" → "Minimal" in `APP_EXPERIENCE_COPY`. Value and resolution unchanged. |
| `features/app-experience/ExpressHome.tsx` | Replace with `MinimalPay` (3.2). Keep the file's data hooks (quick contacts, activity, favourites, launcher). |
| `features/pay/` | New `PaySheet` (3.3) built from `Keypad`, `usePaymentDraft`, `launch-action`, `PaymentStatus`, `SafetyNote`. |
| `app/(app)/scan.tsx` | Add a merchant result path into `PaySheet`. |
| `components/shell/` | New `MinimalDock`. `NavigationChrome` picks the dock from the effective experience. |
| `app/(app)/(tabs)/` | Pay, Transactions and More screens choose their Minimal variant when Minimal is in effect. |
| `theme/colors.ts`, `ThemeProvider.tsx` | Minimal palettes (section 4). |
| `features/settings/` | More screen (3.6). The App Experience settings screen shows "Minimal". |

No database migration, no new API and no new flag. Minimal rides on
`APP_EXPERIENCE_ENABLED` (plus its allowlist) and `scanToPay`.

## 6. Tests

- **Unit (jest)**:
  - dock items for each experience;
  - pay sheet amount input (000, delete, a maximum of 9 digits);
  - "Pay" is disabled at 0;
  - the sheet's sent state;
  - the scan result opens the sheet for a merchant and the review screen for anything else;
  - the tiles hide when their action isn't available;
  - the Minimal palette for both schemes, with contrast assertions for muted text.
- **Screen tests**:
  - extend `express-home.test.tsx` for the new Pay screen;
  - Activity filters;
  - More's App style and Theme switches write the right stores.
- **Manual on a real phone**:
  - an MTN payment from tap to SMS confirmation;
  - an Airtel payment;
  - a merchant scan;
  - switching to Classic and back keeps all data;
  - dark mode;
  - large text;
  - VoiceOver over the sheet.

## 7. Rollout

1. Build behind the existing flag. Turn it on for the owner's workspace allowlist only.
2. Turn on `scanToPay` for the same allowlist (memory: still dark).
3. Give the tester who sent the Faranga recording a build. Measure:
   - taps from opening the app to the USSD prompt (target: 2 after picking a recent person);
   - how many switch back to Classic.
4. Widen the allowlist, then GA together with App Experience.

Respect the pre-launch hold: nothing in Minimal may suggest OneLedger is usable before
launch, and no prices appear while pricing is on hold.

## 8. Open questions

1. Reuse `express`, or add a third `minimal` value? (Section 2.1.)
2. Should Minimal default to Light, or follow Automatic like the rest of the app?
3. Should "Request" sit next to Scan to pay, or should that slot be "Merchant code"
   when scan is on? It depends on how often people request money.
4. Electricity and Bills: wire their USSD templates first, or ship the tiles opening
   the guided flow?
5. Does the large-amount check exist on today's review screen, and at what amount?
   (Needed for 3.3.)

## Revision, 19 December 2026 (round 5)

- **Opening.** Every screen shown while the app opens is black with the OneLedger mark, continuous with the native splash. The native splash is now black in light mode too; this needs a new build to take effect. The app lock screen follows suit.
- **No Classic flash.** The light/dark choice and the last style shown are kept in a small synchronous store (`src/lib/sync-kv.ts`), so the first frame is already drawn in them. A failed reload of the Pay config keeps the last good one, so Minimal no longer blinks off mid-use.
- **Home.** Search, Scan and Request have been removed. The Pay button opens search and Scan, and Request lives under More, in Payments. Recent starts with a "+ New" circle.
- **Pay, step 1.** The step asks "Who are you paying?" and has:
  - one large field;
  - two equal buttons, Scan QR and Contacts;
  - a plain Recent list;
  - the bank-menu link as quiet text.
  Next shows only once something is typed.
- **Bottom bar.** It floats as a rounded bar, like Classic's dock, in Liquid Glass where the phone has it (`docs/design/liquid-glass.md`) and as a solid raised grey pill elsewhere. Switching styles animates:
  - Pay rises or settles;
  - shared tabs slide between their slots;
  - Plan shrinks away or grows back.
  Only transform and opacity animate, and with Reduce Motion only the fades remain.
- **Partner spots in Minimal.** One appears at the end of Home and one below the who-to-pay choices, never between steps.
- **Black and white.** Activity is titled "Activity", and contact avatars are monochrome initials. Danger icons (sign out, delete account) stay red. The selected App style segment is inverted.

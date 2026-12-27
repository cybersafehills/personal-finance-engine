# OneLedger Capture — Shortcut specification

The thin Apple Shortcut that connects an iPhone to OneLedger. It is deliberately
minimal: **all** provider detection, parsing, routing and normalization live in
the backend (`capture` / `ingest-momo`). The Shortcut only pairs once, then
forwards message text.

This spec is written so it can be built by hand from the in-app guide **or**
assembled once and published as a signed `.shortcut` / iCloud link. Either way
the pairing handshake (ADR 0008, `docs/device-pairing.md`) is identical. When a
signed link exists, set `NEXT_PUBLIC_MOMO_SHORTCUT_URL` and the setup screen
shows a one-tap "Get the Shortcut" button.

Design goals: no user ever sees a URL, an API key, a header, or JSON. The only
Apple-required manual step is approving the Messages automation.

> **Status (2026-09-03).** The `/capture` endpoint, the provider registry, and
> the async raw-events processor (ADR 0009) are all deployed and live behind
> `DEVICE_PAIRING_V2=enabled` on the production Supabase project. Publishing the
> Shortcut and setting `NEXT_PUBLIC_MOMO_SHORTCUT_URL` is the only remaining
> step to make guided iPhone setup real ("approach A"). Build the two Shortcuts
> once from the tables below, verify against
> [Verified backend contract](#verified-backend-contract), export each as an
> iCloud link, then set the env var (see [Publishing](#publishing)).

---

## Shortcut A — "Connect to OneLedger" (run once)

Purpose: exchange the pairing code shown in the OneLedger app for this phone's
own secure key, and remember where to send messages.

| #  | Action                                                                                                                                                                              | Notes                                                                                                                                                                                             |
| -- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1  | **Ask for Input** — "Enter the pairing code from OneLedger"                                                                                                                         | Text. The app shows `olp_…`; the user types or pastes it, or this is pre-filled from a QR deep link.                                                                                              |
| 2  | Generate this phone's device secret — see [Generating the device secret](#generating-the-device-secret) for the exact action list. Result is the text `pfe_` + ≥ 20 URL-safe chars. | Generated on-device so OneLedger never sees it in the clear. Must match `^pfe_[A-Za-z0-9_-]{20,}$` or `op:"pair"` returns `PAIRING_BAD_CREDENTIAL`.                                               |
| 3  | **Set variable** `DeviceSecret` to the Text from step 2                                                                                                                             |                                                                                                                                                                                                   |
| 4  | **Dictionary** → `op: pair`, `pairing_token: <Provided Input>`, `device_secret: <DeviceSecret>`, `client_version: 1.0.0`, `platform: ios`, `device_label: <Device Name>`            | `client_version` must match `^\d+\.\d+\.\d+$`.                                                                                                                                                    |
| 5  | **Get Contents of URL** → `https://api.oneledger.me/v1/capture`                                                                                                                     | Method `POST`; Request Body `JSON` = the Dictionary. Same URL for all three ops — the `op` field discriminates. Bake it into the published Shortcut; a hand-built one has the user paste it once. |
| 6  | **Get Dictionary Value** `ok` from step 5 → **If** not `true`                                                                                                                       | Show the `error` value's friendly text (the app's guide lists them) and **Stop**.                                                                                                                 |
| 7  | **Get Dictionary Value** `capture_url` from step 5                                                                                                                                  | The success body is `{ ok: true, device_id, capture_url }`. `capture_url` currently equals the URL from step 5; store it so the endpoint can move without re-pairing.                             |
| 8  | **Dictionary** → `secret: <DeviceSecret>`, `url: <capture_url>`                                                                                                                     |                                                                                                                                                                                                   |
| 9  | **Save File** (or a Data Jar / keychain action) — overwrite `OneLedger/config.json` in the Shortcuts folder                                                                         | The only place the secret lives on-device.                                                                                                                                                        |
| 10 | **Show Notification** — "This iPhone is connected to OneLedger."                                                                                                                    |                                                                                                                                                                                                   |

Nothing here is provider-specific.

---

## Shortcut B — "OneLedger Capture" (run by the automation)

Purpose: forward one message to OneLedger. Takes **Shortcut Input** (the message
text) and needs no interaction.

| # | Action                                                                                                                                                       | Notes                                                                                                                                                                                                                                                                                                                  |
| - | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 | **Get File** `OneLedger/config.json` → **Get Dictionary from Input**                                                                                         | Fails closed if the phone was never connected.                                                                                                                                                                                                                                                                         |
| 2 | **Get Dictionary Value** `secret` and `url`                                                                                                                  |                                                                                                                                                                                                                                                                                                                        |
| 3 | **Dictionary** → `op: capture`, `message: <Shortcut Input>`, `received_at: <Current Date, formatted ISO 8601>`, `client_version: 1.0.0`                      | The universal capture envelope. Format the date action as ISO 8601 (e.g. `2026-09-03T14:22:05Z`); `received_at` must parse and fall within 30 days past / 24 h future or the row is rejected `INVALID_CAPTURE_PAYLOAD`. Send no keys beyond `op`, `message`, `received_at`, `client_version`, `metadata`, `device_id`. |
| 4 | **Get Contents of URL**                                                                                                                                      | `POST` to `url` (from `config.json`); Headers `x-device-key: <secret>`; Request Body `JSON` = the Dictionary.                                                                                                                                                                                                          |
| 5 | _(optional)_ **If** the response `ok` is not `true` and `error` is `INVALID_DEVICE_CREDENTIAL` → **Show Notification** "Reconnect this iPhone to OneLedger." | Everything else stays silent (`202 queued` / `200 duplicate` / `422 UNKNOWN_PROVIDER` are all fine to ignore).                                                                                                                                                                                                         |

> `op:"capture"` accepts the message as **queued evidence**
> (`202 { ok: true,
> status: "queued", event_id }`). The transaction appears
> within ~60 s once the raw-events processor normalizes it (ADR 0009) — that
> processor is **live**, so point Shortcut B at `/capture`, not the legacy
> `ingest-momo` endpoint. A redelivered message returns
> `200 { ok: true, status: "duplicate" }`; an unrecognised one
> `422 UNKNOWN_PROVIDER` (turned away, not stored).

---

## Shortcut C — "Test OneLedger connection" (optional, in Shortcut A's success path)

| #   | Action                                                                                | Notes                                   |
| --- | ------------------------------------------------------------------------------------- | --------------------------------------- |
| 1–2 | as Shortcut B steps 1–2                                                               |                                         |
| 3   | **Dictionary** → `op: test`, `client_version: 1.0.0`, `metadata: { test: true }`      |                                         |
| 4   | **Get Contents of URL** — `POST url` + `x-device-key` header + JSON body              |                                         |
| 5   | **Show Notification** — `ok`/`test` true → "OneLedger is receiving from this iPhone." | Creates no transaction; safe to repeat. |

---

## Messages automation (Apple-required, manual)

In **Shortcuts → Automation → New → Message**:

- **Leave Sender blank.** MoMo SMS arrives under the carrier's generic network
  label (e.g. "Mobile Money"), not a name a user can save or reliably match -
  Sender-based matching silently never fires.
- **Message Contains** → `RWF`. It appears in every real MTN MoMo and bank
  message, so this is the reliable trigger. A message that contains "RWF" but
  isn't a real transaction is simply forwarded and ignored - `detectProvider`
  / the parser only ever create a `raw_financial_events` row for one they can
  actually recognise, so a broad trigger costs nothing.
- **Run Immediately**, notifications off.
- Action: **Run Shortcut → OneLedger Capture**, passing the message as input.

`MOMO_SMS_SENDER` (optional) is a supplementary narrowing, not the primary
match - some networks do show a stable sender name, and the app's guide adds
that as an *additional* Sender filter when it's set, on top of the RWF match.

**Prepaid-electricity receipts need no extra automation.** The vendor's receipt
SMS ("Cashpower Token: …" / "Tokeni: …") also contains "RWF", so this same automation
already forwards it; the backend now recognises it (`utility_receipt`, ADR 0020)
instead of turning it away as `UNKNOWN_PROVIDER`. Nothing to change on the phone.

OneLedger cannot create this automation for the user; the app guides it
step-by-step with screenshots and a confirmation check.

---

## In-app setup (mobile, three steps)

1. **Add the shortcut** - opens the published iCloud link.
2. **Check your shortcut** - one tap creates the pairing session and runs the
   shortcut with the token through `shortcuts://x-callback-url/run-shortcut`,
   so Shortcuts returns to the app. Once the session is `consumed`, the app runs
   `oneledger:test`. The step passes only on the server's accepted-test record.
3. **Turn on automatic tracking** - see below. This one is self-reported: the
   app cannot see the automation, so only a real incoming message proves it.

   On iOS 27 the app opens `shortcuts://automations`, where the built-in
   automation is one switch ("When I Get a Message Containing 'RWF'"). Apple
   does not document that link; on 22 Dec 2026 it worked on the iOS 27.2
   simulator with Shortcuts already open, and appeared to with it closed. It
   still needs a check on a real iPhone. The backup ("Can't find the switch?") opens the shortcut itself:
   iOS 27 can show a description page first, so the person taps **Edit**, then
   the arrow after **where** (French: **Modifier**, then after **contenant**),
   then **Automation**. **Confirm Before Run** is not on the page until
   Automation is on; it then appears off, and stays off. On the simulator the
   switch turned on and stayed on by both routes.

   Both routes are acted out in the app (`ShortcutsWalkthrough.tsx`), redrawn
   from iOS 27.2 in English and French. If Apple changes these screens, redraw
   them there and update `iphone.apple` in `src/i18n/areas/connect.ts`.

   On iOS 26 the automation is made by hand, and that is acted out too (from
   iOS 26.5, English and French). The button opens the same Automation page,
   which worked on the 26.5 simulator with Shortcuts open and closed, also
   undocumented. With nothing made yet there is no **+**, only **New
   Automation**. **Run After Confirmation** is the default, so **Run
   Immediately** must be chosen. Choosing the shortcut saves the automation
   switched on: there is no Input to set and no switch in the list. That a real
   message reaches the shortcut this way still needs an iPhone on iOS 26.
   Older releases keep the written steps, which were not checked.

   Two copies break the backup link: Shortcuts says "The file doesn't exist".
   Choosing **Replace** when adding it again leaves both copies (checked on the
   iOS 27.2 and 26.5 simulators, 26 Dec 2026), so an older copy has to be
   deleted by hand first. The first step says so.

   Step 1 is acted out as well. The page an **iCloud link** opens is not the one
   a `.shortcut` file opens: white, with a cross and a share button, "Appears on
   Apple Watch" and, on iOS 27, "Can Run When Locked". Copy the link's page.
   Afterwards Shortcuts lands on **All Shortcuts**. 3.3.0 has no link yet, so its
   first page is the link's page with the **Set Up Shortcut** button that its file
   showed; check it once the link exists. iOS 18 has its own
   drawings, copied from 18.6 on a GitHub `macos-15` runner (27 Dec 2026), as
   Xcode 27 can no longer download that simulator. There **Replace** does replace,
   so the warning is left out. iOS 25, 17 and older were never looked at: they
   get written steps and no picture.

## One-switch release (3.2.2: published)

**Published 2 Dec 2026:** https://www.icloud.com/shortcuts/334ab9adfc084982a294bc37a1d161aa. Apple's record is approved and its
unsigned shortcut still carries the one `WFMessageTrigger` (Message contains
RWF) and the 3.2.2 changes. The mobile app uses it by default (see
`oneledger-mobile/src/lib/config.ts`); the web wizard still points at the
older 3.1.0 link and its hand-made steps. Older iPhones (before iOS 27) get the
hand-made steps in the app too. The automation arrives **switched off** and
Apple offers no way to preset that (see "Sender release"; the on/off state is kept in the phone's
own database, not in the shortcut file, and Dial It's also arrives off).

**iPhone result (30 Nov 2026, 3.2.0 by AirDrop):** the trigger arrived as
"Message contains RWF", switched **off**. A message received afterwards produced
no request on the server. Whether the switch had been turned on by then is not
known, so triggered recording is still unproven. 3.2.1 shows a notification for
every real message it handles.

**Second iPhone result (1 Dec 2026, 3.2.1):** iOS ran "Received a message
Containing 'RWF' -> Running OneLedger Capture" while the phone was locked, and
the shortcut answered "No incoming message supplied" - so the trigger works but
the message text did not get through. Cause of the blank result: **not
established.** Two suspects: the capture path's "Match Text" step was never
exercised on a phone, and the incoming message may not become its body text
unless read as Text. 3.2.2 changes both (a "contains RWF" condition, input read
as Text) and, when no text arrives, the notification now shows what the
shortcut did receive (blank, a sender name, or something else). Unverified on a
phone until the next run.

`build.py` now puts the Messages automation inside the shortcut, as a top-level
`WFWorkflowTriggers` entry (`WFMessageTrigger`, **Message contains RWF**). The
condition format comes from Apple's own definition in WorkflowKit on macOS 27,
and Apple's `WFWorkflowFile` parser loads it from the built file. The user then
only switches it on. 3.1.0, the published link, has no trigger.

Still to do, in order:

1. Sign: `shortcuts sign --mode anyone --input <source/v3 file> --output <dir>/"OneLedger Capture.shortcut"`.
2. On an iPhone, delete the old OneLedger Capture, then AirDrop and add the
   signed file. **Verify:** the automation appears under Shortcuts ->
   Automation, whether it starts off, that Confirm Before Run is off, and that
   a real incoming message is recorded with the app closed and phone locked.
3. Only then publish with Share -> Copy iCloud Link, add that link on a phone
   to confirm the trigger survives sharing, and update
   `oneledger-mobile/src/lib/config.ts` and `web/lib/published-shortcuts.ts`.
   In the **same change**, set `EXPO_PUBLIC_SHORTCUT_HAS_AUTOMATION=true` (or
   change the default): the flag with the old link would send people to a
   shortcut with no automation. Restart Metro with `--clear` after editing env.
   The web wizard still describes building the automation by hand; update it too.

### Sender release (3.3.0: built, not published)

Many bank messages never name their bank; only the top of the thread does
("EQUITYBANK"). 3.3.0 reads the message's **Sender** and sends it as
`metadata.sender`. It sits inside `metadata` because the deployed server refuses
unknown top-level fields but accepts anything there, so 3.3.0 also works with a
server that does not know about it yet, and 3.2.2 keeps working with one that does.

- "Sender" is a property of Apple's message item (`WFMessageContentItem`). On
  macOS 27, Apple's own parser reads the built step and gives the name as text;
  with no sender, or input that is not a message, it gives empty text.
- The server matches the name against the providers it knows (`sender.ts`) and
  keeps only the result (`sender_provider`: a key such as `equity`, `empty` when
  the phone sent none, `not_known` when the name is not one we know). The name itself, which can
  be a friend's, is not stored. It does leave the phone: the privacy text must
  say so before this is published.
- **Not proven on an iPhone:** that a message handed over by the automation
  carries its sender, and how a bank's name arrives.

#### Turning tracking on while adding it

Tested by adding signed files on the iOS 27.2 and 26.5 simulators, 26 Dec 2026:

| In the file | iOS 27.2 | iOS 26.5 |
| --- | --- | --- |
| Nothing (3.2.2) | Automation arrives off | Automation is dropped |
| `__enabled__` = true in the automation | Kept but ignored: off | Automation is dropped |
| Setup question on the switch, preset to on | Shown on, **really off** | Not tried |
| Setup question on the switch, no preset (3.3.0) | One tap on the Add screen: on | Question ignored, all 52 steps added, no automation |

So it cannot arrive switched on. 3.3.0 puts the switch on the Add screen, under
"Turn on this switch to record your transactions automatically". **Skip Setup**,
or leaving it alone, adds the shortcut with tracking off, so the app's third
step stays needed as a check. Never add `DefaultValue`: it shows a switch that
is on while nothing is recorded. The text is English only. Not checked: whether
the question survives **Copy iCloud Link**, and a real iPhone.

On iOS 26 and older the automation is still made by hand.

**"Configure Sender".** In the editor, **Add Filter** sits just above the
Automation switch. Tapping it adds an empty "Sender is Sender" row; the switch
can still look green while iOS says the row must be filled in to enable the
automation. To fix it: tap the minus, then **Delete**.

Left alone on the Add screen, the automation arrives off (checked on iOS 27.2,
in French).

**App steps.** Already written, in English and French, and switched off.
`EXPO_PUBLIC_SHORTCUT_3_3=true` (`shortcutAsksAndSendsSender`) turns on:
the switch on the acted-out Add screen, a last step that says to leave a green
switch alone, and a notice that the sender is sent, which is asked again of
people who agreed before. iOS 26 and older keep the hand-made steps. Set it in
the **same change** as the new iCloud link, after checking on a phone that the
switch still shows when adding from that link. With the old link it would
describe a screen people do not get.

The privacy policy already covers both versions ("newer versions of the
Shortcut"). It goes live with the next website release, which must come before
the link. On `origin/main` the capture code never reads or stores the sender; what is
deployed was not checked, so deploy the server first all the same.
At publishing, also update the App Review notes and the web wizard's steps.

Order: deploy the server, try 3.3.0 on an iPhone by AirDrop with a real bank
message, check that `sender_provider` is filled in, then publish and change the links.
People who already have 3.2.2 must delete it before adding 3.3.0.

Triggers in a shortcut file need iOS 27 as far as we know. Older versions are
untested; the "I don't see it" button keeps the manual steps available.

## Verified backend contract

Checked against `supabase/functions/capture/handler.ts` +
`supabase/functions/_shared/pairing.ts` on `main` (2026-09-03).

| Thing                  | Value                                                                                                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Endpoint               | `POST https://api.oneledger.me/v1/capture` — all of `pair` / `capture` / `test`                                                                                                             |
| Auth (capture, test)   | header `x-device-key: <device secret>` — no `Authorization`, no anon key                                                                                                                    |
| Auth (pair)            | none — the one-time `pairing_token` in the body is the credential                                                                                                                           |
| `pairing_token` shape  | `^olp_[A-Za-z0-9]{4}[A-Za-z0-9_-]{16,}$` (shown/scanned, never generated on-device)                                                                                                         |
| `device_secret` shape  | `^pfe_[A-Za-z0-9_-]{20,}$`; its first 8 chars must be `^pfe_[A-Za-z0-9_-]{4}$`                                                                                                              |
| `client_version` shape | `^\d+\.\d+\.\d+$` → use `1.0.0`                                                                                                                                                             |
| `platform`             | one of `ios` `ipados` `android` `macos` `other` (anything else coerced to `other`)                                                                                                          |
| `received_at`          | ISO-8601 string; rejected if unparseable, > 24 h in the future, or > 30 days old. Omit it and the server stamps now.                                                                        |
| Envelope keys allowed  | `op`, `message`, `received_at`, `client_version`, `metadata`, `device_id` — nothing else                                                                                                    |
| `message`              | 1–2000 chars for `op:"capture"`; optional for `op:"test"`                                                                                                                                   |
| `metadata`             | object, ≤ 1024 bytes serialized; `metadata.test === true` marks a test                                                                                                                      |
| pair success           | `200 { ok: true, device_id, capture_url }` (secret never echoed)                                                                                                                            |
| pair failure           | `400/401/409/429 { ok: false, error }` — `PAIRING_INVALID`, `PAIRING_BAD_CREDENTIAL`, `PAIRING_EXPIRED`, `PAIRING_ALREADY_USED`, `RATE_LIMITED`                                             |
| test success           | `200 { ok: true, test: true }` — writes no ledger data                                                                                                                                      |
| capture outcomes       | `202 { ok:true, status:"queued", event_id }` · `200 { ok:true, status:"duplicate" }` · `422 { ok:false, error:"UNKNOWN_PROVIDER" }` · `401 { ok:false, error:"INVALID_DEVICE_CREDENTIAL" }` |

## Generating the device secret

The Shortcuts app has no UUID action, so build a URL-safe token from repeated
**Random Number** actions. One reliable recipe for Shortcut A step 2:

1. **Text** — set to `pfe_`
2. **Repeat** 6 times:
   - **Random Number** — `100000000` to `999999999`
   - **Text** — `[the repeat's provided Text so far][Random Number]` (append)
     Use **Set Variable** `Secret` inside the loop to carry the running value.
3. Result: `pfe_` + 54 digits — satisfies `^pfe_[A-Za-z0-9_-]{20,}$`.

Digits only is fine: `[A-Za-z0-9_-]` includes `0-9`, and ~54 decimal digits is
~179 bits of entropy. Do **not** use **Random** ⇒ _emoji/word_ generators, and
do not include spaces or `+ / =`.

## Publishing

1. Build Shortcut A ("Connect to OneLedger"), B ("OneLedger Capture"), and
   optionally C ("Test OneLedger connection") on one iPhone/iPad from the tables
   above. Name them **exactly** those strings — the wizard and the automation
   reference them by name.
2. Pair that device once end-to-end and confirm a real captured SMS becomes a
   transaction (`202 queued` → row within ~60 s).
3. Share A and B (C is optional, no env var for it - it's reached from
   within A's success path, not linked from the wizard). Try multi-select
   first: in the Shortcuts Library, **Select** both A and B → **Share** →
   **Copy iCloud Link** - some iOS versions bundle them into one "Add 2
   Shortcuts" link. If multi-select sharing isn't offered (only
   Duplicate/Move/Delete show up), share each individually instead:
   **"..." → Share → Copy iCloud Link** on A, then the same on B. (Settings →
   Shortcuts → Advanced → _Allow Sharing Large Shortcuts_ if a link is
   refused.)
4. Set the link(s) in the web app's environment (Vercel → Project → Settings
   → Environment Variables, Production) and redeploy:
   - One combined link → `NEXT_PUBLIC_MOMO_SHORTCUT_URL` only.
   - Two separate links → `NEXT_PUBLIC_MOMO_SHORTCUT_URL` = A's link,
     `NEXT_PUBLIC_MOMO_CAPTURE_SHORTCUT_URL` = B's link. The pairing wizard's
     Install step then renders **two** "Add" buttons instead of one.
5. Bump `client_version` and re-publish whenever A or B changes shape.

---

## Versioning

`client_version` is sent on every request. The backend uses it to recognise an
outdated Shortcut and, later, to prompt an update. Bump it whenever Shortcut A
or B changes shape. Keep both Shortcuts thin so backend changes rarely require a
new version.

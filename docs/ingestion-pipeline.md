# Ingestion pipeline & the raw-events processor

The shared parse→`transactions` pipeline and the worker that runs it for the
capture channel. ADR 0009 has the rationale.

## `supabase/functions/_shared/ingestion-pipeline.ts`

`normalizeInboundMessage(input, route, refs, deps)` — the parse → normalized
ledger row logic, factored as **pure dependency-injected** code (like
`ingest-momo/connection-resolver.ts`) so every branch is fake-testable
(`_shared/tests/ingestion_pipeline_test.ts`).

It mirrors `ingest-momo/index.ts`'s post-evidence steps exactly:

```
read (message-reader/read.ts)           → not certain ⇒ needs_review (+ a question, if it earns one)
wallet of the message's own provider    → none, or several ⇒ needs_review (several: a question)
exact MTN transaction-id dedupe         → hit  ⇒ duplicate_transaction (evidence superseded)
same payment, told by another system    → hit  ⇒ duplicate_transaction (banks only)
computeAccountingEffect                 → throw ⇒ accounting_failed
live account re-check (findActiveAccount)→ gone ⇒ account_unavailable
categorization (evaluatePolicies)
transaction-level fingerprint dedupe    → advisory dedupe_state only, never blocks
transactions insert                     → error ⇒ db_error
finalize raw_financial_events           ┐
category history                        │ best-effort — a failure here
mark momo_messages processed            │ never changes the result
opt-in payment reconciliation           │
budget threshold sweep                  │
touch ingestion_connections.last_used_at┘
                                        → processed
```

- **Never routes or authorizes.** `route` is resolved and re-verified by the
  caller from trusted server state.
- **Never creates a second transaction row; never auto-merges two recorded ones.**
- Result: `processed | needs_review | duplicate_transaction | account_unavailable
  | accounting_failed | db_error`.

## The message reader (`_shared/message-reader/`)

Providers change how they word their messages. The reader has to keep up without
ever recording something false, so it follows one rule: **a message left unread
is better than a wrong transaction.**

1. **Who is speaking** (`identity.ts`). MTN, Airtel or one of the listed banks,
   and only when the message speaks *as* that provider: its heading, "your
   Equity account", its signature, or a form only it writes. Naming a provider
   is not enough, and the note a sender typed is removed first. Nobody, or two
   at once: no owner, nothing recorded. From iPhone Shortcut 3.3.0 we also get
   the sender's name (`sender.ts`). A name we know settles who is speaking, but
   not that a payment happened: a name can be imitated, so the same evidence is
   needed: a sender earns exactly what the same name typed as a heading earns.
   Plain "MTN" and "Airtel" are not used, because airtime comes from them too.
   If the text opens as somebody else, nobody is certain. We store the
   provider's key, or `empty` / `not_known`, never the name. Older Shortcuts and Android send
   the text only, and many bank messages do not name the bank. When no provider
   is named, what the message prints says "an institution": a core-banking
   reference (`FT` + year + day...; `FTCM...` is Bank of Kigali's eBank), your
   own partly hidden account number, or several of reference, balance, charge,
   time and hidden number together. The owner is then `bank_sms` with no
   institution and `unsigned`. No bank has a template of its own. Money in must
   also show a balance, because a stranger can type the rest. The Android copy
   (`ProviderMatchers.kt`) must follow every change; `provider-cases.json`
   checks both.
2. **Exact MTN wordings** (`ingest-momo/parser.ts`), unchanged, always first.
3. **Field reader** (`fields.ts`) for every other wording. It looks for the
   amount, fee, balance, direction, date, reference and other party by their
   labels, not by a fixed sentence. It refuses codes, offers, loans, requests,
   pending payments and reversals; two different amounts; a fee it cannot
   place; a balance that contradicts the amount. Money in needs two details a
   stranger would not have (reference, balance, own account); money out needs
   the reference, the balance or the own account. Words for both directions, any
   sign that something went wrong, anything set up or planned (`ARRANGED`), and
   a date later than the message itself also stop it. `accountsShown` puts each
   account number on its side of the payment, or on neither.
   In a Kinyarwanda bank message every verb must be one we know
   (`KNOWN_VERB`): "planned" and "returned" are said inside the verb, in more
   forms than a list of bad words can hold. `unseen-bank-cases.json` holds
   390 invented bank messages written without sight of the reader: none may be
   recorded falsely or put on the wrong account.
4. **Which wallet** (`wallet.ts`). The connected wallet if it is of that
   provider, else the same person's only wallet of that provider in the same
   Space. None, or several: not recorded. MTN messages that reach a bank wallet
   are no longer recorded in it. Only a franc wallet takes a bank message. A
   wallet with no recorded owner counts as the only member's, in a Space with
   one member. Between bank wallets only evidence decides, in this order:
   - the account number, as the owner entered it or as that wallet's earlier
     messages showed it. A number that differs from a learned one is asked about;
   - the running balance: the balance in the message, before the payment and its
     charges, is what the wallet already held (to the franc). It starts from the
     balance typed when the wallet was added, or from one answered question, and
     a payment we never saw breaks it, so the next one is asked about;
   - the bank's name, when the person has one wallet at that bank.
   An account shown on the other side of the payment is never the source. A bank
   that does not say which one it is, with none of this, is always asked about,
   even with one bank wallet. An answer teaches the wallet its number and balance
   (`wallet-lookup.ts` reads the last 40 entries; nothing extra is stored).

A transfer between two own accounts gives two messages with one reference. Money
in from a bank keeps its id with `:IN` added, so neither is dropped as a repeat.

One payment can also give several messages: Bank of Kigali sends a receipt from
its app (`FTCM...`) and alerts from its core system (`FT...`). The same
reference is an exact repeat. With different references `same-movement.ts` looks
at bank transactions of the same wallet, amount and direction within 15 minutes,
or on the same day when one of the two gives no time. The same balance after the
payment means one payment: a second one would have left less. When one of them
gives no balance, two references from two systems also mean one payment, but if
both print the minute they must be within 3 minutes. Further apart they may be two
equal payments, so both are kept, marked `possible_duplicate`. Two references
from the same system are always two payments. Without references both are kept,
marked the same way; only the website shows that mark today, not the phone.

This applies to every bank. It assumes both messages print the same balance: if a
bank's receipt and alert disagree on it, the payment is recorded twice. Messages
of one phone are read in the order they arrived (`earlierOnesDone`), so two that
arrive together still see each other.

### Receipts printed as fields (`receipt.ts`)

Internet and mobile banking receipts have no verb. "Credited account" and
"Debited account" are both there, as names of fields, so the direction comes from
them: a debited account with a "Transaction Charge" line is money out, a debited
phone number is money in, anything else is not read. The status must say it was
completed, and the amount must stand in its own field in francs. The field names
come from a public app that reads these messages, not from real messages seen by
us (`tests/bk-cases.json` is invented). Not read on purpose: dollar payments,
eKash received without a currency (the alert for the same money is read), and
card alerts, whose balance is the card's and not the account's.

### What happens with each message (`triage.ts`)

Exactly one of four things:

| Outcome | When | What the person sees |
|---|---|---|
| record | finished, and read with certainty | a transaction |
| failed | declined, no funds, wrong PIN, over a limit, not completed | a failed entry, or nothing when details are missing. Never money spent |
| ask | their provider reports their own money, but not everything is certain | a red row on Home |
| ignore | codes, offers, loan reminders, requests, pending payments, limits, summaries, chats, warnings | nothing |

`ask` covers: failure and success in one message, an unknown outcome, money
given back, a loan paid into or out of the wallet, a payment with an unclear
part, and a payment that fits several wallets. The reason a message was unread
never raises a question by itself. The message must be of the right kind and
carry the provider's proof: one of reference, balance or own account for money
out, two for money in. Money in with less stays silent on purpose: a stranger
can type "you have received 50,000 RWF", and a red row would make it look real.

`open_message_check` then drops the question if the payment is already recorded
or already asked about, if the message is over three days old, or if five
questions are open. `message_checks` rows are not financial records: no balance,
budget, report or export reads them. Only the person whose phone sent the
message can list or answer them. "Yes" saves the entry through the same path as
a typed one, in one database transaction with the answer. Every answer takes the
message out of `needs_review`, so it is never read again. Unanswered questions
disappear after 14 days.

An Airtel or bank message with no matching wallet is refused by `/capture`
(`422 NO_MATCHING_WALLET`) before anything is stored, and the app offers to add
the wallet. A code, an offer or a reminder is answered `200 ignored`
(`NOT_A_TRANSACTION` in the audit), so the phone does not report an error. Such transactions carry `source`
`airtel_money` or `bank_sms`; what the field reader read carries
`parser_version = adaptive-reader-v1`.

To add a provider or a wording, add invented messages to
`_shared/tests/message-reader-cases.json` first. The test fails on any wrong
amount, fee, balance, direction or provider. Never put a real customer message
there. `ProviderMatchers.kt` is a port of `identity.ts`: change both, and add
the case to `provider-cases.json`, which both sides run.

### `ingest-momo` still runs its own copy

`ingest-momo/index.ts` keeps its inline implementation of this logic for now —
migrating it onto this module is a **separate PR** once the module is proven on
the (dark, low-volume) capture channel. Until then the two implementations must
be kept in step by hand; this file and `_shared/tests/ingestion_pipeline_test.ts`
are the reference.

## `supabase/functions/process-raw-events` (the worker)

Claims `pending` capture `raw_financial_events` rows and normalizes them.

**Gates (both required):** `DEVICE_PAIRING_V2=enabled` and a constant-time
`X-Processor-Secret` == `RAW_EVENTS_PROCESSOR_SECRET` (≥ 32 chars). Missing
either → `404` / `401` no-op. `POST` only.

**Per tick:**

1. `release_stale_processing_capture_events()` — returns rows stuck in
   `processing` (crashed worker) to `pending`.
2. `claim_pending_capture_events(20)` — `UPDATE … SET parse_status='processing'
   … FOR UPDATE SKIP LOCKED RETURNING …` — concurrent-safe lease.
3. For each claimed row:
   - route from the row's `ingestion_connection_id` (`account_id` / `workspace_id`
     from `ingestion_connections`, same routing `ingest-momo` uses).
   - synthesize a `momo_messages` row (`source='iphone_capture_v2'`,
     `message_fingerprint` = the row's `payload_hash`). On `23505` the message is
     already stored. With a transaction → point the evidence at it, `superseded`,
     done. Without one, `readAgain` decides: an attempt that stopped halfway (the
     worker died, or the database refused to save) is read again after 1, 2, 4
     and 8 minutes, then `failed`. While the older Shortcut's reader may still be
     at work, the event stays `pending`. A transaction is unique per message, so a
     second reading cannot record it twice.
   - a failed database lookup is thrown, and the row goes back to `pending`: it
     is never taken for "nothing there".
   - `normalizeInboundMessage(...)` with real `deps`.
   - map result → `raw_financial_events.parse_status`: `processed`→`normalized`,
     `duplicate_transaction`→`superseded`,
     `needs_review`/`account_unavailable`/`accounting_failed`→`failed`,
     `db_error`→`pending` (retried; `raw_payload.processor_attempts` caps at 5,
     then `failed`).
4. Returns `{ ok, claimed, processed, superseded, failed, retried }`.

### `raw_financial_events.parse_status` lifecycle

```
pending ──claim──▶ processing ──▶ normalized   (a transaction exists, canonical_transaction_id set)
                              ├──▶ superseded   (an earlier transaction already covers it)
                              ├──▶ rejected     (unparseable — kept as evidence)
                              ├──▶ failed       (deterministic failure — kept for inspection)
                              └──▶ pending      (transient failure — retried, capped)
stuck `processing` ──release_stale──▶ pending
```

## Config

| Name | Where | Effect |
|---|---|---|
| `DEVICE_PAIRING_V2` | Edge secret | must be `enabled` for the worker to run |
| `RAW_EVENTS_PROCESSOR_SECRET` | Edge secret | ≥ 32 chars, presented in `X-Processor-Secret` |
| `SMS_RECONCILIATION_ENABLED` / `SMS_RECONCILIATION_MODE` | Edge secret | opt-in; same semantics as `ingest-momo` |

## Schedule

`supabase/scheduling/activate_raw_events_processor.sql` (pg_cron, every 1–2 min),
or the Dashboard. Manual: `curl -X POST …/functions/v1/process-raw-events -H
"x-processor-secret: <secret>"`. Idempotent — safe to call at any frequency.

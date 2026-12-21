# WhatsApp customer support: design

Status (2026-12-11): **logic and structure built, dark and unconfigured.** Migration `20270213000000` adds the tables, the service-role adapter functions, the console RPCs and three channel switches (all off); the console has the conversation panel, channel column, needs-reply filter and switches. **Deliberately not built, to be tailored in a later release:** the provider webhook and sender Edge Functions, provider/number setup, secrets, template approval, the in-app "Contact support on WhatsApp" entry (the `support_link_code_issue()` function exists but nothing calls it), retention purge, working-hours and response-time metrics, and the sensitive-text warning in the composer. Until a webhook calls `support_whatsapp_ingest`, the feature is inert, and while `whatsapp_inbound` is off that function writes nothing.

Differences from the sketch below: switches live in `support_channel_controls`; the in-window rate limit is 60 messages per hour and over-limit messages are dropped rather than stored; blocked numbers are not stored; one error code is `reply_template_unavailable`.
Builds on: Customer Support in the console (`console_support_*`, migration `20270123000000`), `inbound-email` webhook conventions, the audit trail (`console_audit_events`), and the console switches/permissions model.

## 1. Goal and non-goals

**Goal.** A customer messages OneLedger on WhatsApp. The message becomes (or joins) a support ticket. Staff read and answer it inside the console. Every message, status change, assignment and reply is recorded against the ticket and audited, so the console is the single record of support, whatever channel it came from.

**Non-goals for v1.**
- No chatbot or AI replies to customers. A human answers. (A staff-approved suggested category is a later, optional step.)
- No payments, balances or transaction data over WhatsApp, in either direction.
- No broadcast or marketing messages. Notification campaigns stay in the Notifications module.
- No changes to the customer app.

## 2. Two facts that shape everything

1. **We do not know customers' phone numbers.** `profiles` holds no phone (sign-in is by email). A WhatsApp sender is therefore an *unknown number* until proven otherwise. Matching a number to an account by guessing is a privacy bug waiting to happen (someone else's number, a shared phone, a recycled SIM). So identity is **earned by proof**, never inferred (section 5).
2. **WhatsApp's customer-service window.** Free-form replies are allowed only within 24 hours of the customer's last message. After that, only pre-approved *template* messages can start or resume a conversation. The console must know the window state and enforce it before sending, not discover it from a provider error. *(Assumption from Meta's WhatsApp Business Platform documentation; confirm current rules and pricing at build time.)*

## 3. Architecture

```
customer WhatsApp ──▶ WhatsApp Business Platform (Cloud API)
                          │ webhook (signed)
                          ▼
              Edge Function  whatsapp-support            ← only unauthenticated door
              verify signature · replay window · size cap · dedupe by message id
                          │ service-role RPC (no direct table writes)
                          ▼
   Postgres:  support_contacts · support_conversations · support_messages
              support_whatsapp_links · support_outbox
                          │ links to
                          ▼
              console_support_tickets (existing, + channel)
                          ▲
                          │ console_* SECURITY DEFINER RPCs (permission + aal2 + audit)
              platform console: Support inbox · ticket conversation · customer page

staff reply ─▶ console_support_reply() ─▶ support_outbox ─▶ Edge Function (sender) ─▶ Cloud API
                                                   ▲                                       │
                                                   └──── status webhooks (sent/delivered/read/failed)
```

Same shape as the existing `inbound-email` function: dark unless configured, every guard inside the function, a missing config is a clean no-op (HTTP 200) so the provider's retry queue is never wedged. The provider sits behind a small adapter (`parseInbound`, `verify`, `send`), so Twilio's WhatsApp API or another BSP could replace Meta's Cloud API without touching the schema or the console.

## 4. Data model (additive; no existing table is altered except one column)

| Table | Purpose | Notes |
|---|---|---|
| `support_contacts` | One row per WhatsApp number | `wa_id` (E.164 digits), `profile_name` (as sent), `linked_user_id` (nullable), `blocked`, `first_seen`, `last_inbound_at`. **Unique on `wa_id`.** Not readable by any client role; the console sees only a masked number (`+250 78•• ••• 123`). |
| `support_conversations` | One open thread per contact | `contact_id`, `ticket_id`, `state` (`open`/`closed`), `window_expires_at` (= last inbound + 24 h), `last_inbound_at`, `last_outbound_at`, `unread_inbound`. At most one `open` conversation per contact (partial unique index). |
| `support_messages` | Append-only message log | `conversation_id`, `direction` (`in`/`out`/`system`), `provider_message_id` (**unique**, the dedupe key), `kind` (`text`/`image`/`document`/`template`/`unsupported`), `body` (nullable), `media_ref`, `sent_by` (staff user, for `out`), `status` (`received`/`queued`/`sent`/`delivered`/`read`/`failed`), `failure_code`, `created_at`. Immutable like the other audit-grade tables, except that `status` may only advance forward. |
| `support_whatsapp_links` | One-time link codes | `user_id`, `code_hash`, `expires_at` (15 min), `used_at`. Code is `OL-` plus 6 characters; only its hash is stored. |
| `support_outbox` | Queued outbound sends | `message_id`, `attempts`, `next_attempt_at`, `last_error`. The sender function claims rows with `FOR UPDATE SKIP LOCKED`. |
| `console_support_tickets` (+1 column) | Existing | `channel text not null default 'staff' check (channel in ('staff','whatsapp'))`. Existing rows and RPCs are unaffected. |

Why a separate conversation/message layer rather than stuffing messages into ticket events: a ticket is a unit of *work* (status, owner, priority); a conversation is the *thread* that may span several tickets over time. Keeping them apart lets one customer thread produce a new ticket after an old one is closed, without losing history.

## 5. Identity: who is this person?

| State | How it happens | What staff see | What staff may do |
|---|---|---|---|
| **Unlinked** | Default for any new number | Masked number, WhatsApp profile name labelled "as sent, unverified" | Read, reply, categorise. Cannot see any account data. |
| **Linked** | Customer proves control of an OneLedger account (below) | Customer reference, "verified by in-app code", and the existing customer page | Same, plus the customer's metadata view. |

**Linking flow (proof, not guess).**
1. In the customer app: "Contact support on WhatsApp". The app asks the database for a one-time code and opens `wa.me/<support number>?text=OL-7K2M9Q`.
2. The customer sends the message. The webhook sees a code that matches a live, unused `support_whatsapp_links` row, marks it used, and sets `support_contacts.linked_user_id`.
3. The function never replies with account information. It only acknowledges: "Thanks, you're connected. How can we help?"

A number linked to one account that later messages with a code from a different account is **not** silently re-linked: it raises a ticket flag ("number already linked to another customer") for staff review. Unlinking is a staff action (audited) or customer-initiated in the app.

Support staff must still **verify the customer before discussing anything about the account** on WhatsApp, even when linked; the console page says so. Nothing sensitive (balances, transactions, PINs, passwords) is ever sent by staff over WhatsApp.

## 6. Inbound logic (the webhook)

1. `GET` handshake: answer the provider's verification challenge when the verify token matches.
2. `POST`: read the body with a size limit; **verify the HMAC signature** (`X-Hub-Signature-256` for Meta) with the app secret against the raw bytes; reject a stale timestamp; otherwise HTTP 401/200 as appropriate. Never trust anything unsigned.
3. For each message: `insert ... on conflict (provider_message_id) do nothing`. A redelivered webhook is a no-op, never a duplicate message.
4. Resolve the contact (create if new). If `blocked`, store the message as `received` but raise nothing and send nothing.
5. If the text is a valid link code, run the linking flow (section 5) and stop.
6. Find the contact's open conversation:
   - open conversation with an open/in-progress/waiting/escalated ticket: append the message; if the ticket was `waiting` (on the customer), move it to `open` and write a ticket event "Customer replied";
   - ticket `resolved` within the last 7 days: reopen it (event: "Reopened by customer message");
   - otherwise: create a conversation and a new ticket (`channel='whatsapp'`, category `feature_assistance` placeholder shown as "Unsorted", priority `normal`, subject = first 80 characters of the message, with a safe fallback for media-only).
7. Extend `window_expires_at` to `now + 24 h`, increment `unread_inbound`.
8. If `support.whatsapp_autoreply` is on and no acknowledgement has been sent for this conversation, queue one: the ticket reference and expected response hours. (Inside the window, so no template is needed.)
9. Media: store only the provider's media id and type, plus size and MIME. Download on demand through the console (server-side, short-lived URL), never expose the provider token. Allow images and PDFs up to a small cap; anything else becomes `unsupported`, and the customer gets a polite "please send text, an image or a PDF".
10. Rate limiting: per number (for example 30 messages/hour) and a global ceiling. Excess is stored but flagged, and the number can be auto-blocked pending staff review.

Always answer 200 quickly once the message is durably stored; do heavy work after, or in the sender function. Failures that should be retried by the provider return 5xx; malformed or unauthorised input never does.

## 7. Outbound logic (staff replies)

1. Staff write in the ticket's conversation panel. The server action calls `console_support_reply(conversation_id, body, client_token)`.
2. The RPC (permission `reply_support_conversations`, aal2) checks, in the database:
   - the conversation is open and the contact is not blocked;
   - **window**: `now() < window_expires_at` for free-form text; otherwise only an approved **template** may be sent (the RPC rejects free text with `window_closed`, and the UI shows the template picker instead);
   - body length and basic content rules (see section 9);
   - idempotency on `(conversation_id, client_token)` so a double click sends once.
3. It inserts a `support_messages` row (`out`, `queued`) and a `support_outbox` row, writes an audit event (`support.whatsapp.reply`, with message id, not the text), and bumps the ticket (`in_progress`, assigned to the replier if unassigned, event on the timeline).
4. The sender function claims outbox rows, calls the provider, stores the provider message id, and retries transient failures with backoff (max attempts, then `failed` with a reason staff can see).
5. Status webhooks advance `status` (`sent` → `delivered` → `read`, or `failed` with a code). Statuses never move backwards.

**Templates.** Pre-approved by the provider, stored in a small `support_templates` table (name, language, body with named variables, approval state). v1 needs two: "We replied to your support ticket {{ref}}. Reply to this message to continue." (re-opens the window) and "Your ticket {{ref}} has been resolved. Reply if you still need help." Template approval takes time and is a prerequisite (section 12).

## 8. Ticket lifecycle with WhatsApp

Existing states are unchanged. Two derived signals are added to the list and dashboard:

- **Awaiting staff**: last message is inbound and the ticket is not resolved/closed. Drives the "Needs attention" queue and the first-response timer.
- **Window**: time left to send free text (`closing in 3 h`, or `closed: template only`).

Targets (configurable constants, to be agreed): first response within 2 working hours; resolution update within 1 working day. The console reports *measured* first-response and resolution times from message timestamps. Nothing is shown as met or breached without real data behind it. Working hours are a setting, not hard-coded.

Auto-close: a `waiting` ticket with no customer reply for 7 days moves to `resolved` with a system event, and the closing template is sent only if the window is still open (otherwise it is skipped, not forced).

## 9. Privacy, safety and abuse

- **Minimum data.** Phone number and message content are the only new personal data. The number is masked everywhere in the console. The unmasked number exists only for the sender function and for an explicit, audited "reveal number" action that needs a reason (permission-gated, rare).
- **Customers will paste secrets.** Messages are scanned on arrival for obvious secret patterns (a 4–6 digit "PIN" next to the word pin, long digit runs that look like card numbers, "password is…"). A match does not delete anything; it stores the message with a `sensitive` flag, shows staff a warning banner, hides the body behind a click, and queues an automatic reply telling the customer not to share PINs or passwords and that staff will never ask. The flag and the click are audited.
- **Staff never ask for secrets.** Canned replies are reviewed; the composer warns on the same patterns before sending.
- **Retention.** Message bodies are purged 90 days after the ticket is closed (metadata, status history and audit events stay). Purge is a scheduled job and audited. The retention period is a decision (section 13). Confirm lawful basis, consent wording and retention against Rwanda's data-protection law with counsel before launch; this document is not legal advice.
- **Consent.** The first inbound message is the customer initiating contact. We reply in-window only. We never message a number that has not messaged us (the sender RPC refuses a contact with no inbound history).
- **Access.** `view_support_messages` and `reply_support_conversations` are separate permissions from `manage_support_tickets`. Opening a conversation with message bodies is audited (once per open, not per scroll). Read-only roles cannot see bodies.
- **Blocking.** Staff can block a number (audited, reversible). Blocked numbers get no replies and raise nothing.
- **Provider secrets** (app secret, access token, verify token) live only in the Edge Function environment. The console app never holds them (it keeps its "no service-role key, two public env vars" property; all console reads and writes go through RPCs).

## 10. Console changes (design)

- **Support list**: a Channel column (Staff / WhatsApp), a **Needs reply** filter and tab with a count, unread badges, and window-closing indicators. The KPI strip gains "Awaiting staff reply" and "Median first response (7 d)", shown as "No data" until there is any.
- **Ticket page**: a Conversation card above the internal timeline, rendered as message bubbles with delivery ticks, media thumbnails behind a click, a composer, a canned-reply picker, a template picker when the window is closed, and a persistent banner for link state ("Unlinked: do not discuss account details" or "Linked to customer 35ed5db8"). Internal notes stay visually distinct and are never sent.
- **Customer page**: "WhatsApp linked" fact and the customer's WhatsApp tickets in Support history.
- **Dashboard**: "Needs attention" gains "N WhatsApp messages awaiting a reply" with the oldest age; links to the filtered list.
- **System Health**: a "WhatsApp support" pipeline (webhooks received, failed sends, queue backlog, oldest queued) using the same Operational/Degraded/Incident/Unknown rules.
- **Communications**: WhatsApp delivery counts alongside email and in-app.
- **Feature Management**: three switches, all default off, console-managed and audited: `support.whatsapp_inbound`, `support.whatsapp_outbound`, `support.whatsapp_autoreply`. Inbound off means the function still verifies and stores nothing beyond a counter; outbound off queues nothing.
- **Settings**: working hours, response targets, canned replies (draft, approve by a different person, like notification templates).

## 11. Security checklist

Signature verification on raw bytes; constant-time compare; replay window; body size cap; unique provider message id for idempotency; contact table unreadable to clients; all writes via `SECURITY DEFINER` RPCs with `console_assert`; `search_path` pinned; outbox claim with `SKIP LOCKED`; audit rows contain ids and outcomes, never message text; append-only message table; rate limits and blocking; no provider tokens in the browser or the console app; media proxied, never linked directly; each new function added to the harness tripwires (authenticated EXECUTE count) with denial tests for non-staff, wrong role and aal1, plus webhook tests (bad signature, replay, duplicate delivery, out-of-order status, window boundary, double-click reply).

## 12. Rollout

| Phase | Scope | Exit criteria |
|---|---|---|
| **0. Setup** (no code) | Meta business verification, a dedicated support number, display name approval, the two templates submitted, a test number | Templates approved; number can send/receive in the provider's test tools |
| **1. Record only** (dark) | Schema, webhook, contact/conversation/message/ticket creation, console read-only conversation view, health pipeline, feature switch | Staff-owned test numbers create and update tickets; duplicate/replayed webhooks are harmless; harness green |
| **2. Reply** | Outbox, sender, window enforcement, statuses, composer, canned replies, templates | Test replies delivered with status ticks; closed window blocks free text |
| **3. Link and measure** | In-app link code, linked-customer view, needs-reply queue, measured response times, auto-close, sensitive-content flag | Two-account test (one linked, one not); no cross-linking; metrics match raw timestamps |
| **4. Public** | Publish the number in the app and on the website behind a flag; staffing and hours agreed | Support owner signs off |
| **Later** | Suggested category (staff-approved), Kinyarwanda canned replies, attachments back to customers, multiple agents' presence | Separate decisions |

Each phase ships dark behind the switches above and is verified before the next is enabled. Production migrations deploy through `deploy-supabase.yml` on a green `main`, before the web deploy.

## 13. Decisions needed from the owner

1. **Provider**: Meta WhatsApp Cloud API directly (cheapest, more setup) or a business solution provider such as Twilio (faster start, per-message markup). The design works with either.
2. **Who answers, and when**: support staff and working hours. This sets the response targets and the auto-reply wording.
3. **Retention** of message bodies (90 days after closure is proposed).
4. **Languages**: English and Kinyarwanda for templates and canned replies?
5. **Number**: a new dedicated support number (recommended), not a personal one.
6. **Legal review** of consent wording and data-protection obligations before Phase 4.
7. **Costs**: provider conversation pricing and any per-template cost are variable and change; confirm current pricing before committing to volume.

## 14. What this does not decide

Billing for WhatsApp conversations, the exact provider SDK or HTTP client, template wording, and the visual design of the conversation panel. Those are settled in Phase 0 and Phase 2.

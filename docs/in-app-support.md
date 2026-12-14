# In-app customer support

Status: built on branch `feat/in-app-support`, **dark and gated in the database**. Nothing is pushed or deployed.

Customer-facing name: **FundEdge Support** (set in one place per surface: `SUPPORT_BRAND` in `web/lib/support/model.ts`, the notification copy in the migration, the mobile strings). The rest of the product, App Store listing, policies and emails still say "OneLedger"; the name difference is an open owner decision (see runbook). Internal identifiers (`console_support_*`, `support_*`) are unchanged.

Operations: see `docs/in-app-support-runbook.md` (release gate, deployment order, rollback, retention, smoke test, App Store and policy handoff).

A signed-in customer opens a support request from the iPhone/Android app (More → Help & support) or the website (Settings → Help & support), follows its status, and talks to OneLedger support in a private thread. Staff answer from the Platform Console.

This extends the support queue that already exists (`console_support_tickets`, the WhatsApp work in `20270213000000`, the console audit trail and role model). It is not a second system.

## Release gate (database-enforced)

`support_channel_controls.in_app_support` is the authoritative switch and ships **off**. Missing row, NULL or anything but `true` reads as off (`support_in_app_enabled()`). The `SUPPORT_ENABLED` env flag only decides whether entry points are shown; it cannot open what the switch keeps shut, and the switch does not replace authorisation (customer functions still scope by `auth.uid()`; staff functions still need staff + MFA (aal2) + permission). Only a `platform_owner` at aal2 can flip it (audited). Either control off means no ordinary customer intake.

| While the switch is off | Behaviour |
|---|---|
| Customer create / reply / reopen / list / read / mark seen | refused: `support_disabled` |
| Customer data export (`support_export_my_data`) | still works |
| Account erasure and retention dry run | unaffected by the switch |
| Staff read, internal notes, status, assignment, resolve, hold | still work, audited (to handle open cases during a rollback) |
| Staff reply | refused: `support_disabled` (it could be neither read nor announced) |
| Notifications | none are written for anyone |

Web/mobile show nothing (404 / hidden row) in either state of the env flag when the database says off.

## What was found, and what that decided

| Found | Decision |
|---|---|
| Console tickets were "staff-logged only" (`source` check), no customer intake | Add source `in_app`; keep one ticket table, one status machine, one audit trail |
| `support_messages` already exists, for WhatsApp (conversation/contact/outbox model) | The in-app thread gets its own table, `support_in_app_messages`. WhatsApp's model is tied to phone numbers and reply windows |
| `platform_admin` already holds `manage_support_tickets`, `view_support_messages`, `reply_support_conversations` | In-app requests are **not** readable with those. New permission `handle_in_app_support`, granted only to `support_agent` and `platform_owner` |
| Notifications are workspace-scoped (`enqueue_notification`, `should_notify`, push + email drainers) | Reuse them. One new event `support.update`, fixed generic copy |
| Account erasure runs `execute_account_deletion` (cron, dark behind `ACCOUNT_DELETION_EXECUTE_ENABLED`) | A trigger on `profiles` deletes the person's in-app requests, messages and internal notes |
| Data export is `assembleAccountDataExport` | Schema v4 adds `supportRequests` and `supportMessages` |
| Mobile config flags drive the More menu | New `support` flag; the row is hidden unless the server says `true` |

## Where things are

| Piece | Path |
|---|---|
| Migration | `supabase/migrations/20270301000000_in_app_support.sql` |
| DB tests (sourced by the harness) | `supabase/migrations/tests/in_app_support.sh` |
| Web model + server calls | `web/lib/support/model.ts`, `web/lib/support/server.ts` |
| Mobile API | `web/app/api/mobile/support/route.ts`, `…/[id]/route.ts` |
| Web pages | `web/app/settings/support/` (list, new, detail), `web/components/support/SupportForms.tsx` |
| Mobile app | `oneledger-mobile/src/app/(app)/support/`, `oneledger-mobile/src/features/support/` |
| Console | `platform/app/(console)/customers/support/requests/` |

## Customer experience

* **Home**: own requests (subject, category, status, last update, preview of the latest message), a "New reply" marker, "Waiting for you" when support asked a question, empty / loading / error states.
* **New request**: topic (ten choices including "Something else"), subject, message. A warning is shown before sending: no passwords, PINs, verification codes, full card/account numbers; support will never ask for them. Optional "share app details" shows exactly what would be attached (platform, app version, screen name) and is off by default. Nothing else is attached: no transactions, balances, contacts, device identifiers or screenshots.
* **Thread**: private, timestamps in the device's time zone and locale, reply box, resolution summary once resolved.
* **Statuses shown**: Open, In progress, Waiting for you, Resolved, Closed. Internally there is also Escalated; customers see it as In progress.

### Status rules (enforced in the database)

| From | Customer can | Staff can |
|---|---|---|
| Open / In progress | reply | reply (→ Waiting or In progress), resolve with a summary, escalate, close, reassign |
| Waiting | reply (→ In progress) | same |
| Resolved | **reopen** (within 14 days of resolution, at most 3 times) | close, or reopen |
| Closed | nothing; start a new request | reopen |

Resolving an in-app request goes through `console_support_in_app_resolve` so the customer always gets a written summary. The older `console_support_set_status` refuses `resolved` for these requests (`use_resolve`).

### Idempotency and abuse limits

* Every create/reply/reopen carries a client token. A retry returns the original; a double tap stores one message. The mobile app keeps one token per draft and mints a new one when the draft is edited (so an edit is never swallowed by an earlier retry).
* The same subject and message sent again within 10 minutes returns the existing request.
* Limits: 5 new requests per 24 h; 10 open at once; 20 customer messages per hour; 8 customer messages in a row without a staff reply. Enforced in the database under a per-customer advisory lock. The mobile endpoints also keep the existing per-IP limit (20 writes/min).
* Input: subject 3–160, message up to 4,000 characters, no control characters, category from a fixed list.

## Staff experience

Console → Customer Support → **In-app requests** (needs `handle_in_app_support`).

* Filter by status tab, category, priority, "needs a reply"; search by reference (`T-00012`) or subject only.
* Thread, reply, resolve, change status, assign (only to staff who hold the permission), internal notes (separate table, never returned by any customer function).
* Account context is deliberately thin: masked email (`j***@gmail.com`), verified yes/no, join date, and the context the customer chose to share. No impersonation, no financial data, no financial actions.
* Every read (`support.in_app_viewed`), reply, resolve, status change and assignment is audited. Audit metadata holds references and status names, never message text.

### Owner setup

1. Give each person who should answer customers the `support_agent` role (or `platform_owner`). Nobody else gains access. `platform_admin` does **not** see these requests.
2. Staff must be enrolled in MFA (existing console rule: `aal2`).

## Data model and privacy controls

* `console_support_tickets`: new `source = 'in_app'`, plus `client_request_id`, `context`, `customer_seen_at`, `last_customer_message_at`, `last_staff_reply_at`, `resolution_summary`, `reopen_count`. `customer_id` is mandatory for in-app requests.
* `support_in_app_messages`: customer-visible thread only. Immutable (no updates). RLS on, no grants to `anon`/`authenticated`; `service_role` has select/insert only.
* Internal notes stay in `console_support_ticket_events` (append-only). Because the two live in different tables there is no visibility flag that could be mis-set.
* Customers have no table access at all. Every customer function is `SECURITY DEFINER`, scopes by `auth.uid()`, and answers `not_found` for anything that is not theirs (no existence oracle).
* Message text is never logged by the web layer, never sent to analytics, and never copied into audit metadata.
* The notification text is fixed: "OneLedger Support — There is an update on your support request. Open OneLedger to read it." It cannot carry message or financial content, so it is safe on a lock screen and in an email subject, whatever the person's push-privacy mode.

## Notifications

`support.update`: **in-app on, email off by default** (catalogue and `notification_default_enabled` both changed; explicit preferences are honoured and tested; other events unchanged). Sent when staff reply or resolve, never when the gate is off. Copy is fixed: "FundEdge Support / There is an update on your support request. Open the app to read it." No subject, message text, names or amounts.

**Push is withheld.** Push is a second delivery of the in-app notification, so it would otherwise follow the in-app preference. A support notice is therefore recorded as already pushed unless the `support_push` switch (off) is on. In-app delivery and unread behaviour are unaffected. Turn it on only after a real-device check of delivery and of the `support_request` deep link. **Email opt-in** exists through preferences, but end-to-end email rendering is unverified; do not advertise it until checked.

If writing the notification fails the reply or resolution stays recorded; the failure is raised as a database `WARNING` containing only the SQLSTATE (no content). Operational surfacing beyond the database log is not built.

## Attachments

**Not built.** Uploads need private storage, short-lived access, type/size limits, malware handling and deletion integration, and there is no verified path in this repository that does all of that for a free-form file. The form says nothing about attachments and no table stores a file.

## Retention, export and deletion

* **Export**: "Export my data" (web and mobile) includes `supportRequests` and `supportMessages` (customer-visible thread and resolution summary; never internal notes, staff identities or audit rows). Export schema version 3 → 4.
* **Deletion**: when the account is erased, the `support_erase_user` trigger on `profiles` removes the person's in-app requests, their messages and the internal notes about them (a one-transaction exception to the append-only guard that only this trigger can open). Staff-logged and WhatsApp tickets keep their existing behaviour (`customer_id` set to null).
* **Account erasure** (tested end to end in the harness: request, grace window, cron queue, `execute_account_deletion`): support data is removed; another customer's is untouched. The web cron route is a no-op until `ACCOUNT_DELETION_EXECUTE_ENABLED=true` and the scheduler is wired (`supabase/scheduling/activate_account_deletions.sql`); the database function itself needs no flag. Export does not depend on the support flag.
* **Retention (proposed: 90 days after the latest Resolved or Closed; pending privacy/legal sign-off)**: `support_retention_run` (service role). The clock is `final_at`, set whenever a request becomes Resolved or Closed and cleared when it becomes active again. Resolved then Closed restarts the clock; reopened requests are never eligible and a later resolution starts a new clock. Dry run (default) returns counts only. The real run needs the `retention_purge` switch (off) and, in the web cron, `SUPPORT_RETENTION_EXECUTE_ENABLED=true`; it locks rows (`SKIP LOCKED`) and re-checks eligibility under the lock, deletes in batches, is idempotent, and writes one audit row with a count. It deletes the ticket, messages, internal notes and the `support_request` notification records. Not scheduled.
* **Holds**: there was no hold mechanism. `retention_hold` (+ reason: dispute / legal_hold / recordkeeping) is set by a platform owner only (`manage_support_holds`, audited, references only). Held requests are skipped. Requests referenced by an account-recovery (MFA reset) record are skipped and reported in the dry run; those records are a security/audit trail. **No case-management system exists to feed holds automatically, so a human must place them before the purge is switched on.**
* **Audit evidence** keeps ticket references (`T-00012`), staff ids and action names; it never holds the customer id, message text or notes, so after deletion a reference cannot be linked to a person. Backups: no backup/PITR policy was found in the repository, so **no customer-facing claim is made about backup deletion**; it needs the platform owner's answer.

## Proposed policy wording (not applied)

Policy files were not edited: the privacy policy is published on deploy regardless of the feature flag, so the wording below should ship with the release that turns support on, after legal review.

> **Support requests.** If you contact OneLedger support from the app or website, we store your request (topic, subject, your messages and our replies, and the app details you choose to share) against your account so we can answer you. Only you and authorised OneLedger support staff can read it. Please don't include passwords, PINs, verification codes or full card or account numbers. Support requests are included when you export your data and are deleted when your account is deleted. We do not use them for advertising and do not send their content to analytics services.

**Support contact.** All FundEdge inbound support mail must be `@cybersafehills.com` (never `@oneledger.me`, which stays the privacy contact). No monitored `@cybersafehills.com` support mailbox is recorded anywhere in the repository, so **none is published and delivery is unverified**. The public page `/legal/support` (usable without signing in, the App Store Support URL) renders only when the owner sets `SUPPORT_PUBLIC_EMAIL` to a verified `@cybersafehills.com` address; until then it is a 404.

### App Store Connect (not changed)

Report for separate approval: App Privacy currently needs "Customer Support — User Content (Other User Content)" **linked to the user**, purpose **App Functionality**, **not used for tracking**, if the iOS build with Help & support ships. I have not seen the published declaration and did not change it; please compare it with this.

## Rollout

See `docs/in-app-support-runbook.md`. Short version: the migration ships every switch OFF, so applying it exposes nothing; turn on only after web, console, roles, policy and an isolated smoke test.

## Tests

* DB (disposable PostgreSQL 17): `supabase/migrations/tests/run_migration_tests.sh` includes 95 support checks: isolation between two customers, staff authorisation (support agent / owner allowed; platform administrator, analyst, aal1 and non-staff denied, including through the older ticket functions), internal notes never reaching customer reads or export, validation, idempotency, rate limits, status rules, reopen window, generic notification and preference handling, export contents, and erasure.
* Web: `deno test web/lib/support_test.ts` (validation, error mapping, flag).
* Mobile: `oneledger-mobile/src/features/support/__tests__/support.test.ts` (validation, retry keys, parsing, failure handling, push routing, More visibility).
* Console: `platform/lib/console/nav.test.ts`.

### Manual smoke test before enabling

1. As customer A: open a request; check it appears in the list as Open.
2. As customer B: confirm A's request is not visible and its URL 404s.
3. As a support agent: reply asking a question; A sees "Waiting for you" and a generic notification.
4. A replies; staff see it; resolve with a summary; A reads it and can reopen.
5. As a platform administrator (not support agent): confirm the in-app queue is absent and its URLs error.
6. Export A's data: support history present, no internal notes.

## Known gaps and unverified behaviour

* Not executed in this environment: Playwright e2e, VoiceOver/TalkBack, keyboard-only pass, contrast check on the new screens. They use existing design-system components and labelled controls, but accessibility is **unverified in practice**.
* The email rendering of `support.update` through the existing email drainer, and a real push on a device, were not exercised (needs configured providers and a phone). The notification row and its generic text were tested in the database.
* Offline: a failed send keeps the draft on screen and the retry reuses the same token. There is no offline outbox and the draft is lost if the app is closed.
* Requests that are never resolved are never auto-closed; there is no scheduler for the 14-day reopen window beyond the check at reopen time.
* Web has no inline "new reply" count in navigation; the list shows the marker.
* Staff cannot yet bulk-assign, set priority, or see response-time metrics.
* The platform's general `console_support_list` no longer includes in-app requests (by design).

## Decisions for the owner

1. **Retention**: approve 90 days after the latest Resolved/Closed (built, off), a hold process, and the backup position.
2. **Support contact address**: verify and provide the `@cybersafehills.com` mailbox; set `SUPPORT_PUBLIC_EMAIL`.
3. **Who answers**: confirm the `support_agent`/`platform_owner` list. `platform_admin` was deliberately excluded.
4. **Email**: off by default (done). Offer as opt-in only after end-to-end rendering is verified.
5. **Attachments**: out of scope until a private-storage design is approved.
6. **Policy and App Store wording** (runbook).
7. **Name**: FundEdge appears nowhere else in the product. Confirm the support name should differ from the app's name (OneLedger) or that the app is being renamed.

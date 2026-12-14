# In-app customer support

Status: built on branch `feat/in-app-support`, **dark** (`SUPPORT_ENABLED` unset). Nothing is deployed.

A signed-in customer opens a support request from the iPhone/Android app (More → Help & support) or the website (Settings → Help & support), follows its status, and talks to OneLedger support in a private thread. Staff answer from the Platform Console.

This extends the support queue that already exists (`console_support_tickets`, the WhatsApp work in `20270213000000`, the console audit trail and role model). It is not a second system.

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

`support.update` (default on for in-app and email; a person can turn either off in notification preferences, and it follows `should_notify`, quiet hours, push permission and device-token removal like every other notification). Sent when staff reply or resolve. If writing the notification fails, the reply or resolution still stands (the notice is created in a guarded sub-block). Tapping a push opens the request (`resourceType: support_request`); an invalid id falls back to the Help & support list.

No new push or email provider, template or secret was added.

## Attachments

**Not built.** Uploads need private storage, short-lived access, type/size limits, malware handling and deletion integration, and there is no verified path in this repository that does all of that for a free-form file. The form says nothing about attachments and no table stores a file.

## Retention, export and deletion

* **Export**: "Export my data" (web and mobile) includes `supportRequests` and `supportMessages` (customer-visible thread and resolution summary; never internal notes, staff identities or audit rows). Export schema version 3 → 4.
* **Deletion**: when the account is erased, the `support_erase_user` trigger on `profiles` removes the person's in-app requests, their messages and the internal notes about them (a one-transaction exception to the append-only guard that only this trigger can open). Staff-logged and WhatsApp tickets keep their existing behaviour (`customer_id` set to null).
* **Not done by this change**: erasure only happens when the account-deletion cron runs, which is a no-op until `ACCOUNT_DELETION_EXECUTE_ENABLED=true`. Until that is on in production, "deleted" accounts' support data is not yet erased by the scheduler. The `console_audit_events` rows keep references such as `T-00012` (no content) after erasure.
* **Retention**: there is **no automatic age-based purge**. Requests stay until the account is erased. See decisions below.

## Proposed policy wording (not applied)

Policy files were not edited: the privacy policy is published on deploy regardless of the feature flag, so the wording below should ship with the release that turns support on, after legal review.

> **Support requests.** If you contact OneLedger support from the app or website, we store your request (topic, subject, your messages and our replies, and the app details you choose to share) against your account so we can answer you. Only you and authorised OneLedger support staff can read it. Please don't include passwords, PINs, verification codes or full card or account numbers. Support requests are included when you export your data and are deleted when your account is deleted. We do not use them for advertising and do not send their content to analytics services.

The public support contact address was not found in the repository (only `privacy@oneledger.me` appears), so none is shown anywhere in this feature.

### App Store Connect (not changed)

Report for separate approval: App Privacy currently needs "Customer Support — User Content (Other User Content)" **linked to the user**, purpose **App Functionality**, **not used for tracking**, if the iOS build with Help & support ships. I have not seen the published declaration and did not change it; please compare it with this.

## Rollout

Nothing runs in production until all of these happen:

1. Merge to `main`. CI runs the migration harness. `deploy-supabase.yml` applies `20270301000000` only after green `main` CI. The migration adds a table and columns and re-issues functions; the re-issues copy the shipped bodies (`20270123000000`, `20270213000000`, `20270207000400`).
2. Deploy web (merge does not auto-deploy; see deploy topology notes). The new routes answer 404 until the flag is set.
3. Deploy the platform console.
4. Assign roles (above).
5. Set `SUPPORT_ENABLED=true` for web in Vercel **after** 1–4. The mobile More row appears only when `/api/mobile/config` says `support: true`.
6. Ship the mobile build that contains the screens (older builds simply have no entry).
7. Smoke test with two disposable accounts and a staff account (see below), then widen.
8. Apply the privacy-policy wording and review App Store Connect with the release that turns this on.

Rollback: unset `SUPPORT_ENABLED`. Data stays; nothing is exposed.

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

* No end-to-end browser or device run. Not executed: Playwright e2e, VoiceOver/TalkBack, keyboard-only pass, contrast check on the new screens. They use existing design-system components and labelled controls, but accessibility is **unverified in practice**.
* The email rendering of `support.update` through the existing email drainer, and a real push on a device, were not exercised (needs configured providers and a phone). The notification row and its generic text were tested in the database.
* Offline: a failed send keeps the draft on screen and the retry reuses the same token. There is no offline outbox and the draft is lost if the app is closed.
* Requests that are never resolved are never auto-closed; there is no scheduler for the 14-day reopen window beyond the check at reopen time.
* Web has no inline "new reply" count in navigation; the list shows the marker.
* Staff cannot yet bulk-assign, set priority, or see response-time metrics.
* The platform's general `console_support_list` no longer includes in-app requests (by design).

## Decisions for the owner

1. **Retention**: keep until account deletion (current), or purge resolved/closed requests after a fixed period (suggest 24 months)? Needs a legal view and a scheduled job.
2. **Support contact address**: none verified in the repo. Provide one if it should be shown.
3. **Who answers**: confirm the `support_agent`/`platform_owner` list. `platform_admin` was deliberately excluded.
4. **Email default**: `support.update` emails default on. Switch to in-app only if you prefer.
5. **Attachments**: out of scope until a private-storage design is approved.
6. **Policy and App Store wording** above.

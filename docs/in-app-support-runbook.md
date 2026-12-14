# FundEdge Support: release runbook

Branch `feat/in-app-support`. Nothing here has been pushed, merged, deployed or switched on. Companion: `docs/in-app-support.md`.

## Switches (all ship OFF)

| Switch | Where | Effect |
|---|---|---|
| `in_app_support` | database, `support_channel_controls`; owner-only, audited | **Authoritative gate.** Off = no customer intake/read/reply/reopen, no staff reply, no notifications |
| `SUPPORT_ENABLED` | web/Vercel env | Shows or hides entry points (web Settings link, `/settings/support*`, mobile `/api/mobile/support*` and the More row). Never opens what the database keeps shut |
| `support_push` | database, owner-only | Phone push for support updates. Off = in-app only |
| `retention_purge` | database, owner-only | Allows the real retention purge |
| `SUPPORT_RETENTION_EXECUTE_ENABLED` | web env | Without it the retention cron route only does a dry run |
| `SUPPORT_PUBLIC_EMAIL` | web env | Public `/legal/support` page exists only when set to a verified `@cybersafehills.com` address |

Console: Customer Support → "In-app support release switches" (platform owner at MFA).

## Deployment order (production workflow: merge → CI → `deploy-supabase.yml` on green main; web and console are deployed separately, merging does not deploy)

1. Merge after review. Main CI runs the migration harness. The migration applies with every switch **off**, so there is no interval in which customer support is reachable, even before the web code exists.
2. Deploy web, then the Platform Console.
3. Verify the off-state (below). Do not continue if anything answers other than `support_disabled`.
4. Assign roles (owner action, not done here): named responders get `support_agent` with MFA enrolled; escalation uses `platform_owner`. `platform_admin` must not receive these requests; confirm in the console that it cannot see the queue.
5. Owner verifies the monitored `@cybersafehills.com` support mailbox (send an approved test message from outside), then sets `SUPPORT_PUBLIC_EMAIL`. Confirm `/legal/support` loads signed out. Put that URL in App Store Connect (release owner).
6. Privacy wording (below) approved and published **before** customer intake starts (the policy publishes on web deploy).
7. Isolated smoke test on a non-production environment with the switch on (below).
8. Mobile build with the screens ships when ready; older builds simply lack the entry.
9. **Pilot:** there is no way to restrict support to a cohort (`in_app_support` and `SUPPORT_ENABLED` are global; no allowlist). Keep the global switch off until one exists. Needed: a pilot allowlist table checked inside `support_in_app_enabled()` per user (database-side), plus a console control to manage it.
10. Retention: leave `retention_purge` and `SUPPORT_RETENTION_EXECUTE_ENABLED` off and the cron unscheduled until privacy/legal approve 90 days, holds are being placed by a human process, and the backup position is known.

## Verify the off-state (after every deploy and after rollback)

* Data API: with a disposable user's JWT, `POST /rest/v1/rpc/support_create_request` (and `support_my_requests`, `support_reply`) must return an error containing `support_disabled`. `support_export_my_data` must still return data.
* App surfaces: web `/settings/support` is a 404; `GET /api/mobile/support` is 404 or `support_disabled`; the More row is absent.
* Console: the in-app queue still opens for support agents; reply is refused with a clear message.
* Not run here: a live PostgREST/Data API. The database tests call the same functions as the `authenticated` role with JWT claims, which exercises the grants and the gate but not the HTTP layer.

## Rollback (stop intake and outbound notices)

1. Platform owner turns `in_app_support` off in the console (takes effect immediately for every caller). Optionally unset `SUPPORT_ENABLED` to hide entry points.
2. Confirm with the off-state checks above.
3. Outstanding requests: staff can still read (audited), add notes, change status and resolve. Customers cannot read, so tell affected people through the public support mailbox if needed. No notification is written while off.
4. Export and erasure continue to work; erasure removes support data with the account. Keep audit review going.
5. Switching back on restores customer access to the same requests.

## Isolated smoke test (disposable identities only)

Two customers (A, B), a `support_agent` with MFA, an account with only `platform_admin`.

| Step | Expect |
|---|---|
| Off: A creates | `support_disabled` |
| Owner turns on | audited |
| A creates, B lists | A sees it; B sees nothing; B reading A's id is not found |
| Agent adds internal note, replies | A sees reply and a generic in-app notice, never the note; no email, no push |
| A replies, agent resolves, A reopens | statuses Open → Resolved → Open; retries store one message |
| Admin-only account | cannot list/read/note/status/assign (also through the older console functions) |
| Export A | requests and thread present, no notes |
| Erase B | B's support data gone, A's intact; audit holds no content |
| Owner off | A cannot read/reply; agent can still read and close out; export still works |

The database part of this runs in `supabase/migrations/tests/in_app_support.sh`. The browser, console UI, mobile and real-device parts have **not** been run.

## Retention operations

`select public.support_retention_run(true)` (service role) shows counts: eligible tickets/messages, held, blocked by a recovery record, oldest closure. Review it, place holds (`console_support_hold_set`, owner), then only with approval turn on `retention_purge` and `SUPPORT_RETENTION_EXECUTE_ENABLED` and schedule `POST /api/cron/support-retention` like the account-deletion tick (`supabase/scheduling/README.md`).

## Privacy wording (draft for review; not applied)

> **Support requests.** If you contact FundEdge Support from the app or website, we store your request (topic, subject, your messages, our replies and any resolution summary) against your account so we can help you. If you choose to share app details, we also store your platform, app version and the screen name you were on. Only you and authorised FundEdge Support staff can read your requests; staff access is logged. We send you an in-app notification when we reply (it never contains the message). We do not use support content for advertising and do not send it to analytics services. Support requests are included when you export your data and are deleted when your account is deleted. We also intend to delete resolved requests 90 days after they are closed unless we must keep them for a dispute, legal or recordkeeping reason. [Retention sentence: only after approval. Backup wording: pending.] You can reach us without signing in at the support address on our Support page. Please don't include passwords, PINs, verification codes or full card or account numbers.

Needs legal review. Publish with the web deploy before intake starts. The existing mobile and web policies are titled "OneLedger"; align the name decision first.

## App Store Connect handoff (not changed)

* Planned classification: **User Content → Customer Support**, linked to the user, purpose **App Functionality**, not used for tracking.
* Optional app details (platform, app version, screen name) are chosen by the person and stored inside the support request. Treat them as part of Customer Support; if the release owner prefers a separate "Diagnostics" entry, that is a policy call. No device identifiers, advertising ids or analytics are involved.
* Support URL: `https://<web origin>/legal/support`, once `SUPPORT_PUBLIC_EMAIL` is set. **Pending:** the URL does not exist until the mailbox is verified. The current declaration was not accessible, so it was not compared.

## Accessibility and device checks: record

Not performed in this environment: keyboard-only web pass, VoiceOver, TalkBack, contrast measurement, Playwright. Static review only: labelled fields, `role="alert"` error regions, `aria-live` on mobile errors, 44pt targets via existing components, plain-text message rendering. Do these on a real browser and devices before the pilot.

## Open decisions

1. Name: "FundEdge" is used for support copy as instructed, but appears nowhere else in the repository (app name, App Store, policies, emails are OneLedger).
2. Verified `@cybersafehills.com` mailbox (blocking for the Support URL and the sign-in-less fallback).
3. Retention (90 days), holds process, backup position: privacy/legal.
4. Pilot cohort mechanism (blocking for a limited pilot).
5. Named responders and `platform_owner` escalation list.

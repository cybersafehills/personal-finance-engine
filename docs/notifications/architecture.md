# Notification system: architecture

Status: foundation implemented and dark. See [status.md](status.md) for what is
verified and what is not, [content-guide.md](content-guide.md) for how messages
are written, and [runbook.md](runbook.md) for activation and troubleshooting.

## What already existed (and is kept)

OneLedger had a working notification spine before this work. It is extended,
not replaced:

| Piece | Where | Notes |
|---|---|---|
| `notifications` table | `20261001000000` | One row per (user, channel); `in_app` read via `read_at`, `email` is an outbox. RLS: own rows, SELECT only. |
| `enqueue_notification()` | same | Fans one event to a Space's members, each row gated by `should_notify()`. Internal only. |
| `should_notify()` + `space_member_notification_prefs` | `20260917000000` | Membership check, security-notable events always on, otherwise per-Space preference or default. |
| Email drainer | `send-notifications` Edge Function, `20261003`/`20261008` | Outbox with leases, Resend. |
| Push drainer | `send-push-notifications`, `20261221000000` | Expo push service, `push_devices`, lease/ack/release, dead-token disabling. Dark: no FCM/APNs credentials yet. |
| Producers | members, budgets (`20261002`), insights (`20261209`), payment requests and referrals (`20270203`) | Each calls `enqueue_notification`. |
| Web inbox + preferences | `web/app/notifications`, `web/app/settings/notifications` | Per-Space event toggles. |
| Mobile inbox + push registration | `oneledger-mobile/src/features/notifications`, `push` | Registers on an explicit tap; validates the payload before routing. |
| Owner Console | `platform/` | Role/permission matrix, MFA, append-only audit, four-eyes approvals. |
| Fold assets + rules | `web/lib/brand/fold.ts` | Fixed allowlists; Fold is deliberately absent from security, payment, access and warning messages. |

Not present before: user-level quiet hours, a lock-screen privacy setting, any
campaign or template store, any cap on optional messaging, experiments.

## What this adds (migrations `20270207000000`, `20270207000100`)

One policy gate in front of **optional** messaging only. Security, payment,
membership and budget producers are unchanged and never pass through it.

```
 Owner Console (author -> second person approves -> turn on)
        |  console_notification_* RPCs (MFA, permission, audit, separation of duties)
        v
 notification_campaigns / notification_templates (versioned, immutable once approved)
        |
 pg_cron (manual) -> run_active_engagement_campaigns()
        |   per user, in this order:
        |   engagement control -> user opt-out -> campaign status/window ->
        |   required capability verified -> has personal Space -> quiet hours (user tz)
        |   -> send window (user tz) -> global weekly cap (3) -> campaign cap ->
        |   cooldown -> template rotation / experiment assignment -> dedupe key
        v
 notifications (engagement=true, template_id+version, dedupe_key, push_safe)
        |
 send-push-notifications -> claim_notification_pushes() REVALIDATES at dispatch:
        opt-out, switches, campaign status, quiet hours, then applies lock-screen privacy
```

### Mapping to the 20-step decision pipeline

Steps 1-3 (event, validate, recipients): producers or `run_engagement_campaign`.
4 (category/priority): `notifications.priority`, template `priority`.
5-9 (preferences, feature, audience, quiet hours, caps): `notification_engagement_decision`.
10 (duplicates): unique `(user_id, dedupe_key, channel)`.
11-12 (template, variables): `send_engagement_notification`, `notification_render` (closed variable list).
13-14 (channel, queue): in-app row now; push is a second delivery of that row.
15-16 (revalidate, dispatch): `claim_notification_pushes` + the Edge Function.
17-18 (outcome, provider feedback): `push_sent_at`, `push_attempts`, `disable_push_devices` (existing).
19 (engagement): `read_at` (observed open). No click tracking is claimed.
20 (retry/expire): existing lease and 5-attempt cap; 24-hour freshness bound.

## Data model

| Table | Purpose | Access |
|---|---|---|
| `notification_controls` | Master `engagement`, `engagement_push`, `engagement_weekly_cap` (3), and `capability.*` verification switches. All engagement switches ship OFF. | service role; console RPC (Owner only) |
| `user_notification_settings` | Per user: tips on/off, tips-to-phone on/off (default off), Fold on/off, lock-screen privacy (default `private`), quiet hours (default 21:00-07:00). Time zone from `profiles.timezone`. | own SELECT; written by `set_my_notification_settings` |
| `notification_campaigns` | Series definition, audience (closed criteria), caps, window, lifecycle. | service role; console RPCs |
| `notification_templates` | Versioned copy, locale, destination **key**, style, Fold flag, approval. | service role; console RPCs |
| `notification_experiments` + `_assignments` | Deterministic, stable assignment with a control group. | service role |
| `notification_suppressions` | Why an optional message was not created (counts only). Purged at 90 days. | service role |
| `notifications` (+columns) | `engagement`, `campaign_key`, `template_id`, `template_version`, `dedupe_key`, `push_safe`, `priority`, `destination`. | unchanged RLS |

All user-linked rows cascade on account deletion (erasure test included).

## Decisions worth knowing

- **Opt-in for phone delivery.** Tips appear in the in-app inbox by default
  (passive), but reach the lock screen only after the user turns that on and
  the operator has enabled `engagement_push`.
- **Lock-screen text is private by default.** `claim_notification_pushes`
  returns generic text unless the row is authored, amount-free copy flagged
  `push_safe`, or the user chose Standard/Detailed. Standard sends a fixed topic sentence
  for financial alerts (`notification_push_text`): add one there for each new event.
- **Destinations are keys, not URLs.** A template can only name one of eleven
  logical destinations; each client resolves it. Unbuilt destinations
  (`subscription`) resolve to no link.
- **Separation of duties.** Authoring needs `manage_notification_campaigns`
  (Platform Admin / Owner); approval needs `approve_notification_campaigns`
  (Owner) and can never be by the author (RPC check and table CHECK).
- **Templates are frozen once approved.** Edit = new version. Each
  notification stores the version it used.
- **Quiet hours exempt** security-notable, payment-request, transaction,
  billing and subscription events; everything else waits (up to the 24-hour
  push freshness window).
- **Sending uses the user's personal Space** (`notifications.workspace_id` is
  required); campaign copy contains no Space or financial data.

## Events and producers

| Event key | Producer | State |
|---|---|---|
| `transaction.large` | triggers on `transactions` (each person's `alert_large_transaction_rwf`, RWF 100,000 by default; no imports, history, suspected duplicates or payments you typed in) | implemented, default in-app |
| `goal.contribution` | trigger on `goal_contributions`; never the person who added it, and not on top of `goal.milestone` | implemented, default in-app |
| `owner.transferred` | trigger on `workspace_memberships.role`, to or from Owner | implemented, always on |
| `source.sharing_changed` | trigger on `source_space_links`; household members other than the account's owner | implemented, always on |
| `report.daily` | trigger on `report_runs` for people with scheduled daily reports | implemented, default in-app |
| `report.weekly`, `report.monthly` | `/api/cron/period-summaries`, needs `supabase/scheduling/activate_period_summaries.sql` | implemented, default in-app |
| `goal.milestone` | trigger on `financial_goals.current_amount_minor` (25/50/75/90/100, highest crossed, once per goal+threshold) | implemented, in default in-app set |
| `engagement.campaign` | campaign run | implemented, dark |
| existing keys | unchanged | unchanged |

Not built (no authoritative source or out of scope here): weekly/monthly
spending-change notes, activation and inactivity triggers, daily/weekly report
"ready" notes (the existing report schedulers own those), subscription/trial
notes (billing not connected), security-event notes beyond the existing
security-notable set. Contracts and copy rules for them are in the content
guide so they can be added through the same gate.

## IAM

| Permission | Roles |
|---|---|
| `view_notification_analytics` | platform_owner, platform_admin, read_only_analyst |
| `manage_notification_campaigns` | platform_owner, platform_admin |
| `approve_notification_campaigns` | platform_owner |
| `manage_notification_controls` | platform_owner |

Console responses carry counts and authored copy only. No recipient lists,
amounts, balances or message history.

## Metric definitions

- **created**: in-app rows created in the window for the campaign.
- **read rate**: read / created. Observed open, not causation.
- **push handed off**: rows whose push the push service accepted. This is
  provider acceptance, **not** confirmed device delivery.
- **suppressed**: optional messages deliberately not created, by reason.
- Conversion needs a defined population and attribution window and, for any
  causal claim, the experiment control group. None is reported today.


## Phase 3 additions

- `notification_campaigns.audience`: `everyone | not_activated | inactive_14d | inactive_30d | spending_up | test_users`,
  evaluated by `notification_user_in_audience()` from the person's own data only. Editable
  on drafts via `console_notification_campaign_save(..., p_audience)`.
- `subscription_notifications` control; `run_trial_notifications()` (fact-driven from
  `workspace_plans.trial_ends_at`); `notify_subscription_event()` for a future billing
  integration; `notify_plan_changed` trigger. Events `subscription.trial` and
  `subscription.billing` are transactional, owner-addressed, idempotent.
- `notification_template_problems()` gained `implies_observation`.

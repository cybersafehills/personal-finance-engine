# Notifications: activation, rollback and troubleshooting

> Go-live (20270330000000): the engagement switch is on and six series are active; see
> [status.md](status.md#go-live-migration-20270330000000). The steps below describe the
> original gated activation and remain valid as the rollback procedure.

Nothing below has been run against production. Merging to `main` deploys the
two migrations automatically (Deploy Supabase) but they are inert: every
engagement switch ships off, every seeded campaign is a draft, no cron exists.

## Required configuration

| Item | Where | Needed for |
|---|---|---|
| `PUSH_NOTIFICATIONS_ENABLED=true`, `NOTIFICATION_CRON_SECRET`, optional `EXPO_ACCESS_TOKEN` | Supabase Edge secrets | any push (existing) |
| Android: Firebase `google-services.json` as EAS file env + FCM v1 key | EAS | Android push (see `docs/mobile-push.md`) |
| iOS: APNs key via EAS credentials | EAS, needs Apple membership | iOS push |
| Schedule `send-push-notifications` every minute | Supabase | push (existing) |
| `supabase/scheduling/activate_engagement_campaigns.sql` | SQL editor, by hand | campaign runs |
| Console staff with roles (owner approves, admin authors) | `console_staff` | campaigns |

SMS, web push and email campaigns are **not** wired and stay off. No new
provider, secret or paid dependency is introduced.

## Activation order (each step is separate and reversible)

1. Merge; confirm migrations applied. Nothing changes for users.
2. Console > Notifications: a Platform Admin edits/submits templates; a
   Platform Owner approves them (not their own).
3. Submit the campaign; a different Owner approves; turn it on.
4. Platform Owner turns on **engagement** (in-app only). Apply
   `activate_engagement_campaigns.sql`. Watch "Suppressed" and read counts.
5. Only after push is verified on a real phone: turn on **engagement_push**.
   Users still opt in individually.
6. **Life After *182#** copy says only that the long USSD process is gone: the
   user picks who and how much, OneLedger prepares the code and opens the
   dialer, and the user approves with their PIN on the phone's own screen. It
   does not claim payments happen fully inside OneLedger, so the campaign no
   longer requires `capability.mobile_money_pay`. That control stays off and
   gates any future "fully in-app payment" claim. Never write "no more dialer"
   or "no more PIN screen" until that path exists and is verified.

## Rollback

- Immediate: Console > Safety switches > turn **engagement** off. It stops new
  messages and, because push is revalidated at dispatch, pending pushes too.
  A push already handed to the provider cannot be recalled.
- Per campaign: Pause or Cancel.
- Scheduler: `select cron.unschedule('engagement-campaigns');`
- Schema: the migrations are additive. `goal.milestone` can be stopped with
  `drop trigger notify_goal_milestone on public.financial_goals;`. The alerts
  from `20270404000000` stop the same way: `notify_large_transaction_insert` and
  `notify_large_transaction_settled` on `transactions`, `zz_notify_goal_contribution`
  on `goal_contributions`, `notify_owner_change` on `workspace_memberships`,
  `notify_source_sharing_change` on `source_space_links`,
  `notify_daily_report_ready` on `report_runs`. Summaries:
  `select cron.unschedule('period-summaries');`. Reverting
  `claim_notification_pushes` means re-applying its body from
  `20261221000000_push_devices.sql`. Do not drop columns on `notifications`
  in production; stop writing them instead.

## Troubleshooting

| Symptom | Check |
|---|---|
| Push not arriving | Console push devices (active/invalid) and backlog; `PUSH_NOTIFICATIONS_ENABLED`; the row is within 24 h, unread, and the phone registered *before* it; user is not in quiet hours for an optional event; for tips, `engagement_push` and the user's own opt-in. |
| Invalid credentials | Expo returns a credentials error; fix FCM/APNs in EAS. Tokens reported `DeviceNotRegistered` are auto-disabled. |
| Campaign sends nothing | Console "Why optional messages were not sent": `Master switch off`, `Campaign not active`, `Promoted feature not verified`, `Outside send window`, `Quiet hours`, caps. Also check at least one approved template exists in the user's language or English. |
| Duplicates | Cannot occur for one `(user, dedupe_key, channel)`; if two rows look alike they have different dedupe keys. Check `notifications.dedupe_key`. |
| Wrong time of day | Window and quiet hours use `profiles.timezone`; check that value, not the server clock. |
| Failed deep link | Destination is a key; an unbuilt key (e.g. `subscription`) intentionally has no link. |
| Preference not honoured | Optional rows consult `user_notification_settings` at create *and* at push dispatch; per-Space toggles still govern budget/goal/etc. events. |

## Proving a campaign in production on test accounts only

Use the `test_users` audience. It resolves only to accounts listed in
`notification_test_recipients`, which clients cannot read or write. Nothing
else about the gate changes: the master `engagement` switch, four-eyes
template approval, quiet hours, caps and opt-out all still apply.

```sql
-- add yourself (service role / operator SQL only)
insert into public.notification_test_recipients (user_id, note)
select id, 'owner test' from auth.users where email = '<your email>';
-- remove when done
delete from public.notification_test_recipients;
```

Then set the campaign's audience to "Test accounts only" in the console, get a
second Owner to approve its templates and the campaign, turn on `engagement`,
and the next 30-minute tick (or `select public.run_active_engagement_campaigns(3, 200)`)
reaches only the listed accounts. Roll back by turning `engagement` off.

## Who may approve

Approval needs a Platform Owner who did not write, edit or submit the item,
including the pre-loaded drafts that have no author. With a single Owner
account, a Platform Admin must submit (and edit), or a second Owner is needed.

## Testing

- SQL: `supabase/migrations/tests/notification_engagement.sh`, run by
  `run_migration_tests.sh` (about four minutes locally on PostgreSQL 17).
- Web: `deno test web/lib/notification-engagement_test.ts web/lib/notification-destinations_test.ts web/lib/brand/brand_test.ts`.
- Console: `npm test`, `npm run typecheck`, `npm run lint` in `platform/`.
- Real-device push, lock-screen behaviour, rich notifications and cold-start
  deep links have **not** been tested; simulators cannot prove push delivery.


## Mobile Money capability: how it gets switched on

`capability.mobile_money_pay` is a verification record for any claim that payments
happen fully inside OneLedger (Life After *182# no longer needs it: its copy only
says the long USSD process is gone). It is not a feature flag: switch it on only after ALL of these are true, in production,
by a Platform Owner (audited):

1. The supported Mobile Money payment path (Assisted Pay) works end to end for a
   real merchant payment on a real phone and the USSD string opens correctly.
2. Every Life After *182# template is approved by a second person and passes the
   content rules (the database rejects copy that claims to observe USSD use).
3. Kinyarwanda copy, if used, has a recorded native review.
4. The `engagement` master control is on and the series is approved and active.

Wording decision (final): the series may reminisce or invite ("Remember *182#?",
"Goodbye, long menus."). It must never state or imply that OneLedger can see
someone's USSD or other-provider activity. See `content-guide.md`.

## Trial and subscription notices

- Control: `subscription_notifications` (off by default). Trial 7/3/1-day and
  trial-ended notices are driven by `workspace_plans.trial_ends_at`; they need no
  billing provider. Recipients: the Space's active owners.
- Renewal, payment-failure, cancellation and price-change notices are created by
  `notify_subscription_event()` (service role). A future billing integration calls
  it; until then those notices never occur.
- Scheduling: see `supabase/scheduling/activate_engagement_campaigns.sql`
  (`trial-notifications`, daily). Apply manually after review; unschedule to stop.

# Mobile push notifications

How the OneLedger mobile app receives push notifications (ADR 0019 section 8,
mobile PR 7). Everything here is **dark until activated**: see
[Turn on iPhone alerts](#turn-on-iphone-alerts).

## Design

Push is a **second delivery of the existing in-app notifications**, not a new
channel. Every `notifications` row with `channel = 'in_app'` already passed
`should_notify(..., 'in_app')`, so anything a user silenced in-app is not
pushed either, and there is no new preference surface.

```
enqueue_notification()  ->  notifications (channel='in_app')
                                   |
        send-push-notifications (scheduled Edge Function)
          claim_notification_pushes()  -- lease, FOR UPDATE SKIP LOCKED
          POST https://exp.host/--/api/v2/push/send
          ack / release / disable_push_devices
                                   |
                         Expo push service -> FCM / APNs -> phone
```

## Database (`20261221000000_push_devices.sql`)

| Object | Who | Purpose |
|---|---|---|
| `push_devices` | RLS: select own | One row per app install: Expo token, platform, `created_at`, `disabled_at` |
| `register_push_device(token, platform, revoke_secret)` | authenticated | Upsert the caller's token with the hash of the phone's secret and the sign-in session; a token re-registered by another user moves to them and restarts `created_at`; keeps the 10 most recent per user |
| `unregister_push_device(token)` | authenticated | Delete the caller's own token (sign-out / alerts off) |
| `revoke_push_device(token, secret)` | anyone holding both | A signed-out phone removes its own row. Same answer whether or not a row matched |
| `notifications.push_*` columns | - | Claim token, claim time, attempts, `push_sent_at` |
| `claim_notification_pushes` / `ack_…` / `release_…` | service role | Lease, complete, retry |
| `disable_push_devices(tokens, reason)` | service role | Stop sending to tokens the push service reports dead |

A row is pushed only when **all** hold: unread; created in the last 24 hours;
fewer than 5 attempts; the user has an active device **registered before the
notification was created** (a newly installed phone is not flooded with old
news). The phone's sign-in session must also still exist: nothing is sent to a
phone whose session was signed out, revoked or expired (`20270313000000`).

## Edge Function `send-push-notifications`

- `POST` only, header `x-notification-cron-secret` (the same
  `NOTIFICATION_CRON_SECRET` as `send-notifications`). `verify_jwt = false`.
- Clean no-op unless `PUSH_NOTIFICATIONS_ENABLED = true`.
- One message per (notification, phone). `data` carries IDs only
  (`notificationId`, `eventKey`, `resourceType`, `resourceId`).
- A notification is done when any phone accepts it. `DeviceNotRegistered`
  disables that token. Other failures release the claim for a later run.
- Logs counts only: never titles, bodies or tokens.

**Privacy note.** The push shows the notification's `title` and `body` on the
lock screen, exactly as written by the producer. Producers that include
amounts will show them there. If that is not wanted, shorten the text at the
producer or add a generic-body option here.

## App

- `src/features/push/push.ts`: asks permission **only** when the user taps
  "Phone alerts" (Notifications), gets the Expo token, calls
  `register_push_device`. Re-registers silently on launch.
- The push controls are shown only when the build sets
  `EXPO_PUBLIC_PUSH_ENABLED=true`. Leave it unset until the checklist below is done.
- The token is stored with the id of the account that turned alerts on
  (`push.owner`). A token left behind by a forced sign-out is never
  registered for the next account, and the Phone alerts switch reads "off"
  whenever the phone's own notification permission is off. A rotated token
  replaces the old one on the server at launch. Sign-out is bounded (8 s per
  remote step) and always clears local state; every sign-out path, including
  a server-ended session, runs `clearLocalUserState`
  (`src/features/auth/sign-out-cleanup.ts`).
- `PushBridge`: opens the right screen when a notification is tapped
  (`pushTarget`: a transaction opens its detail; everything else opens the
  notifications list). The payload is validated before it is used as a route.
- `/notifications`: the in-app list (works without push), mark read / mark
  all read via the existing database functions.
- Real phones only; simulators, emulators and the web preview cannot receive
  pushes.
- The capture engine ignores OneLedger's own notifications
  (`IGNORED_NOTIFICATION_PACKAGES`), so a push is never captured as a
  transaction message.

## Asking on Home

A build with push on asks once, on Home (Classic and Minimal): "Turn on phone alerts?"
(`PhoneAlertsCard`). The phone's own permission question comes only after "Turn on". It is
not shown when alerts are on or coming back after signing in, when the person turned them
off themselves, when the phone has blocked them, or while Home is still introducing
Automatic Tracking. Closed or answered, it stays away for that account on that phone.

## Signing out

A signed-out phone must not show the previous person's alerts, online or not.

| Case | On the phone | On the server |
|---|---|---|
| Sign-out or alerts off, online | iOS stops accepting pushes, shown alerts are cleared, token and secret forgotten | Row removed at once |
| Sign-out with no connection | Same, at once | Removal is kept in the secure store and retried at launch, on return to the app and when the connection returns. No sign-in needed |
| Server ended the session | Same, when the app notices | Sender skips the phone as soon as the session is gone |
| Same person signs in again | Alerts come back on by themselves if they were on and the permission still stands. Turning the switch off is remembered too | New row |
| Someone else signs in | New secret | The row moves to them. A late removal from the previous person does nothing |
| Token rotated | New token and secret | The old token is removed with its own secret |
| App deleted and reinstalled | iOS keeps the secure store, so the session and the list survive | The old token is reported dead and disabled |
| Permission turned off in Settings | iOS shows nothing; the switch reads off | Row stays until the next change |

If iOS refuses the local step and the phone stays offline, an alert sent before
the server learns of the sign-out can still arrive. By default it says only
"You have a new notification".

## Activation checklist

**iPhone alerts have been live in production since 2026-12-21.** The sender runs every
minute, and a test alert reached a real iPhone. Android is connected (Firebase file and key are at Expo
since 2026-12-29) but no alert has reached an Android phone yet; the first build with it is 1.0.0 (14).

| # | Step | Who | Status |
|---|---|---|---|
| 1 | Expo project (`@dolyindesign/oneledger`, `extra.eas.projectId`) | done | **Done** |
| 2 | Android: Firebase + FCM credentials | done | **Done** 2026-12-29: `GOOGLE_SERVICES_JSON` (preview, production) and the FCM V1 key |
| 3 | iOS: APNs key in EAS | done | **Done**: listed in `eas credentials` for `me.oneledger.app` |
| 4 | Migrations (incl. `20270313000000`) and `send-push-notifications` in production | done | **Done** |
| 5 | iOS build with `EXPO_PUBLIC_PUSH_ENABLED=true` | done | **Done**: 1.0.0 (3), TestFlight. Android from 1.0.0 (14) |
| 6 | `NOTIFICATION_CRON_SECRET` in Edge Functions and Vault | done | **Done** 2026-12-21. Do not create it again |
| 7 | Schedule (`supabase/scheduling/activate_push_notifications.sql`) | done | **Done** 2026-12-21, runs return 200 |
| 8 | `PUSH_NOTIFICATIONS_ENABLED=true` | done | **Done** 2026-12-21 |
| 9 | Test on a real iPhone | done | **Done** 2026-12-21: one alert arrived on TestFlight 1.0.0 (3). Not confirmed: that tapping it opens the forecast |

## Turn on iPhone alerts

All done in production; kept for a new project or a rollback. After running the rollback
file, only D (and E, if the switch was unset) is needed again, never C. Nothing is sent
to anyone until step E.

**A. Apple push key.** Interactive; needs the Apple sign-in. Choose the `production`
profile, then Push Notifications. If a key is listed, stop there; otherwise let EAS
create one. The command fails with "Failed to resolve plugin" unless the app's packages
are installed, so run `npm ci` in `oneledger-mobile` first.

```sh
cd oneledger-mobile && npx eas-cli@latest credentials -p ios
```

**B. Check the build can register.** On the iPhone (1.0.0 build 3): Settings ->
Notifications -> Notification settings -> **Phone alerts** on, and allow. If the switch
stays on, the build is signed for push. If it goes back off with "Couldn't turn
notifications on", try once more on a good connection; if it still fails, the build is
probably not signed for push: make a new iOS build after step A.

**C. Shared secret.** Run from the linked checkout. It makes one random value and stores
it in Vault and then Edge Functions, without printing it. If the Vault entry already
exists it stops and changes nothing. If only the second half fails, run
`delete from vault.secrets where name = 'notification_cron_secret';` and start again.

```sh
(S=$(openssl rand -hex 32); supabase db query --linked "select vault.create_secret('$S', 'notification_cron_secret', 'Shared secret for send-push-notifications') is not null as stored" && supabase secrets set NOTIFICATION_CRON_SECRET="$S" --project-ref zttxsaiywkfrbdxgzbjd)
```

`send-notifications` (email) uses the same secret. This does not start emails: they are
unscheduled and need their own switch and key.

**D. Schedule.** Run `supabase/scheduling/activate_push_notifications.sql` in the SQL
editor, wait two minutes, then run its "Verify" queries. Expect status 200 and
`"enabled":false`.

**E. Turn sending on.**

```sh
supabase secrets set PUSH_NOTIFICATIONS_ENABLED=true --project-ref zttxsaiywkfrbdxgzbjd
```

From here every person who has turned Phone alerts on gets their real alerts.
`EXPO_ACCESS_TOKEN` is needed only if "enhanced push security" is on in the Expo project.

**F. Test.** Outside quiet hours, put your address in
`supabase/scheduling/send_test_push.sql`, run it and lock the phone. It should arrive
within about a minute. Lock-screen detail decides the words: Private (the default) says
only "You have a new notification.", Standard names the topic, Detailed shows the full
text. Tapping it opens the forecast.

If `push_sent_at` is filled but nothing arrives, Expo accepted the alert and Apple did
not: check step A. The sender does not read Expo's delivery receipts, so this failure is
not logged.

**Stop:** run `supabase/scheduling/deactivate_push_notifications.sql`.

Tips and Fold's notes have their own switch (`engagement_push`), which a Platform Owner
controls in the console. It was on in production on 2026-12-22; each person must still
turn on "Send tips to this phone". Support replies also go to phones: their switch
(`support_push`) is on too.

## Android: Firebase (about 15 minutes, your Google account)

The project already exists: `oneledgercompanion`, owned by the company's Google account, with the
Android app `me.oneledger.companion` in it. All five steps were done on
2026-12-29; they are kept for a new project. `EXPO_PUBLIC_PUSH_ENABLED=true` is set for Android in
`eas.json`.

Without this an Android build cannot get a push token; the app says "Phone
alerts aren't set up in this version of the app yet." (`push-errors.ts`).

1. <https://console.firebase.google.com> -> **Add project** (name it
   OneLedger; Analytics can stay off).
2. **Add app -> Android**, package name **`me.oneledger.companion`** (must
   match exactly). Download **`google-services.json`**.
3. Give the file to EAS (do not commit it; it is git-ignored):
   ```sh
   cd oneledger-mobile
   npx eas-cli env:create --name GOOGLE_SERVICES_JSON --type file \
     --value ./google-services.json --visibility sensitive \
     --environment preview --environment production
   ```
   `app.config.ts` picks it up automatically (`android.googleServicesFile`);
   no code change. Without the variable the field is omitted and builds work
   as before.
4. **FCM v1 credentials for Expo.** In Firebase: Project settings -> Service
   accounts -> **Generate new private key** (a JSON file). Then
   `npx eas-cli credentials` -> Android -> the `production` (and `preview`)
   profile -> **Google Service Account** -> *FCM V1 key* -> upload that JSON.
   Delete the downloaded key file afterwards; it is a secret.
5. Make a new Android build (`eas build -p android --profile preview`). A
   build made before this step does not include Firebase.

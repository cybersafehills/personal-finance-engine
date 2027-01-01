# Launch: open OneLedger and let early sign-ups in

There is **no launch date**. While `PRELAUNCH_HOLD_ENABLED=true` (web), new
web sign-ups are held (`web/lib/prelaunch.ts`) and everyone sees "Launching
soon": the app's `/prelaunch` page, the welcome email, and the marketing site.
The hold ends only when a Platform Owner flips the **launch switch** in the
platform console (**Platform > Launch**, table `public.platform_launch_state`,
migration `20270414000000`).

Launching does the public launch set and nothing else:
- ends the hold: new sign-ups go through the normal confirm-your-email flow;
- the marketing site's start buttons switch from "Get early access"
  (`/waitlist`) to "Get started" (sign-up) and "Launching soon" disappears
  (the site asks `GET https://app.oneledger.me/api/launch-status`);
- it does **not** touch any other feature flag (billing, ad counting, credits
  and so on stay as they are).

Accounts created during the hold are **unconfirmed**. Nothing is emailed to
them until someone sends the opening batches (below). Each gets a real
"confirm your email" message (Supabase Auth resend), so proof of inbox
ownership is kept and the person lands in their original account and
workspace. Nothing is bulk-confirmed.

## Who / when
- **Who:** a Platform Owner (only `platform_owner` has `manage_launch`;
  Platform Administrators can see the page and the count). Two-step sign-in
  is required, as for every console action.
- **Before:** the web deploy with this change and the migration are live, and
  the marketing site was last published with `PUBLIC_WAITLIST_ENABLED=true`.
- **Hold the announcement** until a held test account (yours, created during
  the hold) has received the email, confirmed, and reached Home.

## Launch
1. Console > Platform > Launch. Type `LAUNCH`, press **Launch**. Audited as
   `launch.opened`.
2. Web servers notice within 30 seconds (`LAUNCH_STATE_CACHE_MS`); the
   marketing site asks `/api/launch-status` on every page view (not cached).
3. Press **Send next batch** (default 25, max 100) until "Still to email" is 0.
   Each batch is audited as `launch.opening_batch`. Then check once an hour for
   the first day.

**Undo launch:** type `HOLD`, press **Go back on hold** (audited as
`launch.held`). New sign-ups are held again and the websites say "Launching
soon". People who already confirmed keep their access.

## Same job from the command line
The console button calls `POST /api/console/launch-opening` with the staff
member's own token. The cron route does the same with the cron secret:
```bash
# Dry run (allowed any time). Counts only, no addresses.
curl -s -X POST -H "x-report-cron-secret: $REPORT_CRON_SECRET" \
  "https://app.oneledger.me/api/cron/prelaunch-opening?dry_run=1"

# Send, in batches. Repeat until "remaining": 0.
curl -s -X POST -H "x-report-cron-secret: $REPORT_CRON_SECRET" \
  "https://app.oneledger.me/api/cron/prelaunch-opening?batch=25"
```
Both return `409 not_launched` until the switch is flipped. Response:
`eligible`, `sent`, `failed`, `remaining` (the cron route also returns
per-account outcomes by id prefix only). Neither ever returns an address.

## Retry and failure
- Safe to re-run: an account already sent is skipped; a failed send is **not**
  marked sent, records `app_metadata.prelaunch_opening_error` (code + time) and
  is retried on the next run. Overlapping runs skip an account claimed in the
  last 15 minutes.
- If `failed` > 0 (usually the Auth email rate limit or SMTP outage): wait,
  send again. Use a smaller batch if it is rate limiting.
- Self-serve fallback: a held person who signs in with the right password after
  launch gets a fresh confirmation and the verify page (code, link, resend).
  Links and codes last one hour.
- If the web app cannot read the switch, it treats OneLedger as **not**
  launched (the hold stays on). The marketing site keeps "Get early access"
  if the app cannot be reached.

## Separate tracks
- **Web activation** (this job) is independent of the **waitlist**
  (`waitlist_signups`): the waitlist stores contacts only, sends nothing, and
  creates no account. Inviting it is a manual export/campaign.
- Mobile store availability is announced only after each listing is confirmed.

### Android first
1. Wait until the Google Play page opens for a signed-out visitor in Rwanda.
2. Publish the marketing site with every setting it already has, plus
   `PUBLIC_ANDROID_PLAY_STORE_URL=https://play.google.com/store/apps/details?id=me.oneledger.companion`.
   Leave `PUBLIC_IOS_APP_STORE_URL` empty: the site then shows the Google Play
   button, says "Android and the web", and says the iPhone app is coming soon.
   Setting the App Store link later brings back the wording for both phones.
3. Press **Launch** the same day. The help page tells iPhone owners to use the
   web version, which takes new people only once the switch is on.
4. Email the early-access list after 1 to 3. The draft is
   `docs/launch/early-access-email.ts`. Nothing sends it. Replies must reach
   contact@cybersafehills.com, because it asks for them and is how people leave
   the list.

## App Review during the hold
The hold never applies to an account whose email is confirmed and whose
`app_metadata` has no `prelaunch_hold` (`isSignInHeld` in `web/lib/prelaunch.ts`,
proved in `prelaunch_test.ts`). To prepare the reviewer's account:
1. Create it **in the app** (Create account, then the emailed code). Do not create
   it on the website: the website marks new accounts as held.
2. In Supabase > Authentication > Users, open it and check that the email is
   confirmed and that `app_metadata` has no `prelaunch_hold`.
3. If it was made on the website, delete it and make it again in the app.
4. Leave two-step verification off for it. Sign out, then sign in again on a
   real iPhone with the hold still on. This is the final proof.

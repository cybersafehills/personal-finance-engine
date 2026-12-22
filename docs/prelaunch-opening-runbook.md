# Launch-day opening: let countdown sign-ups in

Accounts created during the pre-launch hold (`web/lib/prelaunch.ts`) are
**unconfirmed**. At the cutoff (`PRELAUNCH_LAUNCH_AT`, default
`2027-01-01T00:00:00+02:00` = `2026-12-31T22:00:00Z`) the hold lifts by itself,
but nothing is emailed until the opening job runs. The job sends each held
account a real "confirm your email" message (Supabase Auth resend), so proof of
inbox ownership is kept and the person lands in their original account and
workspace. Nothing is bulk-confirmed.

## Who / when
- **Trigger:** the on-call operator, as soon as the cutoff has passed. Monitor
  until `remaining` is 0, then once an hour for the first day.
- **Hold the announcement** until a held test account (yours, created during the
  countdown) has received the email, confirmed, and reached Home.

## Run it
```bash
# 1. Dry run (allowed any time). Counts only, no addresses.
curl -s -X POST -H "x-report-cron-secret: $REPORT_CRON_SECRET" \
  "https://app.oneledger.me/api/cron/prelaunch-opening?dry_run=1"

# 2. Send, in batches (default 25, max 100). Repeat until "remaining": 0.
curl -s -X POST -H "x-report-cron-secret: $REPORT_CRON_SECRET" \
  "https://app.oneledger.me/api/cron/prelaunch-opening?batch=25"
```
Returns `409 hold_active` before the cutoff. Response: `eligible`, `sent`,
`failed`, `remaining`, and per-account outcomes by id prefix only.

## Retry and failure
- Safe to re-run: an account already sent is skipped; a failed send is **not**
  marked sent, records `app_metadata.prelaunch_opening_error` (code + time) and
  is retried on the next run. Overlapping runs skip an account claimed in the
  last 15 minutes.
- If `failed` > 0 (usually the Auth email rate limit or SMTP outage): wait,
  re-run. Lower `batch` if it is rate limiting.
- Self-serve fallback: a held person who signs in with the right password after
  launch gets a fresh confirmation and the verify page (code, link, resend).
  Links and codes last one hour.

## Separate tracks
- **Web activation** (this job) is independent of the **waitlist**
  (`waitlist_signups`): the waitlist stores contacts only, sends nothing, and
  creates no account. Inviting it is a manual export/campaign.
- Mobile store availability is announced only after each listing is confirmed.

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

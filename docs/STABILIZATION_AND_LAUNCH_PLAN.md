# OneLedger stabilization and launch plan

Date: 2026-12-15. Branch: `claude/gallant-newton-5j1x2m`.
Verification on the merged branch: `tsc --noEmit` clean, mobile jest 251 suites / 2,270 tests passing, lint 0 errors.
**Not verified anywhere:** a real phone, a real database, the web app's typecheck and tests, Edge Function tests after merge, and CI on PostgreSQL 17.

Detailed reports: `docs/LISTING_GAP_ANALYSIS.md` (about 50% ready to list), `docs/APP_STORE_CONNECT_READINESS.md`, `docs/native-paywall.md`, `docs/mobile-push.md`.

## 1. What was fixed in this pass

| Area | Change | Status |
|---|---|---|
| Pop-in | Transaction detail, More, Settings render a full layout at first paint; "Pay <person/merchant> again" renders with the transaction (disabled until its checks answer, "Paid from <account>" line reserved) | Code done, tested, needs phone check |
| Pop-in | Home, wallet, person, category, Inbox, Transactions, Plan use fixed-height skeletons; `useQuery` has a per-user, per-Space stale-while-revalidate cache cleared on sign-out | Code done, tested, needs phone check |
| Sign out | Added to the profile page and to More (existing confirm dialog) | Done |
| Stickers | About 330 people stickers in People, At work, Everyday, Fun plus Classic; auto-assigned from the user id; changeable on the profile page; contacts get a deterministic sticker everywhere, merchants a shop icon; a photo shows only if the sender shared it (unchanged) | Done, needs phone check for emoji rendering |
| Notifications | Push token tied to an account; sign-out cleanup on every path with timeouts; mark-read errors surfaced; tap replay fixed | Done, needs phone check |
| Onboarding | MFA, setup and sign-up no longer spin forever; Sign out available during setup | Done |
| Integrity | Cross-customer duplicate flags, lost identical statement lines, bad `received_at`, stuck "processing" messages, raw SMS in logs, invite demotion | Fixed in code and migrations, not yet deployed |
| Paywall | Apple verification, notification receiver, transaction sync, expiry job, disclosure text, Restore Purchases, Terms link | Built and switched off; needs store purchase library |
| App Store | Privacy manifest, iOS submit settings, config guard tests | Done |

## 2. Decisions only you can make

1. **Two-step verification at the database layer (P1, open).** A password-only session can read its own data directly through the database API. Fix is a restrictive rule on about 100 tables; recommended staged rollout starting with transactions, accounts, financial sources, statements, bills.
2. **Invite links.** Bind to the recipient's verified email, or add an explicit "transferable link" type.
3. **Free-plan limits.** Keep `plan_enforcement_controls.enforce=false` until purchases work.
4. **Billing grace period.** Currently access is kept during Apple's grace period; refunds and no-grace retries end access immediately.
5. **Terms of Use.** Use Apple's standard EULA, or approve and publish the drafts in `docs/policy-compliance/drafts/`.
6. **Seller identity.** Apple account is an Individual while the operator is a company.
7. **Guided onboarding.** `EXPO_PUBLIC_GROWTH_ONBOARDING` is not set in the production EAS profile, so the guided questions are skipped.
8. **Offline cold start with an expired session** shows "couldn't be restored" instead of the offline app.

## 3. Deploy order (nothing below has been applied)

1. Run the migration harness on PostgreSQL 17 in CI.
2. Apply, in order: `20270307000000_ingestion_dedupe_tenant_scope`, `20270307000100_invite_no_role_downgrade`, `20270307090000_profile_avatar_people_stickers` (drops and recreates the avatar constraint; try on staging first), `20270308000000_subscription_intent_window`.
3. Redeploy the `ingest-momo` and `process-raw-events` Edge Functions.
4. Confirm the production secrets by name and length (at least 32 characters, distinct from the service-role key): `NOTIFICATION_CRON_SECRET`, `RAW_EVENTS_PROCESSOR_SECRET`, `REPORT_CRON_SECRET`.

## 4. Before submitting to App Store Connect

- Schedule `supabase/scheduling/activate_account_deletions.sql`; confirm `ACCOUNT_DELETION_ENABLED` and the execute flag in production (otherwise deletion requests are never carried out).
- Unset `PRELAUNCH_HOLD_ENABLED`, or create a confirmed demo account for the reviewer.
- Set `SUPPORT_PUBLIC_EMAIL` (or use `https://www.oneledger.me/help` as the Support URL).
- Confirm hosted Supabase Auth matches `config.toml` (minimum password 8, letters and digits, secure password change); enable CAPTCHA.
- Resend: verify the sending domain, set `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SITE_URL`; apply the confirm-signup email template by hand.
- EAS production env: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` (not in `eas.json`); no growth or paywall flags set.
- Push: APNs key via `npx eas-cli credentials`; Supabase `PUSH_NOTIFICATIONS_ENABLED=true`; schedule both drain functions every minute with `x-notification-cron-secret`.
- Verify `ascAppId` 6846672560 in `eas.json` against App Store Connect.
- Raise `ios.buildNumber` for every upload; capture 6.9-inch screenshots (1320x2868); confirm the export compliance answer (the app uses SQLCipher).
- After the first production build, check the generated plist and entitlements (`aps-environment` = production) and Xcode's privacy report.
- Paywall (only when you want subscriptions): see `docs/native-paywall.md` activation section. Not needed for a 1.0 without subscriptions; plans stay hidden.

## 5. Known gaps not fixed

- No crash reporting or error boundary; no OTA updates (any hotfix costs a review cycle).
- Email notification queue has no attempt or age cap (a failing row is retried forever).
- Push token of a user who signs out offline stays on the server.
- Pushes have no `ttl`; Resend error text may echo a recipient address in logs.
- Ingest has no per-connection rate limit; the cron secret has no minimum length on the web side; `auth_login_attempts` has no retention; the webhook address check does not resolve DNS names.
- `PlanGoals`, the Plan tab's partner placement, and Home's wallet panel still load independently on a first visit.
- The "From <name>, shared by the payer" caption still appears when the sender request resolves.
- The public payment-request page has no report control; `/legal/terms` returns 404; `docs/mobile-release.md` is stale.

## 6. Phone test checklist

Pop-in and layout
1. Open a transaction: the header, the "Pay <name> again" button (greyed, then active) and the section areas should all be present from the first frame, with nothing shifting.
2. Open More and Settings after a fresh install and again after a restart: all rows present, no rows appearing later.
3. Visit Home, a wallet, a person, a category and Inbox twice: the second visit shows data immediately.
4. Check skeleton heights against real rows on a small phone.

Profile, stickers, sign out
5. Fresh account: you should already have a people sticker. Change it from the profile page: try each tab, a skin tone, a colour, Initials, Photo.
6. Check that emoji render (wheelchair, hair colours, family groups, skin tones) on iOS and on an older Android, and the sticker size in small rows.
7. Sign out from the profile page, from More and from Settings; each asks for confirmation.
8. A payment from someone who has not shared a photo shows their sticker; one who has shared a photo shows it; after you stop sharing, it disappears.

Notifications and onboarding
9. Fresh sign-up, enter the emailed code, answer setup questions; kill the app at each question and reopen: it resumes at the first unfinished question. Tap Sign out on the first question.
10. Account with two-step verification: wrong code then right code; airplane mode mid-verify gives a message, not a spinner.
11. More, Notifications, turn on Phone alerts: the system prompt appears only now. Deny it, the switch stays off with an explanation. Allow it in the phone's settings and turn it on again.
12. Trigger a notification (accept a Space invite on another account): a push arrives within a minute; the foreground banner shows and the bell count updates within 60 seconds.
13. Tap a push with the app closed, in the background and open: a transaction opens its detail, anything else opens the list. Sign out and in as another user: the old tap must not replay.
14. Mark one notification read, then all; in airplane mode the error shows and the target still opens.
15. Turn Phone alerts off in the phone's settings: the in-app switch reads off.
16. Save a pay dial code, go to airplane mode, sign out (completes in about 8 seconds), sign in as another user: no saved codes and no onboarding answers.
17. Delete account: schedule, check the date shown, cancel.
18. On an iPhone, dial a USSD code containing `*` and `#` from the Pay flow.

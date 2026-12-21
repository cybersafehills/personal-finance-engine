# Release and approval checklist

Nothing below has been done in production. **Merging to main deploys the
database migration** (`deploy-supabase.yml` runs after green CI). Do not merge
until you want that.

## Ship together, in this order

1. Approve the policy wording (legal and owner). It commits OneLedger to: a
   30-day response time, erasure after 30 days including files, no tracking, and
   age 18+.
2. **Before merging:** CI must be green, because a red main run means the
   migration is never applied. Set `PRIVACY_LAST_UPDATED` to the real
   publish date.
3. Merge. Confirm migration `20270304000000_account_erasure_files.sql` applied.
   Check for a version collision first: other branches hold `20270228000000` and
   `20270303000000`.
4. Deploy the web app.
5. Activate erasure (**production change, needs approval**): confirm
   `ACCOUNT_DELETION_ENABLED` and `ACCOUNT_DELETION_EXECUTE_ENABLED` are `true`,
   then run `supabase/scheduling/activate_account_deletions.sql` once. Before
   that, check how many requests are already past due, because they will be
   erased on the first run.
6. Verify with a disposable account: request, set its date to the past in a
   non-production copy, confirm the account and its files are gone.
7. Only then does the published policy match behaviour. If step 5 cannot happen
   with step 4, do not publish the deletion wording.
8. Deploy marketing (keep `PUBLIC_WAITLIST_ENABLED=true`).
9. Build iOS and Android from the merged commit, then enter the store answers.

## Policy statements the owner must confirm

These are in the published wording and were not verified by this audit:

- Staff access customer information only to support users or keep the service
  secure (the owner console was not audited).
- Provider contracts cover processing and protection of the data.
- Someone answers privacy requests within 30 days.
- Sponsored offers stay untargeted. Anonymous daily totals (shown, opened, tapped through) are counted only
  after the steps in `docs/partner-offer-counts.md`; until then the counting switch stays OFF.

## Remaining App Store Connect actions

See `app-store-listing.md`. App Privacy and the listing text are done.

- Add the User Privacy Choices URL (`https://app.oneledger.me/legal/privacy-choices`,
  now live). Not confirmed as entered.
- Change Vercel `SUPPORT_EMAIL` (set to a `support@` address) if `contact@` should
  show on the two-step verification page.

## Evidence still needed

- Which commit and build number will be submitted (an EAS build list).
- Archive privacy report and bundled SDK manifests.
- Values of the deletion, bills and AI provider settings.
- Device checks: permission allow, deny, revoke; Shortcuts; push opt-out.
- `privacy@cybersafehills.com`: confirmed by the owner as already in use.
- Sandbox purchase tests, once billing exists.

## Decisions for the owner

1. Is there a store build yet, and which one is the candidate?
2. Does the paywall ship without working purchases? (Recommended: hide it for
   the first release.)
3. Retention period for message text, support records and waitlist entries.
4. Statements created in shared Spaces after account erasure: keep or delete.
5. Markets offered: decided, Rwanda and East Africa (see `app-store-listing.md`).
6. Plans and trial: the code has Personal, VIP and Business with weekly, monthly
   and yearly prices and a 7-day trial for Personal and VIP. No store products
   are connected, so none of it can be confirmed against a store.
7. Legal entity on the developer accounts, and the company registration number
   to publish, if any.

## Decisions for a legal reviewer

- Rwanda Law 058/2021: controller registration, storage outside Rwanda (Art. 50),
  transfers (Art. 48), data protection officer (Art. 40).
- Terms of Service and subscription terms (`drafts/`).
- Apple 3.2.1(viii) and any financial-sector obligation for preparing payments.

# Release and approval checklist

Nothing below has been done in production. **Merging to main deploys the
database migration** (`deploy-supabase.yml` runs after green CI). Do not merge
until you want that.

## Ship together, in this order

1. Approve the policy wording (legal and owner). It commits OneLedger to: a
   30-day response time, erasure after 30 days including files, no tracking, and
   age 18+.
2. Merge. Confirm migration `20270304000000_account_erasure_files.sql` applied.
   Check for a version collision first: other branches hold `20270228000000` and
   `20270303000000`.
3. Deploy the web app.
4. Activate erasure (**production change, needs approval**): confirm
   `ACCOUNT_DELETION_ENABLED` and `ACCOUNT_DELETION_EXECUTE_ENABLED` are `true`,
   then run `supabase/scheduling/activate_account_deletions.sql` once. Before
   that, check how many requests are already past due, because they will be
   erased on the first run.
5. Verify with a disposable account: request, set its date to the past in a
   non-production copy, confirm the account and its files are gone.
6. Only then does the published policy match behaviour. If step 4 cannot happen
   with step 3, do not publish the deletion wording.
7. Deploy marketing (keep `PUBLIC_WAITLIST_ENABLED=true`).
8. Build iOS and Android from the merged commit, then enter the store answers.

## Remaining App Store Connect actions

- Answer the other 10 data types from `app-store-connect-review.md`.
- Decide on adding Emails or Text Messages and Payment Info.
- Add the User Privacy Choices URL after step 3.
- Reviewer notes and demo account; screenshots from a real build.

## Evidence still needed

- Which commit and build number will be submitted (an EAS build list).
- Archive privacy report and bundled SDK manifests.
- Values of the deletion, bills and AI provider settings.
- Device checks: permission allow, deny, revoke; Shortcuts; push opt-out.
- Proof that `privacy@oneledger.me` is received.
- Sandbox purchase tests, once billing exists.

## Decisions for the owner

1. Is there a store build yet, and which one is the candidate?
2. Does the paywall ship without working purchases? (Recommended: hide it for
   the first release.)
3. Retention period for message text, support records and waitlist entries.
4. Statements created in shared Spaces after account erasure: keep or delete.
5. Markets offered. This audit assumed Rwanda.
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

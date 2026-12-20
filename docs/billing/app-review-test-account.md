# App Review test account (Phase 4)

Purpose: let Apple's reviewers exercise purchase, trial, restore and cancel **without touching any real customer, real subscription or real revenue figure**.
Nothing in this document has been executed. No account was created, nothing was enabled, and no production database was touched.

## Principles
1. **Prefer staging.** The review build should point at the staging backend, which has its own database (`staging-isolation.md`). Then no production control has to be opened at all.
2. **If review must use production**, the account is a **dedicated Space** with one member, enabled only for the review window, behind **three** agreeing controls (environment flag, database switch, allowlist), and then closed.
3. **Synthetic data only.** No real name, phone number, bank or Mobile Money data, and no copy of any customer record.

## The account
| Item | Requirement |
| --- | --- |
| Sign-in | Email and password only. Reviewers cannot receive Rwandan SMS or OTP, so no phone sign-in. Two-step verification is not enrolled on this account, so no code is needed; staff-only features are not reachable from it. |
| Email | A mailbox the owner controls, on a domain the owner controls, used for nothing else. |
| Space | A personal Space created at sign-up, **one member**, owned by that account. |
| Data | Added by hand through the app: a few invented accounts and transactions (no real merchants' personal details), one invented budget and goal. Do not import a real statement. |
| Plan | Starts on Free. The reviewer buys through the sandbox sheet; the result is a **sandbox** subscription that does not touch production figures. |
| Sandbox Apple ID | Created by the owner in App Store Connect (Users and Access, Sandbox Testers). Give reviewers the review account credentials in App Review notes; Apple uses its own sandbox buyer. |

## Procedure (owner, by hand)
1. Create the account and data (above). Note the Space id.
2. For **staging**: allowlist and switch on with the runbook, and leave it.
3. For **production**, only if review must use it, set the Vercel flag `BILLING_APPLE_ALLOW_SANDBOX=true` and redeploy, then run:
   `psql "$DATABASE_URL" -v action=enable -v review_workspace='<uuid>' -v review_email='<email>' -f supabase/ops/app_review_sandbox_space.sql`
   The script refuses unless the named email is the Space's only member and owner, and the Space has no production billing history.
4. Submit for review. Provide the email and password, the restore steps and the review notes in `docs/commercial-release-readiness.md` section 3.
5. **As soon as review ends:** `-v action=disable -v review_workspace='<uuid>'`, set `BILLING_APPLE_ALLOW_SANDBOX=false`, redeploy. Confirm with `-v action=status` and the console sandbox view that the allowlist is empty and the switch is off.

## What is guaranteed (tested in `billing_engine.sh`, section "App Review runbook")
- The runbook refuses a Space that has another member or the wrong owner, and one with production billing history.
- A sandbox purchase on the review Space is stored as sandbox, does not consume the production trial, and does not appear in production revenue or counts.
- After `disable`, a sandbox event is refused (`sandbox_disabled`) and the allowlist is empty.
- A sandbox event cannot modify, refund or revoke a production subscription, and a Space with production billing cannot be allowlisted.

## Not verified
- That Apple's reviewers can complete a sandbox purchase against this exact configuration. It needs real App Store Connect products, a signed build and a real sandbox payload. It is the first thing to try on staging.
- The exact wording App Review expects in the notes for a finance app. The readiness report has a draft.

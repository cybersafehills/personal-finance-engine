# Account recovery hardening: security and release report

2026-12-13. Companion to the reports in pull request #424, which this file does
not edit. "Local" below means a private Supabase stack or a disposable
PostgreSQL on the development Mac; nothing here was tested in production.

## Release recommendation

1. **Merge and deploy #433 first, soon.** It fixes two defects in recovery that
   is live now: sessions survive a recovery, and an unused Support approval can
   later remove a newly set up authenticator.
2. **Then release this hardening**, database, web and console in one sitting,
   after a second approver exists.
3. **Do not merge #428 as it stands** (see "Hazard: #428").
4. Treat OneLedger as **not ready to widen access** until the signed-in
   production smoke test and a phone test have been run.

## Pull request and deployment inventory

Checks and mergeability as read from GitHub on 2026-12-13.

| PR | Subject | State | Checks | Migrations | Apps |
| --- | --- | --- | --- | --- | --- |
| #419 | Billing engine (commercial stream, not touched) | Open, mergeable | Running | 20270301000000–000400 | web, console, mobile |
| #421 | Household statement isolation | Open, conflicts | Pass | 20270220 | web |
| #422 | Statement import accuracy | Open, conflicts | Pass | 20270221 | web, mobile |
| #423 | Second factor for membership changes | Open, conflicts | Pass | 20270222 | web |
| #424 | Release-readiness reports | Open, mergeable | Browser run pending | none | docs |
| #425 | Budget CSV formula injection | Open, mergeable | Pass | none | web |
| #426 | Totals capped at 1,000 rows | Open, mergeable | Pass | none | web |
| #427 | Code prompt before data (web, mobile) | Closed; content is on main through #430 | - | - | - |
| #428 | Database-level two-step | Draft, conflicts | Pass | 20270223 | web |
| #429 | Recovery codes | Closed; content is on main through #430 | - | - | - |
| #430 | Support reset, two-person | Merged `55e460a9` | Pass | 20270224, 225 applied | web, console, mobile |
| #432 | One-person reset | Merged `52ae5cf5` | Pass | 20270226 applied | console |
| #433 | End sessions; void outdated approvals | Open, mergeable | Pass | 20270227 | web |
| #434 | Photo test clock dependence | Open, mergeable | Pass | none | tests |

#427 and #429 were checked by comparing their files with main: nothing of
theirs is missing apart from one line in a browser test.

**Deployed** (from the deploy log and #424's record, not re-read by this session):
web `52ae5cf5` (`dpl_5anSwcoyV7ZEzPFqDhcFiodZZLDi`), console `52ae5cf5`
(`dpl_7drXRxRoxJXcs4qWPUWsvYmvSLTL`), database through `20270226`. The web app
was later redeployed at the same commit to add `SUPPORT_EMAIL`
(`dpl_8GnzArRSnsp9QAYqQxzNzL8pQm3v`, as recorded in #424). This session's
Supabase login is refused (403), so live table contents, staff count and function
bodies are **unverified**. The distributed mobile build is **unverified**.

**Automatic triggers.** A merge to `main` with green CI runs Deploy Supabase
(`db push --include-all` and all edge functions). It deploys neither the web app
nor the console. Mobile builds are separate.

## Controls added

| Requirement | Control | Where it is enforced |
| --- | --- | --- |
| Recent staff two-step | Code entered in the last 15 minutes to grant or second-approve | Database, from the token's `amr` |
| Least privilege | `reset_customer_mfa`, `revoke_mfa_reset`, `approve_escalated_mfa_reset` | Database |
| Scope | Open access/security ticket for that customer, assigned to the agent or nobody; no staff accounts; not yourself | Database |
| Identity procedure | Two recorded checks, one of them call back, video or in person | Database (staff attest; the system cannot check the call) |
| Proof beyond the password | 8-digit code to the confirmed address on file: hashed, 10 minutes, 3 sends, 5 tries | Database and web |
| Account-bound, single use | Tied to the account and that address; void if a newer authenticator exists | Database |
| Validity | 24 hours; the ticket can stay open | Database |
| Rate limits | 5 approvals per staff member a day; 3 per customer a week | Database |
| Notification | On request, approval, withdrawal (queued) and on removal | Web |
| Revocation | Immediate, no fresh code needed | Database |
| Sessions | All ended on recovery (#433); tokens issued before it are refused by the data API | Auth and database |
| Re-enrolment | Data closed until a new authenticator is verified | Database, web, mobile API |
| Audit | Staff and customer steps in the append-only console trail; refusals recorded | Database and console |
| Escalation | Second approver for privileged or suspicious accounts | Database |

Recovery codes are unchanged apart from audit rows and the re-enrolment rule.

## Test results

All local, on 2026-12-13, on this branch with #433 at `92dd97c4` merged in.

| Suite | Result |
| --- | --- |
| Database chain on disposable PostgreSQL 17 (includes 89 recovery checks) | 1810 passed, 0 failed |
| Web unit tests (`deno test web/lib`) | 1305 passed, 0 failed |
| Console unit tests | 48 passed |
| Web and console type check and lint | No errors |
| Browser: two-step, recovery and re-enrolment specs on a fresh database | 9 of 9 passed |
| Browser: complete run (prelaunch, signed-out, desktop) | 283 passed, 4 failed, 5 passed on retry |

The recovery lifecycle covered by those tests: recovery codes (use, reuse,
lock-out), staff grant, refusals (no permission, stale two-step, out of scope,
staff target, self), second approval, expiry, withdrawal, repeats, concurrent
claims, the emailed code (wrong, expired, limits), session invalidation, a token
from a lost device, mandatory re-enrolment and the queued notices. The staff
steps are tested at the database; the console screens were type-checked and not
driven in a browser.

The four failures in the complete run:

- Three screenshot comparisons (sign-in page twice, empty home) also fail on
  untouched `main` on this Mac. CI compares against Linux baselines.
- The payment review accessibility test, where "Prepare payment" had not moved
  on within five seconds. That spec alone then passed 11 of 11 both here and on
  `main`. Load is the likely cause; it is not established.

The five that passed on retry are timeouts on a machine with a load average above
ten; one of them, the touch-target test, measures a button without waiting for
it. Not exercised: WebKit and mobile browser projects, live updates (no Realtime
server locally), any phone, and the live project.

Earlier runs on the same day failed for reasons in the local setup (file storage
not started, mail server on another port) and two faults in the new test, all
corrected before the figures above.

## Intermittent profile-photo test

The product links a sender's photo only when the two payments are within five
minutes (`20270130000000`, the matching query). The test stamped both with
separate `now()` calls, and the Mac sleeps during long runs (the power log shows
repeated sleeps this evening). #434 reproduces the exact failure with an
injected 15-minute gap and fixes the test; the product rule is unchanged. That
the sleep fell between those two statements in the original failing run is
inferred, not logged.

## Hazard: #428

`db push --include-all` applies an older version **after** newer ones in
production, while a fresh test database applies it before. #428 is version
`20270223` and creates `require_second_factor_for_api`, the same hook this
release creates. Merged as it is, it would replace the hook in production and
silently drop the re-enrolment check, with all tests passing.

Before merging it: renumber it above `20270228`, make its hook keep
`recovery_gate_ok()` (a harness test now fails if it does not), and have a
phone build with the code prompt in users' hands.

## Outstanding risks

Live today:

- Recovery defects fixed only in unmerged #433.
- A password-only session of a two-step account can still read data through the
  data API (#428).
- #421, #422, #423, #425, #426 are unmerged.
- The support mailbox `support@cybersafehills.com` has not been tested for delivery.

Remaining after this release:

- File storage and edge functions do not run the API hook, so a token issued
  before a recovery can reach the signed-in person's own files for up to an hour.
- Developer API keys and phone ingest keys are not revoked by a recovery. Revoke
  them by hand if the account may be compromised.
- A person holding both the password and the mailbox still depends on the
  agent's honesty and care for the identity checks.
- If email is down, a Support reset cannot be completed.
- Queued customer notices are sent only once
  `supabase/scheduling/activate_security_notices.sql` has been run.
- If only one active staff account can second-approve and it is also the
  requester, escalated resets are blocked. Staff count is unverified.
- Staff accounts have no self-service or console recovery.

## Coordination with mobile (Codex)

No mobile code was changed. After a recovery, a phone's sign-in succeeds but the
data API answers `401 mfa_reenrollment_required`, and the mobile API
`403 mfa_required`. The app has no authenticator set-up, so it should:

1. After sign-in, check `user.app_metadata.mfa_reenroll === true` and show
   "Finish on app.oneledger.me" instead of loading data or looping on sign-in.
2. Keep queued offline changes (the data API answers 401, which the sync treats
   as "sign in again"). Confirm this on a device; it is read from code.
3. Refresh the session after the person finishes on the web.

## Production deployment sequence

Each step needs the owner's go-ahead.

1. Send a test message to `support@cybersafehills.com` from outside the company.
   (`SUPPORT_EMAIL` is already set and the web app was redeployed with it.)
2. Merge #434, then #433. Wait for Deploy Supabase. Deploy web.
3. Grant a second staff account `security_admin` or `platform_owner`.
4. Retarget this pull request to `main` and confirm no newer migration has
   appeared with a lower or equal version.
5. Merge. Wait for Deploy Supabase (applies `20270228`).
   **Merging changes the database before either app is redeployed.** The
   migration replaces the grant and claim functions, so from here until step 7
   the deployed web app and console cannot grant or complete a Support reset:
   both show an error and remove nothing. Recovery codes keep working, without
   the re-enrolment rule. The old signatures are deliberately not kept, because
   they would skip the identity record and the emailed code. The migration also
   cancels approvals that are still waiting, so staff must grant them again.
   Do steps 5 to 7 in one sitting, and tell Support first.
6. Deploy web. 7. Deploy the console.
8. Run `activate_security_notices.sql`.
9. Smoke test with two dedicated test accounts: sign-in, code, recovery code,
   re-enrolment, grant, emailed code, withdrawal, a second approval, and a phone.

## Rollback and incident recovery

**Do not roll the web app back** to a build older than this release while any
account is waiting to set up two-step again: the old app has no set-up page and
the database will refuse that account's data. Fix forward.

Never edit a merged migration. Correct with a new one.

| Problem | Action (SQL editor, by the owner) |
| --- | --- |
| The API hook rejects everyone | `alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';` |
| One person is stuck after recovery | Verify them as for a reset, then `update public.mfa_recovery_gates set required_at = '-infinity', completed_at = now() where user_id = '<id>';` and set `app_metadata.mfa_reenroll` to false in Authentication → Users |
| A reset is suspected | Withdraw it in the console; end the account's sessions; declare an incident |
| A staff account is suspected | Suspend it (`console_staff.status`), withdraw its open resets, review `mfa_reset.*` audit rows |

Turning the hook off reopens the gap it closes; restore it in the fix.

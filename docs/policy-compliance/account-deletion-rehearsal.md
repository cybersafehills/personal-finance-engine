# Rehearse deleting one throwaway account

Two parts. Part A changes nothing. Part B really deletes one throwaway account through the app.
Neither has been run on the live project yet.

## Before you start

- Migration `20270412000200` is applied (without it, the person's email stays in three tables and part A fails).
- Make a **new** account with an email you own whose first part contains `throwaway`, for example
  `yourname+throwaway1@...`. Never use a real account, the App Review account or a staff account.
- Use it a little: one wallet, one transaction, one budget, one goal, a profile photo, one statement.
  Do not invite anyone and do not buy anything.

## Part A: the script (always rolls back)

    psql "<database>" -v throwaway_email='yourname+throwaway1@...' -f supabase/ops/rehearse_account_deletion.sql

Run it with `psql`, on staging first if there is one. It holds locks on that account's rows for a few seconds.

- [ ] The first list shows what the account owns.
- [ ] "Left behind" is empty.
- [ ] The last line is `REHEARSAL PASSED`.
- [ ] Sign in to the throwaway account again: everything is still there.

If it says `REHEARSAL FAILED` or `REFUSED`, stop. Nothing was changed. Keep the output and do not turn deletion on.

"Kept on purpose" can show: the deletion log, stored files waiting to be removed, what staff did
(append-only) and the sign-in service's own log.

## Part B: one real deletion, through the app

This cannot be undone. It needs the owner.

1. [ ] Count who else is due. It must be 0, because the job deletes **everyone** who is due, not only the throwaway:
   `select count(*) from public.pending_account_deletions(1000);`
2. [ ] In the app on a real iPhone: Settings, delete account. Check that the date shown is 30 days away.
3. [ ] Cancel it, check that the account works, then ask again.
4. [ ] Bring forward the date of **this account only**. The statement must report `UPDATE 1`:
   `update public.account_deletion_requests set scheduled_for = now() where user_id = (select id from auth.users where lower(email) = lower('yourname+throwaway1@...'));`
5. [ ] Repeat step 1. It must now be exactly 1.
6. [ ] `ACCOUNT_DELETION_EXECUTE_ENABLED=true` is set in Vercel production and deployed.
7. [ ] Call the job once, as shown at the end of `supabase/scheduling/activate_account_deletions.sql`.
   Expect `due: 1, erased: 1, failed: 0`.
8. [ ] The iPhone is signed out, and signing in again fails.
9. [ ] `select count(*) from auth.users where lower(email) = lower('yourname+throwaway1@...');` gives 0.
10. [ ] `select count(*) from public.storage_purge_queue;` gives 0, so the photo and the statement file are gone too.
11. [ ] The same email can create a new, empty account.

To stop at any point before step 7: cancel the deletion in the app, or set the switch back to `false`.

## What the rehearsal does not cover

- Deleting an account does not cancel an Apple subscription. The person must cancel it with Apple.
- Copies in provider backups stay until they are overwritten.
- Support tickets that staff logged by hand, and WhatsApp conversations, can remain, as the privacy policy says.

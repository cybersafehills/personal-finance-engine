# Account recovery: procedure for Support staff

Draft for owner approval. Applies once migration `20270228000000` and the
matching web app and console are live.

## Which route a customer needs

| Situation | Route | Staff involved |
| --- | --- | --- |
| Forgot password | "Forgot password?" on the sign-in page | No |
| Lost authenticator, has a recovery code | "Lost your authenticator?" at the code prompt | No |
| Lost authenticator and codes, still has the password and email | Support reset (below) | Yes |
| Lost the password and the mailbox | Not covered. Do not improvise: escalate to the platform owner | Owner |

## Never

- Never ask for, or accept, a password, authenticator code, authenticator
  secret, QR code, recovery code or the emailed reset code. If a customer sends
  one, tell them to change it and do not copy it into the ticket.
- Never ask for card, PIN or mobile-money codes.
- Never put identity documents or their numbers in a ticket or chat.
- Never approve because a request is urgent, or because the person knows a few
  facts about the account.
- Never call a number, or write to an address, that the requester gives you
  during the request. Use what was already on file.
- Never reset your own account or a colleague's. The system refuses staff accounts.

## Steps

1. Log a ticket for the customer: category **Account access** (or **Security
   concern**). Only the person it is assigned to, or anyone if unassigned, can
   approve from it.
2. Verify identity with **at least two** of the checks below, including **at
   least one** marked (strong).
3. Customer page → **Two-step reset**: choose the ticket, write what happened and
   what you checked, tick the checks you actually did.
4. You need a two-step code entered in the last 15 minutes; the console asks if not.
5. Tell the customer to sign in at `app.oneledger.me` within **24 hours**, choose
   **Email me a code** on the code screen, enter it, and set up two-step
   verification again. Their data stays closed until they do.
6. Close the ticket when they confirm.

The ticket may stay open longer than the approval. If the 24 hours pass, verify
again before approving again.

## Identity checks

| Check | How |
| --- | --- |
| Call back (strong) | Call the number already on file. Do not use a number given in the request |
| Video (strong) | Live video; the person matches the name on the account and answers history questions |
| In person (strong) | At the office, with photo identification you look at but do not copy |
| Registered email reply | A reply from the address on the account |
| Account history | Open questions about their own use (approximate sign-up date, providers connected, plan). Never read the answers out |

If the account has no phone number or other strong route, escalate to the
platform owner.

## Second approver

The system holds a reset for a second person (platform owner or security
administrator, not you) when the account:

- manages a workspace that has other members;
- was reset in the last 30 days;
- had five or more wrong recovery codes in the last 7 days;
- asked for a password reset in the last 72 hours or an email change in the last
  7 days; or
- is ticked **Something seems wrong**.

The second approver checks the identity evidence themselves; they do not rely on
the first approver's note.

## Escalate, and tick "Something seems wrong", when

- the story changes, the person pushes to skip a check, or wants it done now;
- the request comes from a new number or address, or through a third party;
- they ask you to change the email or phone as well;
- they cannot answer basic questions about their own account.

## Withdrawing

**Withdraw** on the customer page or Administration → Approvals takes effect at
once. Do it at the slightest doubt, or if the customer finds their phone or says
they did not ask.

## Incident reporting

Treat as a security incident: a reset the customer did not request, a completed
reset they dispute, several requests about one person, or anyone asking staff to
bypass these steps.

1. Withdraw any open reset.
2. Declare an incident in the console (Security → Incidents) with the ticket number.
3. Tell the platform owner the same day.
4. Preserve: the ticket, the audit log (actions beginning `mfa_reset.`,
   `mfa_recovery.`, `mfa.`), and the customer notices.
5. Contact the customer only through details that were on file before the request.
6. If personal data may have been exposed, start the legal notification clock and
   involve counsel.

## Support contact

`support@cybersafehills.com`. The owner confirmed it on 2026-12-13 and the web
app's `SUPPORT_EMAIL` setting uses it. Delivery to that mailbox has not been
tested: send it a message from outside the company before relying on it.

## Owner decisions still needed

- The incident lead, deputy and response times.
- Who the second approver is. Escalated resets cannot complete unless a second
  active staff account holds that permission.

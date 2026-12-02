# Profile photos on payment-request transfers

A payer can let the person who asked them for money see the payer's profile
photo on that incoming transaction. Off by default, per payment, revocable.
Dark unless the flags below are set.

## What counts as an eligible transfer, and why

OneLedger has **no transfer between two of its users**. It is non-custodial
(ADR 0001): a payment is a USSD code dialled on the payer's phone; the payer's
`payment_intents` row holds only a typed number; the recipient's transaction is
created separately by their own SMS ingestion; no verified user phone number
exists; and avatars were owner-only.

The one place both sides can be resolved on the server is a **payment request**:
the token digest identifies the requester's Space, the signed-in caller is the
payer, and the requester links their own incoming transaction to the request.
Every other payment (ordinary pay, pay-again, scan, eKash, external) keeps its
existing presentation and can't create a grant. The app could not pay a request
before, so this adds that path (paste or scan the link).

A request link can be forwarded and "I sent it" is only a tap, so the
requester's link alone is **not** enough to put a face on their money. A photo
is served only when all of these hold, re-checked on every read:

1. The incoming transaction is successful, settled, not merged, and linked to
   the request (`status = 'matched'`).
2. The payer's intent is `successful` **and SMS-verified** against their own
   captured-message outgoing transaction (`source = 'mtn_momo'` only; manual,
   statement, import and card rows never count): same amount, sent to the
   request's number, within 5 minutes of the recipient's transaction.
3. Exactly one person has such evidence. Two people: nobody is shown. One
   person with several qualifying payments must have shared on all of them.
4. That payer chose to share at hand-off and has not revoked.
5. The payer still has a saved photo, an active profile, and paid from their
   own personal Space.

### Consequences to know before rollout

- **Merchant-code requests never show a photo** (nothing to verify against), so
  no control is offered.
- SMS verification must be running in `apply` mode, otherwise no control is
  offered.
- A payer who taps **"I sent it"** (offered after 90 s) before their SMS arrives
  settles the payment by hand. The reconciler only matches unsettled intents, so
  that payment is never verified and never shows a photo.
- MTN messages that mask the recipient's number can't be verified. The parser
  fixtures contain both full and masked forms.
- The payer needs message capture set up in the same personal Space.
- This migration also makes captured evidence read-only to direct client
  writes (`guard_transaction_evidence`): message link, external id, Space,
  source, direction, status, currency, amount, counterparty reference and time.
  Before it, any member could rewrite these through the API. No code in the
  repository did; any outside script that did would now be refused.
- **Residual risk:** verification trusts the payer's own captured SMS. Someone
  who has the link, fabricates a message through their own capture connection
  with the right amount, number and time, while the real payer did not use
  this flow, could have their photo shown. This is why the app says a name and
  photo are not identity verification.

## Sender experience

- Requests → **Pay someone's request** (or scan their link) → **Review payment**
  prepares a draft. Amount and number come from the request.
- On the existing payment review, **Share my profile photo** appears only for a
  saved photo, paying from the personal Space, to a phone-number request, with
  the feature and SMS matching on. Off by default; resets for each draft. Copy:
  "The recipient will see your profile photo on this transaction." plus a note
  that it is shown with the profile name, and only after verification and
  linking.
- The choice is sent with the first hand-off (dialer, or share/copy) and
  recorded once. Retries can't change it. A first choice made after the payment
  has settled or closed (for example after a web hand-off) records "off". With no photo at that moment, "off" is
  recorded, so a later upload never applies.

## Recipient experience

Home recent, Transactions, wallet activity, the review queue and transaction
detail show an avatar for incoming transactions linked to a payment request:
the photo, or initials. The row keeps its own counterparty name and
identifiers; when shared, the sender's profile display name is added
("From …"). The avatar is skipped by screen readers; the row's label includes
the sender's name when it differs. Other transactions are unchanged. The slot
appears once the separate photo request answers, so it never delays the list.

## Lifecycle

| Situation | Recipient sees |
|---|---|
| Shared, verified, linked | Current photo and profile name |
| Sharing off, no photo at hand-off, or an older client | Initials |
| Photo replaced | New photo on next load (version = hash of the object path) |
| Photo removed, or profile no longer active | Initials. The grant is revoked for good by a trigger on `profiles` |
| Profile → **Stop showing my photo on past payments** | Initials on all earlier payments. New payments still ask, default off |
| Pending, failed, cancelled, reversed (either side) | Existing state, initials |
| Payments made before this feature | Unchanged; no grant exists |
| Sender erases their account | Grants are deleted with them |

## Storage and API

Migration `20270130000000_payment_request_photo_sharing.sql` (additive):

- `payment_request_payers`: request, intent (unique), payer, `share_photo`
  (null until chosen), `chosen_at`, `revoked_at`. RLS: payers read their own
  rows; no client writes; the requester has no access.
- `create_payment_request_intent`, `payment_request_photo_option`,
  `set_payment_request_photo_choice`, `revoke_my_shared_photos`
  (authenticated); `payment_request_sender_photos` (service role only); a
  revocation trigger on `profiles`.
- No image copies. The `profile-avatars` bucket policies are unchanged, so a
  recipient still can't read the object directly.

Mobile API (additive; see `docs/mobile-api.md`):

- `POST /api/mobile/payment-requests/pay` `{ token, idempotencyKey }`
- `GET .../pay/intents/:id` and the pay route add `photoShare`;
  `.../handoff` accepts optional `shareProfilePhoto` (omitted = no).
- `POST /api/mobile/transactions/sender-photos`
  `{ transactionIds (≤100), have? }`

**Delivery.** Each call first selects the ids under the viewer's own session, so
existing transaction RLS decides access (membership, tenancy, source
visibility). Only those ids reach the service-role resolver. Bytes come back
inside the JSON reply (`no-store`): no signed URL, storage path or user id is
issued, so revocation applies to the next request with no expiry window. Nothing
photo-related is added to push, SMS, email, receipts or exports of statements.
The account data export includes the payer's own sharing records.

**Mobile caching.** Memory only, tied to the signed-in account, emptied on
sign-out and account switch; never written to SQLite or files. Results are
scoped to account and Space. If a re-check fails (including offline) the photo
is hidden. A screen that hasn't reloaded since revocation can keep showing the
photo until its next refresh (lists refresh every 60 s while focused).

## Rollout

1. Merge: Deploy Supabase applies the migration. Deploy web.
2. Web env: `MOBILE_API_ENABLED`, `PAYMENT_REQUESTS_ENABLED=true`,
   `PROFILE_PHOTO_SHARING_ENABLED=true`, `SITE_URL`, assisted pay on, and
   `SMS_RECONCILIATION_ENABLED=true` + `SMS_RECONCILIATION_MODE=apply` (also as
   Supabase function secrets). Turning SMS reconciliation to apply affects all
   assisted payments; follow its accuracy review first.
3. **`SITE_URL` must have the same origin as the app's API base URL.** The app
   only accepts request links from that origin.
4. Ship the app update as a **new native build**. The feature adds no native
   module, but it shipped with an Expo SDK package update (`expo` 58.1 and six
   patch releases), so don't assume an over-the-air update is enough.

`PAYMENT_REQUESTS_WORKSPACE_ALLOWLIST` limits who can create requests; the pay
and photo endpoints check the global flags. Kill switch: unset
`PROFILE_PHOTO_SHARING_ENABLED`.

A photo over 512 KB shows as initials (the app uploads far smaller ones), and a
reply carries at most about 3 MB of photos. When the server reports the feature
off, or has no such route, the app waits 10 minutes before asking again, so
turning it on can take that long to appear.

The photo endpoint uses the mobile API's per-instance POST limit (20/min per
IP). Users behind one shared IP could see initials when it trips.

## Verification

- `supabase/migrations/tests/run_migration_tests.sh` ("payment-request sender
  photos"): separate synthetic accounts, verified by the real SMS reconciler:
  photo, sharing-off fallback, unauthorized access, each evidence rule,
  competing claimant, replace/remove/revoke, organization Space, merchant code,
  idempotency, direct table/function access, payer erasure.
- `web/lib/transfer_photos_test.ts` (including the viewer-access step in front
  of the resolver); mobile Jest: `transfer-photos`,
  `request-pay`, `pay-review`, `transaction-detail` (long name, slow, missing
  and broken image).
- **Not run:** the HTTP routes against a real Supabase (including the storage
  download), any iOS or Android device or simulator, Playwright. Walk through
  two accounts on a development project before enabling.

## Found while testing (not caused by this change, fixed separately)

`execute_account_deletion` failed for any user with an SMS-verified payment:
deleting the transaction nulled `payment_intents.linked_transaction_id`, which
violates `payment_intents_verified_needs_link`. Reproduced on the harness with
an ordinary payment and no sharing rows. Migration
`20270131000000_verified_intent_transaction_deletion.sql` fixes it. Confirm
that migration is applied before relying on SMS reconciliation in `apply` mode.

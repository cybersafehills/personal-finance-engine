# Unresolved billing events: escalation and review (Phase 4)

A "parked" event is a provider payload (Apple) that was verified as genuine but could not be applied, for example an unknown purchase intent or an ownership conflict. It may be a real payment, so it is **never deleted automatically**.

| Age (open) | What happens | By |
| --- | --- | --- |
| Under 30 days | Retried by the reprocess worker. Visible in the console review queue with its age. | automatic |
| **30 days** | Flagged: `flagged_at` is stamped once, an `escalation:flagged` audit row is written with `needs_review`, and it shows as "flagged" in the console queue. | `billing_escalate_unresolved()` |
| **90 days** | Marked `review_required`, audited, and shown as "review required". A **retention and resolution review** must be recorded. | `billing_escalate_unresolved()` |
| After a review | The decision (`retain_open`, `resolve_manually`, `contact_provider`, `legal_hold`) and a note of at least 10 characters are stored. A review made after the 90-day mark clears the "review required" state. The event stays open and its payload is kept. | `billing_record_review()` (service role) |
| Resolved | The existing policy applies: the raw payload is scrubbed 30 days after resolution (minimum 7). The ledger and audit log are immutable and payload-free and are kept for the life of the books, subject to legal and financial record-retention requirements. | `billing_scrub_parked_payloads()` |

Guarantees (each tested in `supabase/migrations/tests/billing_engine.sh`):
- Escalation only stamps and audits. It does not delete, resolve, scrub or edit a payload.
- Stamping is idempotent: a second run changes nothing.
- An open event cannot lose its payload (`open_events_keep_payload`) and the table refuses deletes.
- The windows have floors: the flag window is at least 7 days and the review window is longer than the flag window.
- Both functions are service-role only. The console reads the state masked and read-only.

How often it is retried: the worker takes the least-tried payloads first, so one that can never be applied does not hold back a new one. After 1,000 tries (about a week) it is left for a person. It stays open and is still escalated. Each run adds to `attempts`, not to the audit log. After fixing the cause of an old one, set its `attempts` back to 0 (service role) and the next run tries it again.

A purchase that arrives without OneLedger's token (for example one made from the App Store page) and matches no subscription on record is parked with the reason `no_account_token`. It grants nothing and Apple gets a normal 200 answer. In the app, Restore says the payment is recorded and asks the person to contact support.

Family Sharing (`shared_purchase_not_supported`, which also covers seats given by an organization or group) and purchases of several seats (`multi_seat_not_supported`) are refused in the same way: parked, nothing granted, 200 to Apple, and the same message on Restore. A OneLedger plan is one purchase, by one person, for one Space. Turn these options off for every product in App Store Connect so that nobody can pay for something we refuse.

How it runs: the escalation call is made at the end of `POST /api/cron/billing-reprocess`, which is already gated by `BILLING_REPROCESS_ENABLED` and the cron secret. **No new worker or schedule was added**, and nothing runs until the owner activates the existing reprocess worker.

Open owner decisions: who performs the 90-day review and where they record it today (there is no console write action yet; the interface contract is in `console-contract.md`), and the legal retention period for paid-transaction evidence in Rwanda (not verified; counsel).

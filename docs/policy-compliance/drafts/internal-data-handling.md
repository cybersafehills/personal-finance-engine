# Internal data handling (DRAFT)

Supports the public commitments in the Privacy Policy. Not for publication.

- **Privacy requests.** Named owner **[DECIDE]** reads `privacy@cybersafehills.com`,
  confirms identity from the account email, logs the request and answers within
  30 days.
- **Deletion.** The daily `account-deletion-tick` erases due accounts and their
  files. Weekly, check for failed erasures and rows left in
  `storage_purge_queue`.
- **Backups.** Record the database backup period from the provider **[fill in]**.
  After a restore, re-run erasure for accounts in `account_deletion_log`.
- **Support access.** Staff open customer information only for an open request.
  Never ask for passwords, codes or PINs.
- **Vendors.** Keep a list with contract and transfer terms: Supabase, Vercel,
  Resend, Expo, Apple, Google, AI provider.
- **Breaches.** A processor tells us within 48 hours; we report to the
  supervisory authority within 48 hours of awareness and file the full report
  within 72 hours, and tell affected people where the risk is high (Law
  058/2021, Arts 43-45). Confirm timings with legal.

# Household and Workspace Isolation Report

## Confirmed and fixed (PR #421)

In a household Space, statement records, packs, schedules and uploaded provider
statements were visible to every member, who could also delete or redirect them
and could create a schedule over an account not shared with them.

Correction: in households these records are private to their creator, and the
creator must still be able to see every account involved. The statement worker
re-checks access when it runs. Personal and organisation Spaces are unchanged.
Download routes read through the caller's session first, and the storage
buckets have no policies for end users, so they follow the same rules.

**Tested** with two users on disposable PostgreSQL 17 (failed before, passed
after). **Unverified:** end-to-end through the screens and the live worker.

**Product decision:** members can no longer see each other's statements. If
sharing is wanted, it should be explicit.

## Other isolation

| Area | Status |
| --- | --- |
| Balance visibility and paused shares | Tested (fixed earlier: #349, #381) |
| RLS and security-definer grants | Tested by the existing harness, including function-grant tripwires |
| Private storage buckets | Partially verified (no end-user policies found; avatars are owner-only) |
| Lookups in Spaces with two or more members | Open in #290, not re-verified here |
| Report access failing closed | Open in #331, not re-verified here |
| Admin console and directory evidence | Partially verified (permission and second-factor checks read) |
| Account export of household balances | Known omission, noted in #381 |
| Export jobs, accountant packages and import batches in a household | **Unverified**: no two-user test was run |

A screen of the built schema found: the 243 security-definer functions callable
by users or visitors all pin `search_path`; all but four contain an identity or
permission check (three of those four are token-based public lookups, one lets
a signed-in user ask whether another member would be notified); views readable
by users are security-invoker; the only always-true policies are two public
reference lists. This is a text screen, not proof that each check is correct.

Not covered: a two-user adversarial test of every table and RPC, and direct
requests against a live Supabase project.

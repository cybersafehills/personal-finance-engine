# Platform Console v4: handoff for the next agent

Written 2026-12-12. Read this first, then `docs/platform-console/whatsapp-support-design.md` and `docs/platform-console/README.md`.

## 1. State of the world

PR #408 is squash-merged to `main` as `602fb8a5` and live in production.

- Migrations `20270212000000` (console platform controls) and `20270213000000` (WhatsApp support foundation) are applied to the prod Supabase project (`zttxsaiywkfrbdxgzbjd`). Deploy Supabase run `48903643276` succeeded.
- The console (`platform/`, Vercel project `oneledger-platform`, alias `platform.oneledger.me`) was deployed as `dpl_EMnNnEctNuY4EMpEUfVmgj41UrT7` from a clean export of `origin/main` at `602fb8a5`.
- **Nobody has yet opened the new pages in a signed-in, MFA-verified session.** Everything below was verified only by typecheck, lint, unit tests (44/44), `next build`, the migration harness (1695 passed, 0 failed) and CI. Treat "renders correctly with real data" as unproven.

### What shipped
| Area | Where |
|---|---|
| Live dashboard (60 s refresh, cross-source "Needs attention" queue) | `platform/app/(console)/dashboard/page.tsx`, `platform/components/LiveRefresh.tsx` |
| Revenue pages as honest readiness views (Billing, Analytics, Refunds). No migration. | `platform/app/(console)/revenue/*`, `platform/lib/console/revenue*.ts` |
| Feature Management and Configuration (read-only registry) | `platform/app/(console)/platform/features`, `.../configuration`, `platform/lib/console/controls.ts`, migration `20270212000000` |
| Filters and drill-downs (Audit Logs, Activity Center, features) | `platform/lib/console/filters.ts`, `platform/components/FeatureList.tsx` |
| Support polish and customer signals | `platform/lib/console/support.ts`, `support/` and `customers/users/[id]/` pages |
| WhatsApp support logic and structure, **dark** | migration `20270213000000`, `platform/components/Conversation.tsx`, `customers/support/actions.ts` |

## 2. Rules that must not be broken

1. **WhatsApp stays dark until the owner says otherwise.** The owner said: build logic and structure, hold all configuration, ship nothing concrete, tailor it in later releases (even after the apps are in the app stores). Do not set a provider, number, token or secret, and do not flip the `support_channel_controls` switches, without an explicit instruction.
2. **Honest data states.** Show "No data", "Not connected" or "Not decided". Never invent an estimate or a zero. List-price recurring value is labelled "not cash collected".
3. **Authorization lives in the database.** The console uses only the anon key plus the staff JWT. There is no service-role key in `platform/`. Every read or write goes through a `SECURITY DEFINER` `console_*` RPC guarded by `console_assert(permission)` (active staff at aal2). Add permissions in `console_role_permissions`. Never bypass this from the app.
4. **Adapter functions are service-role only** (`support_whatsapp_ingest`, `_status`, `support_outbox_claim/complete/fail`). They must never be granted to `authenticated`.
5. **The old `claude/platform-console-billing` branch (staff-run billing ledger) is superseded.** Do not revive it. Billing on main is provider-verified (Apple, Google, Irembo) and dark.
6. **Git hygiene.** Stage explicit paths, never `git add -A`. Never use bare `git stash`. Work in a worktree, not in the main checkout (other sessions share it and have unrelated uncommitted mobile changes). Commits end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. PR bodies end with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Commit or push only when the owner asks.
7. **Deploy order and method.**
   - Migrations go out only via `.github/workflows/deploy-supabase.yml` after main CI is green. Never bypass a red CI.
   - Migrations deploy **before** the web deploy.
   - The console deploys by Vercel CLI only (Git integration is off): export `platform/` from a fresh `origin/main` (`git archive origin/main platform`), `vercel link --yes --project oneledger-platform --scope dolyindesigns-projects`, then `vercel deploy --prod --yes --scope dolyindesigns-projects`. Never deploy from a feature worktree. Verify with `vercel inspect https://platform.oneledger.me` and check the `dpl_` id.
   - `web/` is a separate Vercel project and is not touched by console work.

## 3. First task: verify what is live (do this before building anything)

Sign in to `platform.oneledger.me` as a staff user with MFA and open:
- Dashboard (attention queue, refresh toggle)
- Revenue: Billing, Analytics, Refunds
- Platform: Feature Management, Configuration
- Audit Logs and Activity Center (try the filters and chips)
- Customers: Support list, a ticket page, a customer page

Look for RPC errors, empty states that should not be empty, and permission failures. Staff roles: platform_owner, platform_admin, finance_admin, security_admin, support_agent, read_only_analyst. `view_configuration` is granted to platform_owner, platform_admin and security_admin only, so a support_agent should not see Configuration. If the real console data exposes a bug, fix it in a small PR first.

## 4. Unfinished work (suggested order)

### A. WhatsApp support, phases beyond the dark foundation
Detail is in `whatsapp-support-design.md`. All of these are intentionally unbuilt:
1. **Provider webhook Edge Function** (inbound) that verifies the provider signature and calls `support_whatsapp_ingest`. The provider is not chosen. Ask the owner before picking one (Meta Cloud API directly versus a BSP).
2. **Sender Edge Function** that claims from `support_outbox` via `support_outbox_claim`, sends, then calls `support_outbox_complete` or `support_outbox_fail`. Also a status-callback path into `support_whatsapp_status` (forward-only).
3. **Provider, number and secret setup**, and **template approval**. The two placeholder templates in `support_templates` are drafts. Owner-driven.
4. **In-app "Contact support on WhatsApp" entry** in the customer app (web and mobile). It uses `support_link_code_issue()` to get a one-time code the customer sends, which links their number to their account. `profiles` stores no phone number, so identity is **never guessed**, only proven by that code. This is a customer-facing release, so it needs an owner decision on timing.
5. **Retention purge** for `support_messages` (policy not decided; ask).
6. **Response-time and working-hours metrics** (first response, resolution, SLA).
7. Console polish: a composer warning when a message looks like it contains a secret, and a "WhatsApp linked" indicator on the customer page.
8. Verify the 24-hour customer-service window rule against current Meta docs. It is an assumption in the design (outside the window only template messages are allowed). The `console_support_reply` error for that is `reply_template_unavailable`.

The flood guard (60 per hour per contact), dedupe by provider message id, sensitive-text flagging and number masking already exist in the SQL. Reuse them. Do not reimplement them in an Edge Function.

### B. Console improvements deliberately skipped
- **Database-backed sorting and date-range drill-downs** on the keyset-paged lists. Today, filters apply to a loaded window of 200 rows (`FILTER_WINDOW` in `platform/lib/console/filters.ts`) and the UI says so. Doing this properly needs new RPCs with date and sort parameters. Do not fake it client-side.
- **Clickable chart bars** that drill down. These need the same date-range RPCs.
- **Revenue pages** become real cash views only once provider billing is turned on. Until then they are readiness checklists. Do not add numbers that imply money was collected.
- Feature Management and Configuration are **read-only**. Making any switch writable needs an audited RPC and a deliberate permission design. Ask first.

### C. Housekeeping
- The e2e CI job's non-blocking WebKit/Mobile Safari step hung for about 40 minutes on one run (cancel and re-run fixed it). If it recurs, consider a `timeout-minutes` on that step.
- `docs/platform-console/README.md` row 18 says "`platform.oneledger.me` routing not verified" and "No console project yet". Both are stale: the project `oneledger-platform` exists and serves that domain. Update the README.

## 5. How to work and test

- Platform app (run in `platform/`): `npm run typecheck`, `npm run lint`, `npm test`, and `next build` (needs placeholder `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
- Migration harness: run `supabase/migrations/tests/run_migration_tests.sh` **from the repo root** (from the tests dir it breaks one e2e path). It needs local Postgres 17 and takes about 4 minutes.
  - It has tripwire counts: public tables are now **192** and `authenticated`-executable functions **250**. Bump them when you add tables or functions.
  - `check_console` matches patterns as BRE grep: `{8}` is literal, and the output includes JWT echo lines, so anchored regexes are unreliable. Use unanchored patterns, and `grep -o 'OL-[A-Z0-9]\{6\}'` style for extraction.
  - Ordered text assertions need `COLLATE "C"`.
- New migrations: use a version later than `20270213000000` and check `git fetch` first for version collisions (duplicate 14-digit versions are half-applied silently). When replacing a function, start from its latest body (`console_support_list`, `console_platform_controls`, `console_support_reply` have all been replaced once already).
- Lint gotcha: `react-hooks/purity` rejects `Date.now()` in render. Put time math in a tested helper (see `hoursUntil` in `platform/lib/console/support.ts`).
- Error codes live in `platform/lib/console/errors.ts`. Check for a collision before adding one (`template_not_approved` already belongs to notification experiments).

## 6. Context an agent will not find in the code
- Concurrent Claude/Codex sessions share the main checkout. The files `oneledger-mobile/**` and `web/e2e/**` shown as modified there are not console work. Leave them alone.
- Supabase MCP may be connected to a different account than the prod project. For prod counts-only questions use `supabase db query --linked`.
- Vercel CLI gotcha: `vercel env add` reads stdin as empty. Use `--value X --no-sensitive --yes`, then confirm with `vercel env pull`.

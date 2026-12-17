# Pricing, subscriptions and billing: audit, architecture, handoff

Scope of this branch: **marketing UI only** (`marketing/`). No shared backend, migration, or app change was made, to avoid colliding with Codex's work. Everything below marked *Proposed* is not implemented.

## 0. Revised prices (2026-12-08; yearly 2026-12-15)

Yearly prices were lowered on 15 December 2026 to ten monthly payments: 40,000 / 60,000 / 150,000 (migration `20270315000600`). The table shows current prices; every earlier value is kept in `PRICE_HISTORY_RWF`.

| Product | Price (RWF) | Previous |
|---|---|---|
| personal_weekly | 1,500 | was 1,000 until 16 December 2026 |
| personal_monthly | 4,000 | 2,500 |
| personal_yearly | 40,000 | was 48,000 until 15 December 2026 |
| vip_weekly | 3,000 | was 1,500 until 16 December 2026 |
| vip_monthly | 6,000 | 5,000 |
| vip_yearly | 60,000 | was 72,000 until 15 December 2026 |
| business_monthly | 15,000 | 10,000 |
| business_yearly | 150,000 | was 180,000 until 15 December 2026 |

Source: `src/data/plans.ts` (`PRICE_HISTORY_RWF` keeps earlier prices; append, never edit). This is a display catalogue only. Not done: a database catalogue with effective dates, a server-side quote, signup keeping `plan`/`interval`, web app plan selection, lifecycle states, limit enforcement, owner console pricing, subscription emails, payments.

## 1. Audit summary (repo state at b272783 + this change)

| Area | Finding |
|---|---|
| Billing / payment provider | **None.** No Stripe/Flutterwave/Paypack/etc. code, no subscription, invoice, webhook-for-payments or dunning domain (docs/CLAUDE_CODE_HANDOFF.md §10 says the same). Existing "payments" are USSD-assisted pay and payment requests, not subscription charges. |
| Entitlements | **Partial, dark.** `supabase/migrations/20261202000000_entitlements.sql` (`workspace_plans`, per workspace, RLS read-by-member, writes service_role only) and `web/lib/entitlements/{plans,gate}.ts` (single tier→capability map; gated by `ENTITLEMENTS_ENABLED`). |
| Existing plan identifiers | `free`, `personal_plus`, `household`, `business`. **Do not match** the approved `personal`, `vip`, `business`. |
| Existing guardrail | ADR 0015: a plan never gates a user's own data, export, deletion or security; only automation volume, collaboration, operational control. Approved limits ("5 wallets / 5 budgets / 3 goals", PDF/CSV tiers) are creation caps and must be reconciled with this guardrail by the product owner. Exports in particular should not be paywalled below the guardrail. |
| Billing UI | `web/app/settings/billing/page.tsx` is static (no checkout). |
| Signup | `/signup` and `/login` exist; they **ignore `plan` / `interval` query params** today. |
| Domains | Production origin `https://www.oneledger.me` (tests, email config); `api.oneledger.me` rewrites `/v1/*`. App owns `/`. Not verified against live DNS. |
| Mobile | Expo app (`oneledger-mobile/`), not in app stores. Store billing rules unassessed. |
| Codex | Branch `codex/phase1-foundation` and others are active; shared files (`web/lib/entitlements`, migrations, signup) were left untouched. |

## 2. Feature availability (drives the "Available / Limited rollout / Planned" badges)

> Superseded 2026-12-08 (owner): the badges were removed and `plans.ts` no longer
> records a status. Every row is listed; see `../../docs/first-release-planned-features.md`.

Source: `marketing/src/data/plans.ts`. "Available" = verified exists in the app (dashboard, transactions, manual entry, categories, budgets, goals, recurring, reports/statements, wallets, business workspace). "Limited rollout" = built but flag/allowlist gated (cash-flow forecast, SMS capture via device pairing, pay utilities, role access). "Planned" = not verified: daily summaries, multi-wallet intelligence, trend/unusual-transaction insights, custom periods, advanced automation, business cash-flow summaries, customer intelligence, **"up to 3 users" limit**. **Owner must confirm these classifications before launch**; nothing claims AI features.

## 3. Entitlement matrix (approved, *Proposed* enforcement)
| Limit | Personal | VIP | Business |
|---|---|---|---|
| Wallets/accounts | 5 | unlimited | unlimited |
| Active budgets | 5 | unlimited | unlimited |
| Active savings goals | 3 | unlimited | unlimited |
| Authorised users | 1 | 1 | 3 |
| Categories, history | unlimited | unlimited | unlimited |

## 4. Architecture (*Proposed*)
1. **Extend, don't duplicate** `workspace_plans`: migrate the plan check constraint to `personal|vip|business` (map `free`→`personal`-without-billing decision, `personal_plus`→`vip` pending owner call; `household` needs a decision since it is absent from the approved list). Add `billing_interval` (`monthly|yearly`), `status` (`pending|active|past_due|canceled_active|expired|suspended`), `current_period_start/end`, `cancel_at_period_end`.
2. **New tables**: `billing_payments` (integer RWF `amount_rwf bigint`, unique `provider_ref`, `idempotency_key`, status, raw provider payload hash), `billing_events` (provider event id unique → replay protection). Writes service_role only.
3. **Server enforcement**: count-based limits checked inside the RPCs/server actions that create wallets, budgets, goals (not UI only); return a typed `plan_limit_reached` error with an upgrade path. Downgrade never deletes data; it only blocks new creation past the limit.
4. **Checkout**: provider TBD (no provider exists; recurring auto-charge for MTN/Airtel MoMo unverified → design explicit manual renewal first). Verify payments server-side via signed webhook + provider re-query; activate only from the verified event, never from a success URL.
5. **Lifecycle**: pending→active on verified payment; active→canceled_active (access to period end)→expired; failed renewal→past_due→expired. Upgrade effective immediately with unpaid-difference handling *to be approved*; downgrade at period end. Historical data stays readable in every state.
6. **Plan selection handoff**: `/signup?plan=<id>&interval=<weekly|monthly|yearly>` is already emitted by the marketing site; app must persist it through email verification and show an order summary (price from the shared config, never from the URL).
7. **Single price source**: marketing uses `src/data/plans.ts`; the app should import the same integer amounts (shared package or generated file) with a CI test that both match `src/data/plans.ts` and annual = 12x.

## 5. Open decisions (owner)
Payment provider and methods; auto vs manual renewal; taxes/processing charges; trial/grace/refund/cancellation/proration terms; legal terms and a general web privacy policy; mapping of old plan names; whether creation caps conflict with ADR 0015; app-store rules before any in-app purchase link.

## 6. Verification so far
`npm test` (price math, 12x annual, integer RWF) pass; build, `astro check`, QA script pass; toggle updates price, unit and signup link; `?interval=yearly` restores state. **Not done**: entitlement enforcement, payments, webhooks, lifecycle tests, a11y audit, Lighthouse, preview deploy.

## 7. Handoff notes for Codex
Don't rename plans in `web/lib/entitlements/plans.ts` until the mapping in §4.1 is approved. Accept and persist `plan`/`interval` params in signup. Marketing never writes entitlements.

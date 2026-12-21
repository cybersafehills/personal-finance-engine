# Growth V2 review and release preparation

The owner authorized review, fixes, merge and deployment of PR #405 on 11 December 2026.
The earlier restriction against enabling live billing and provider integration remains in force.

## Findings fixed

1. **Web production build failed in CI.** Shared growth code imports the canonical
   marketing catalog outside the web package. Turbopack excluded that directory.
   The web configuration now sets the repository as its resolution and tracing root.
   Both failed CI jobs (web build and browser E2E startup) reported this same cause.
2. **Concurrent trials across Spaces could bypass the customer limit.**
   The prior check followed by an insert with `ON CONFLICT DO NOTHING` allowed
   two transactions to grant trials before either customer-history row was visible.
   The history insert now atomically claims the customer and rejects a different
   subscription on conflict. A regression holds the first transaction open while
   a second Space competes, then verifies only one trial survives. This is a
   disabled provider foundation; no live provider is enabled by the fix.
3. **Closing billing from Settings could overwrite a saved plan choice.**
   Previously the default displayed choice was saved on close even without input.
   Only deliberate plan/interval changes now save; late profile loading also cannot
   replace a choice the person already made. A component regression covers closing
   Settings without changing the saved selection.

4. **Browser CI retained the old plan-label expectation.** The billing assertion now
   verifies the approved existing-access label and explicitly confirms checkout is
   unavailable. The same run passed 277 tests and exposed a signup recipient-isolation
   flake. The pre-existing uncommitted signup fixture fix was reused unchanged from
   the original checkout: unique addresses per test/retry and the application's
   erasure RPC for disposable-account cleanup. Its original file remains untouched.

## Local verification

- Web production build passes with CI placeholder Supabase environment values.
- Disposable PostgreSQL 17: **1,639 checks passed**, zero failures.
- Mobile: **236 suites / 2,135 tests passed**, zero failures. Typecheck and lint pass.
- Original PR Security, mobile JavaScript, and Deno checks passed. Original web build
  and E2E startup failed on the shared-catalog resolution issue above. Updated CI
  must pass before merge; Android compile and browser checks are verified remotely.
- Hosted migration history was read before release: latest version `20270209000200`;
  none of the five continuation migrations had been applied at preflight.

## Release boundaries

Release uses the existing main-branch deployment pipelines after PR checks pass.
Native provider readiness remains hardcoded false; all provider processing and
reconciliation controls default false; plan enforcement remains off; no active
experiment or subscription expiry job is seeded. No store purchase integration,
new billing credentials, production experiment, or native store submission is part
of this release. Read-only post-deployment checks must confirm deployed revisions,
migration history, controls and public route health.

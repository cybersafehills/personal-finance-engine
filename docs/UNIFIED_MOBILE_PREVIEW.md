# Unified OneLedger mobile preview

Integration date: 2026-12-04. Branch: `codex/unified-mobile-preview`. Working tree: `.worktrees/unified-mobile-preview`.

## Sources and reconciliation

Freshly fetched `origin/main`: `938ff2ff445e3dea056f9cbb0d2adf09da99fdc7` (PR #343).

- Port 8081 previously served `.worktrees/main-live-preview`, an exact clean checkout of this main commit. It had no tracked or untracked source changes unique to that preview.
- The former port 8090 served `.worktrees/current-mobile-email`, at the same main commit plus local startup, authentication, onboarding, payment-draft, tracking, offline and amber changes.

Saved a binary patch and complete changed/untracked source snapshot before integration. Applied all 79 changed/added source files onto a new clean main checkout, verified file hashes, and retained both original source worktrees. No conflicting alternative source changes existed in the 8081 tree, so no features were dropped to resolve a conflict. Older parent-checkout work on `9bc9112` was not mixed in.

Integration-specific adjustments: preview scripts and mobile README now use port 8081 consistently; this handover document is new. Existing flow source files remain byte-for-byte identical to the saved 8090 snapshot.

## Included behavior

- Current main's latest app screens, green/cream identity, wallet Pay/Request layout, native modules and routing.
- Recoverable session/MFA/lock startup; clear auth errors and bounded requests.
- Signup/email verification recovery and persistent resend countdown.
- Resumable onboarding, guarded saves, confirmed account reuse and optional tracking.
- Per-user/per-Space payment drafts, expiration, idempotency keys and review checks.
- Honest tracking labels distinguishing setup tests from accepted real messages.
- Offline queue isolation, recovery, conflicts and non-destructive encrypted database handling.
- Existing header/layout/partner refinements and locked dependency updates.
- Amber wallet Pay/default star, insight recommendations, goal creation/progress and contrast tests; centered navigation Pay matched to Automatic Tracking orange per the latest owner request.

## Run the one preview

```sh
cd oneledger-mobile
nvm use
npm ci
npm run start:go
```

Use the Expo Go link printed for port **8081** on the same Wi-Fi. For a development binary use `npm run start:dev`, after stopping the Go server. The LAN IP may change. Use this integration checkout for future changes instead of splitting work across preview source directories.

The existing ignored preview environment is linked locally without committing its values. It points to the live backend; use test accounts and disposable data. No migration, production deployment, payment-provider activation or real payment was performed during integration. Expo Go still cannot validate custom native capture, SQLCipher, push delivery or the complete biometric experience; online-only fallback remains intentional.

## Validation

Results are recorded below after the checks finish. Android/iOS JavaScript exports are not signed native builds or device validation.

- Node 22.22.3 locked dependency installation succeeded.
- TypeScript check passed.
- Expo lint passed without warnings.
- Full Jest suite passed: **210 suites, 1,939 tests**.
- Production JavaScript exports passed for **Android, iOS and web** (`dist/unified`). These are not signed native application releases.
- Generated amber-token drift check and `git diff --check` passed.
- Verified original 8090 source had no concurrent file changes/new files during integration.
- Snapshot manifest: `docs/unified-mobile-source-manifest.json`. All source files match it except the explicitly documented preview-port/README adjustments.

The integration is saved in a local commit for review; no push or production deployment was performed. The original 8081 and 8090 source worktrees are preserved. Device-level online/offline, provider handoff, native capture, encrypted persistence, push and biometric testing remain separate from this automated validation.

## Orange consistency refinement (2026-12-04)

The wallet Pay, goal actions, default-star/icon accents and goal progress now use the same fill as Set up Automatic Tracking: light #C2610C, dark #B85A0C. The centered navigation Pay is now a solid matching orange, replacing its green gradient. Its white icon passes the non-text contrast threshold; the caption remains outside the coloured circle. Normal light-theme text on the orange uses black for contrast, and dark-theme text uses white. Recommendation surface tints remain distinct from warning states. Payment handlers, hold action, navigation geometry and existing Tracking CTA are unchanged. Palette tests enforce the equality of these role mappings in both themes.

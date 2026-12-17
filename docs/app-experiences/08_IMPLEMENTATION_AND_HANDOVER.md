# Implementation and handover — App Experience

Branch: `claude/busy-galileo-epyijr`. Not merged, not deployed. No pull request opened.

## Delivered

- **Shared contract** (`web/shared/app-experience.ts`): values, preference
  resolution, launch precedence, discovery policy and copy, used by web and mobile.
- **Database** (`20270309000000_app_experience.sql`): account preference on
  `profiles`, `set_app_experience()` RPC and the `user_feature_discovery` table.
  Changes are additive and covered by RLS.
- **Feature flag**: `APP_EXPERIENCE_ENABLED`, optionally limited by
  `APP_EXPERIENCE_WORKSPACE_ALLOWLIST`. Mobile receives it through `/api/mobile/config`.
  It is **off by default**.
- **Mobile (Expo)**:
  - Settings → Appearance → App Experience, with an optional choice for this phone only.
  - Cold-start routing to Pay, respecting security, deep links, notifications and shortcuts.
  - Express Pay center:
    - Favourite services (up to 4, editable).
    - The existing launcher, embedded.
    - People you pay.
    - Recent payments with honest status.
    - Hand-off copy and a dashboard link.
  - Contextual announcement on Home and a Settings card.
  - "Open dashboard" App Intent. The shortcut list is unchanged, and all of this sits behind the existing build switch.
- **Web**:
  - Settings → Appearance → App Experience, with an optional choice for this browser only.
  - A `/pay` action center.
  - The launch redirect in `proxy.ts`, once per browser session.
  - Discovery cards on Home and Settings.
- **Docs**: files 01 to 08 in this folder.

## Not built (deferred, with reasons)

| Item | Reason |
|---|---|
| Home/Lock Screen widgets | Needs a WidgetKit extension, App Group entitlement and signing changes. These are not authorised here. |
| Onboarding step | Conversion-sensitive flow. The announcement covers new people. |
| Suggestions ("you usually pay…") | Needs a consent and explainability design. Not built so that nothing appears to be profiling. |
| Favourite *recipients* / web favourites | Mobile favourite services cover the core need. Recipients reuse the existing recent people. |
| Android-specific work | `android/` is the SMS companion. No main Android release exists. |
| Recorded clip in the phone app's Pay suggestion | Needs `expo-video` (native), so it ships with a new app build. The web card plays the clip now. |
| How-to tutor: paying with a merchant code | Planned for a later build, as the app grows. A guide card under the Send to box on the keypad Pay screen, playing `web/public/guides/pay-merchant-code/` ("Show me", "Got it", "Don't show tips like this"). Needs: (1) a signal counted on the phone only, never sent anywhere, for someone who types a merchant code and leaves Pay before tapping Pay, several times in a week; (2) a "Tips and suggestions" setting to turn how-to tips off on all devices; (3) the phone video player above. Design: the "Pay suggestion: live preview" canvas, Tutor board. |

## Verification (actual, 2026-12-16)

| Check | Result |
|---|---|
| Mobile typecheck | pass |
| Mobile lint | 0 errors, 2 pre-existing warnings |
| Mobile Jest | 256 suites / 2281 tests pass |
| Native actions plugin check | 3/3 |
| Web typecheck | pass |
| Web lint (changed files) | pass |
| Web Deno `web/lib` | 1369 pass |
| Web production build | pass (dummy env values) |
| Migration harness | 1954 pass / 0 fail on **PostgreSQL 16** |

The migration harness requires PG17. The run here used PG16 with the version
check patched in a scratch copy only. One earlier run stopped early with exit
141 (SIGPIPE) in an unrelated section; a clean rerun passed. A
`pricing_catalogue` failure in the first run came from the scratch copy's
directory layout, not from the code.

After this table was written, CI on the merged branch (#458) also passed:
the migration tests on PostgreSQL 17, and the browser e2e suite including
`web/e2e/app-experience.spec.ts`.

**Not verified:**
- No iOS device or simulator run.
- No screen reader testing.
- No staging run.

## Approvals needed before release

1. Apply the migration to staging and then production. Merging to `main` triggers
   `deploy-supabase.yml` after CI, so the merge itself is the production migration.
2. Set the env flag (Vercel / server env).
3. Mobile release (App Store submission).
4. Privacy/legal confirmation that existing store privacy labels cover a
   functional preference. No declaration was changed.
5. Decide on the pre-existing `profiles.status` writability (see 06).

## Next steps

1. Done: reviewed and merged; PG17 harness green in CI.
2. Run the manual matrix in 07 on device, with VoiceOver and large text.
3. Turn it on for everyone: `APP_EXPERIENCE_ENABLED=true` with no allowlist
   (see the release sequence in 07), and ship an iOS build from `main`.
4. Then consider widgets, the onboarding step and suggestions.

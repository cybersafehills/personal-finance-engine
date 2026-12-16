# Security and privacy review — App Experience

## Threat review

| Threat | Mitigation |
|---|---|
| Preference bypasses auth/MFA/app lock | Web: redirect happens in `proxy.ts` only after session, MFA (aal2) and pre-launch checks. Mobile: `ExperienceLaunch` is inside the `(app)` group that `Stack.Protected` only mounts once session, MFA, lock and setup pass. Express is a screen, not an auth state. |
| Tampered preference value (open redirect) | Stored value is an enum (DB CHECK + RPC validation + `parseAppExperience`). The destination is a constant (`/pay`), never read from storage, cookie, link or server. |
| Cross-user writes | RLS on `profiles` (own row) and `user_feature_discovery` (own rows); RPC writes `where id = auth.uid()`. Harness tests cover it. |
| Stale data across accounts on one phone | All local keys are per user id; account switch re-runs the launch decision for the new person only. |
| Deep-link manipulation | Native actions accept only a fixed map (`NATIVE_ACTIONS`); `/pay` and `/?open=home` were added to it. Unknown actions are ignored. A deep link never initiates a payment. |
| Favourite injection | Favourites store only known launcher IDs; unknown IDs are dropped; availability re-checked on every tap. |
| Hidden balances leaking in Express | Recent payments use `MoneyAmount`/privacy mode (mobile) and `privacyMode` masking (web). Express shows no balances. |
| Payment state misrepresentation | Express reuses existing status labels; a hand-off is never labelled as paid. Copy: "OneLedger helps you prepare… Payments are completed with your provider or bank." |
| Notification/widget leakage | No new notification or widget content. |
| Redirect loop | Session cookie set before redirect; `/pay` sends anyone without Pay to `/`; mobile decides once per process. |

## Data inventory (new)

| Data | Sensitivity | Retention |
|---|---|---|
| `profiles.app_experience` + timestamp | functional preference | life of account; deleted with profile |
| `user_feature_discovery` rows | functional UI state | cascade-deleted with the account |
| `ol_app_exp_device` cookie | functional | 400 days, httpOnly, SameSite=Lax |
| `ol_launched` cookie | functional, session-only | browser session |
| Mobile secure-store keys (`ol.app-experience.*`, `ol.express-favorites.*`) | functional (contains no personal data beyond the user id in the key) | until the app is removed; not cleared on sign-out (keyed per person, so never shown to another account) |

No amounts, phone numbers, USSD strings, tokens or recipient data are logged
or stored by this feature. No new analytics events were introduced.

## Store / privacy declarations

The preference is functional app data linked to the account, already within
"user content / app functionality" style categories. **No declaration was
changed.** Product/legal should confirm before release that the existing
App Store privacy labels cover it.

## Finding outside scope (not changed)

`profiles` grants `UPDATE` on all columns to `authenticated` with an own-row
policy. A person can therefore change their own `profiles.status` column
directly. This predates this work; whether `status` should be server-only
needs a separate review and migration. Reported, not fixed.

## Accessibility (WCAG 2.2 AA)

- Web: native radio `fieldset`/`legend`, visible focus, labels on every control,
  live-region confirmation (`role=status`), errors `role=alert`, Undo
  available, previews are decorative (`aria-hidden`), no meaning by colour
  alone (status badges carry text).
- Mobile: rows use `accessibilityRole="radio"` with `accessibilityState`,
  descriptive labels/hints, reorder by buttons (no drag-only), minimum 44pt
  targets via existing primitives, Dynamic Type through shared `Text`,
  reduced motion respected (no new animation).
- Not verified with VoiceOver/TalkBack or screen magnifiers on a device.

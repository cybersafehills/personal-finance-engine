# App Experience — product requirements

Status: implemented behind `APP_EXPERIENCE_ENABLED` (dark by default). See
`08_IMPLEMENTATION_AND_HANDOVER.md` for what is verified.

## Objective

Two ways to use the same OneLedger, chosen per person:

| Experience | Opens on | For |
|---|---|---|
| **Classic** (default) | Home — the financial dashboard | People who want to see where their money stands first |
| **Express** | Pay — the financial action center | People who mostly open OneLedger to pay, buy airtime or find a USSD code |

One app, one account, one data model, one set of permissions and plan
limits. Express changes the *start screen* and how prominent Pay actions are.
It never changes records, plan, entitlements, roles or security.

Naming: in code the feature is `app-experience` / `AppExperience`. It is
deliberately distinct from the existing **experience mode**
(`web/lib/experience-mode.ts` — Personal / Household / Business surfaces
derived from the Space kind).

## Confirmed requirements → where met

| # | Requirement | Met by |
|---|---|---|
| R1 | Preserve the existing experience | Classic is the default and the fallback; NULL preference = Classic; no backfill |
| R2 | A second experience that opens on Pay | Express: mobile `(tabs)/pay` = `ExpressHome`; web `/pay` page |
| R3 | Choose it in Appearance settings | Mobile Settings → Appearance → App Experience; web /settings/appearance#app-experience |
| R4 | Persist and apply at launch | `profiles.app_experience` + cached copy; launch routing on both platforms |
| R5 | Change it any time | Same settings screen, with Undo |
| R6 | Contextual discovery in Settings | Announcement card (Home) + "Make it yours" card (Settings), dismissible, frequency-capped |
| R7 | Preserve functionality, records, permissions, security | No change to any financial table, RLS policy, entitlement or auth path |
| R8 | Real integration, not a demo | Wired into the real shells, real data, real gates |

## Proposed defaults adopted (not individually approved — see 08)

- Feature name "App Experience"; options "Classic" / "Express".
- Existing users keep Classic; nothing changes for them until they choose.
- New users: introduced through the announcement on Home after onboarding,
  not an extra onboarding step (keeps the just-launched onboarding journey
  unchanged; see 08, "Deferred").
- Navigation: unchanged dock / bottom bar; the central Pay button still opens
  the Pay sheet/launcher.
- Account-wide preference with an optional per-device ("this phone" /
  "this browser") override.
- Colour appearance (System/Light/Dark) stays a separate, independent setting.
- Controlled rollout via a server flag; P2 native extras are independent.

## Out of scope / non-goals

- No money movement, custody, automatic payment, or new financial integration.
- No new analytics or tracking service; no AI suggestions service.
- No change to pricing, products, entitlements, App Store/Play metadata.

## Acceptance criteria

See `07_QA_AND_RELEASE_PLAN.md` (test matrix with actual results).

## Release priorities

- **P0** (implemented): model, persistence, settings, launch routing, Express
  landing, discovery, fallback, tests.
- **P1** (partly implemented): favourite services (mobile), people you pay,
  recent payments, repeat via existing "Pay again"/quick contacts.
  Not implemented: favourite *recipients* as a separate list, suggestion
  toggles (no suggestion engine was added — see 05).
- **P2**: iOS "Open dashboard" App Intent added (behind the existing
  `iosAppIntents` build switch). Widgets: not implemented (see 08).

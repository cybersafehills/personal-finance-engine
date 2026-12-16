# Personalization and feature discovery

## What is personalised

| Item | Where stored | Scope | Built |
|---|---|---|---|
| App Experience (Classic/Express) | `profiles.app_experience` | person, all devices | yes (web + mobile) |
| "Only this device" override | secure store (mobile) / httpOnly cookie (web) | device | yes |
| Favourite services (≤4, ordered) | secure store, per user | device | mobile only |
| People you pay | derived from own payments/saved recipients | person | reused, no new data |
| Recent payments | `payment_intents` | Space | reused |
| Suggestions ("you usually…") | — | — | **not built** (deliberately: needs its own consent and explainability review) |

No behavioural profiling, no new tracking, no third-party analytics.

## Discovery — feature announcement

Copy (from `APP_EXPERIENCE_COPY.announcement`):

> **Your OneLedger, your way.**
> Prefer making payments over viewing your financial dashboard? Choose how
> OneLedger opens and switch whenever you want.
> [Explore app experiences] [Maybe later] [✕]

Shown on Home (Classic) when **all** hold:

- the feature flag is on and Pay is available;
- the person is signed in, set up, and not in an onboarding nudge or first-run
  card (web) — it never stacks on other onboarding;
- the person has not dismissed or completed it for this version;
- "Maybe later" was more than 3 days ago;
- it has been shown fewer than 2 times;
- at most one discovery card per session per surface (mobile `decisions`).

Never shown: on the lock screen, during a payment, on top of an error, or to
anyone already using Express.

## Discovery — Settings card

Same rules, surface `settings`, copy `APP_EXPERIENCE_COPY.settingsCard`:
**Make it yours** — "Choose whether OneLedger opens on your financial
dashboard or directly on Pay." with **Show me how** (→ App Experience
settings) and ✕.

## State model

`presented → deferred → presented …` until `dismissed` or `completed`.
Final states never revert (`nextDiscoveryRecord`). Choosing any experience
in settings records `completed`. Rows are per person and erased with the
account. Bumping `APP_EXPERIENCE_DISCOVERY.version` re-offers the
announcement once for a materially new version.

## Onboarding

No new onboarding step was added (deferred, see 08). Reasons: onboarding is a
tested, conversion-sensitive flow; a new person benefits from seeing the
dashboard first; the announcement reaches them on a later visit. Express is
available at any time from Settings → Appearance → App Experience.

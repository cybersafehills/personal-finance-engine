# Personalization and feature discovery

## What is personalised

| Item | Where stored | Scope | Built |
|---|---|---|---|
| App Experience (Classic/Express) | `profiles.app_experience` | person, all devices | yes (web + mobile) |
| "Only this device" override | secure store (mobile) / httpOnly cookie (web) | device | yes |
| Favourite services (≤4, ordered) | secure store, per user | device | mobile only |
| People you pay | derived from own payments/saved recipients | person | reused, no new data |
| Recent payments | `payment_intents` | Space | reused |
| Pay suggestion ("Want OneLedger to open on Pay?") | `user_feature_discovery` | person, all devices | yes (web + mobile), see below |
| Paying account's balance on keypad Pay (Express only) | none: read from the wallet list (`/api/mobile/accounts`) | person | mobile only, see below |
| Behavioural suggestions ("you usually…") | — | — | **not built** (deliberately: needs its own consent and explainability review) |

No behavioural profiling, no new tracking, no third-party analytics.

### Express: the paying account's balance

When Express is in effect, the phone's keypad Pay screen shows one small line
above the receiver box with the balance OneLedger has recorded for the account
being paid from. It changes when a different account is chosen. It uses the
same figure and honesty rules as the wallet list:

- reported by a provider message: `Balance RWF 78,900 · Aug 20, 14:03` (the time it was true);
- estimated: `Balance about RWF 78,900 · estimated`;
- out of date: `Last known balance RWF 78,900 · Aug 12, 09:10`;
- no figure: `Balance: not known yet`. No number is ever invented.

It is the balance recorded in OneLedger, not a live balance from the provider,
and OneLedger holds no money. While the list loads, or if it fails, the line
is simply absent, so Pay never shifts or shows an error for it. Classic shows
nothing new. Not on web yet.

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

## Discovery — the Pay suggestion

For someone still on Classic who opens Pay: a small card at the top of the
Pay sheet (mobile) / Pay launcher (web). It never blocks Pay; every action
stays usable below it.

> *[animated phone: Classic → Express]*
> **Want OneLedger to open on Pay?**
> With Express, OneLedger starts on Pay instead of your dashboard. Your
> dashboard is still one tap away, and you can switch back anytime in Settings.
> [Try it] [Close]
> No thanks, don't suggest this again

| Button | What it does |
|---|---|
| **Try it** | Switches the person to Express on all their devices and confirms: "Done. OneLedger will open on Pay from now on." with **Switch back to Classic** right there. Never suggested again. |
| **Close** | Hides it. It may come back in a later week. |
| **No thanks, don't suggest this again** | Never suggested again, on any device. Also stops the Home announcement and Settings card. |

**When it shows** (`payPromptEligible`, `PAY_PROMPT` in `web/shared/app-experience.ts`):

- only when the feature is on, Pay is available, and the person has **never
  chosen** an experience (anyone who picked Classic or Express in Settings,
  or uses a device override, is never asked);
- at most **once a week** (7 days since it was last shown or closed);
- only within **one month** (30 days) of the first time it was shown, and
  never more than 5 times in all; after that it stops for good;
- at most once per app session (mobile), and never on Express's own Pay home.

**The animation** (`ExperienceMorph`): a small phone drawn from the app's own
colours (no video file, follows light/dark). It plays once, about 4 seconds
(Classic → Express → Classic → rests on Express), with a **Replay** control.
With "reduce motion" on, it is a still side-by-side picture of both. One
accessible label describes it; the card's text says the same in words.

**Storage**: a second row in `user_feature_discovery` under the key
`app_experience_pay_prompt` (no schema change). `created_at` is the first
showing and starts the month; `shown_count` and `updated_at` drive the weekly
spacing. On mobile a per-user copy on the phone keeps the answer offline.

This is a fixed-schedule reminder, not behavioural profiling: it does not look
at what or how often the person pays.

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

# Express — the Pay action center

## Supported actions (all pre-existing)

| Action | Mobile | Web | Requires |
|---|---|---|---|
| Pay a person / merchant | `/pay-new?type=…` | `/pay/new/<type>` | Assisted Pay |
| Pay a bill | — | `/pay/new/pay_bill` | Assisted Pay |
| Buy electricity / airtime / government | in-app USSD directory on the category (or web page fallback) | `/pay/new/<type>` | Pay (directory) / Assisted Pay (web) |
| eKash | `/ekash` (builds a code; dialer) | — | Pay |
| Scan to pay | `/scan` | launcher (More ways to pay) | Scan to pay flag |
| Request payment | `/request-new` | launcher | Payment requests flag |
| My Banks | `/my-banks` | — | USSD directory |
| USSD directory | `/ussd` | `/pay/ussd` | USSD directory |

Availability is computed from the same server gates as the Pay sheet
(`actionAvailableHere`, `opensInApp`; web `lib/pay/gate.ts`). Unavailable
actions are left out in the app and show "Coming later" on the web, never a dead button. No USSD code, provider or
institution was added.

## Favourite services (mobile)

- Ordered list of up to 4 launcher **IDs** (`pay_person`, `buy_airtime`, …),
  stored per user on the phone (`ol.express-favorites.v1.<userId>`).
- Normalised on read: unknown IDs, duplicates and overflow are dropped.
- Re-checked against the live config every time they are drawn or tapped
  (`launchPayAction` refuses anything unavailable). A favourite stores no
  route, number, amount or code.
- Edit screen: add, remove, Move up / Move down, clear all. Opened from
  Settings → Appearance → App Experience, while Minimal is chosen.

## People you pay / repeat

Reuses `loadQuickContacts()` (mobile) and `getHomeQuickContacts()` (web):
recipients come from the person's own past payments and saved (trusted)
recipients under RLS. Selecting one opens the payment form with the person
filled in by **key**; the form re-derives the number from the person's own
data, and the amount, review and provider confirmation are still required.
"Pay again" from a payment's review screen is unchanged.

## Recent payments and status semantics

Reuses `payment_intents` reads (`getPaymentActivity`) and the existing status
language (`paymentHint` / `statusLabel`): a draft or a dialled hand-off is
never "paid"; "successful" requires the server's state and verified provider
evidence; manual confirmations are labelled as such; expired/unknown outcomes
say so. Express adds no status and no ledger.

## Financial integrity

Opening Express, tapping a favourite, a person or an action only navigates.
No transaction, intent, balance or budget is created or changed by anything
in this feature (verified by code review: the only writes added are
`profiles.app_experience` and `user_feature_discovery`). Existing intent
creation (idempotency keys, review screen, session freshness) is unchanged.

# Send Money refinements and Save On investigation

The approved H layout is refined from device feedback. Recent-recipient chips now precede the green card. ABC/Type letters and the repeated contact name/provider-verification annotation are absent from the card. The optional contact-name editor still uses the phone keyboard. Saved/picked names remain metadata for contacts and payment review; entering a bank ID by paste or picking an account contact remains supported.

The full paying-account card is removed. A small account control occupies the left side of the card's action row. Multiple accounts open the existing chooser; one account shows a quiet label without a dropdown. Errors, loading, missing accounts, account eligibility and receiver type corrections remain available. Receiver, account and amount are still checked before provider handoff.

## Draft lifecycle

- A fresh unfinished payment is autosaved; even a quick back tap flushes the last edit.
- The next visit atomically consumes the saved recovery copy and restores the form once. Leaving this recovered visit does not save it again.
- Explicit in-flight request identities can still be persisted for idempotency/recovery. Leaving the recovered screen removes that local copy. Clearing local draft data does not cancel or delete a server payment.
- The restored-draft prose and discard text button are removed from the top of the screen. Storage failures alone remain short accessible errors near the payment action.
- The existing 44 pt clear control displays a 24 pt trash icon for a recovered draft: tap discards and clears the entire form. Otherwise it remains backspace; a long press discards/clears the whole form. The icon crossfades for 140 ms, obeying system Reduce Motion, without changing size.
- User/Space isolation, expiry, no storage of arbitrary USSD/PIN codes, ordered writes/removes and idempotency keys are preserved. Tests cover concurrent recovery readers, quick exits, subsequent visits, Space changes and React StrictMode effect replay.

## Save On findings

Read-only checks against the configured Supabase project found a verified, active MTN same-network person-transfer tariff with six tiers. The public tariff rows matched the repository migration used by the calculator tests. No preferences, accounts, money or database rows were changed.

Using those configured bands in Every Franc mode:

| Transfer amount (RWF) | Result |
| --- | --- |
| 1,500 | Split into 1,000 + 500; configured fees 40 rather than 100 (saving 60) |
| 10,000 | No saving: one transfer is cheaper than the available splits |
| 50,000 | No saving: the configured single fee is 250; split candidates do not beat it |
| 10,500 | Split into 10,000 + 500; configured fees 120 rather than 250 (saving 130) |
| 180,000 | Split into 150,000 + 30,000; configured fees 500 rather than 1,500 (saving 1,000) |

These are results from the app's configured fee table, not a fresh public tariff quotation or a guarantee of a provider charge. Every Franc lowers the minimum saving; it does not force a split with equal/higher fees. The reported 10,000 and 50,000 cases do not reproduce a maths defect. The backend fee algorithm and live tariff data are unchanged.

Actual failure paths corrected:

- A failed cached fee lookup no longer suppresses the check on Send. If a retry finds an offer, it is shown before creating a payment.
- An unreadable/one-part malformed offer is now an unavailable check, rather than silently reported as no savings.
- A failed check can be retried from the status row. Changing Save On settings still refreshes the offer on focus.
- Long status prose is replaced by a padded, flexible-width row with a short label. No fixed text-height pill or amount-dependent paragraph crowds the keypad. A no-offer explanation and settings/retry actions open on tap. Genuine offers still use the existing SaveOnBanner and SaveOnSheet.

## Verification and limits

The initial full mobile run passed 213 suites / 1,966 tests, followed by additional draft isolation and StrictMode regression checks. Final counts are recorded below. All 29 existing published-tariff, split-math and fee-rule tests passed. The configured amount cases above were also executed against the same pure calculator.

The review directory contains 18 browser component-fixture checks across 375/390/430 px, both themes and normal/offer/no-offer states. They verify contacts precede the receiver, ABC/name annotations are absent, no horizontal overflow, and no overlap between status and amount. Screenshots use fictional data and actual shared components with mocked phone/network APIs and simplified screen wrappers. They are not native device screenshots or real payment tests.

Final validation: full mobile run passed **213 suites / 1,967 tests**. The final draft/icon follow-up passed **8 tests**, including cleared state returning to normal backspace. Typecheck, lint and all-platform Expo JavaScript exports passed. The active Expo Go iOS launch asset was fetched from its manifest and contained the new clear/status components. No native provider handoff, payment, fee-setting write or remote deployment was performed.

# Google Play store page

**Texts and banner approved by the owner on 31 December 2026. Nothing here has been entered on Google Play.**

| Field | English | French | Limit |
|---|---|---|---|
| App name | [name](listing/en/name.txt) | [name](listing/fr/name.txt) | 30 |
| Short description | [text](listing/en/short-description.txt) | [text](listing/fr/short-description.txt) | 80 |
| Full description | [text](listing/en/full-description.txt) | [text](listing/fr/full-description.txt) | 4,000 |
| Banner (feature graphic) | [banner](graphics/banner-en.png) | [banner](graphics/banner-fr.png) | 1024 x 500, no alpha |
| Icon | [icon](graphics/icon-512.png) | the same | 512 x 512, under 1 MB |

Alt text for the banner (140 characters at most):

- English: The OneLedger character reading a receipt, beside the words "Your financial companion".
- French: Le personnage OneLedger lit un reçu, à côté des mots « Votre compagnon financier ».

Category: Finance. Support address: contact@cybersafehills.com. Website: https://www.oneledger.me.

## Before it goes live

- The Android texts say nothing about automatic recording of money messages. The paragraph is ready in
  `add-later-automatic-tracking.txt` (English and French). Add it only after the current tracking work is released and it has worked on a real Android phone.
- The "Open your provider's payment code" part also needs one check on a real Android phone. If it fails, remove it.
- "Paid plans are not sold in the Android app" must change if that decision changes.
- The icon here has two stray green slivers removed. The app's own icon still has them.
- The setup guide says 18+; the Privacy Policy says 16 or older. The texts follow the policy.
- Phone pictures (2 to 8) are still missing. They must come from the Android app; do not reuse the iPhone ones.

## Where the claims come from

| Claim | Source |
|---|---|
| Free: one wallet; no budgets, goals or sharing | `web/shared/pricing-policy.ts`, `free` |
| Spending by category | Categories screen, no switch and no plan needed |
| Plans are not sold on Android | `docs/google-play-setup.md`; the store module is Apple only |
| CSV goes into a franc account | `oneledger-mobile/src/app/(app)/import-statement.tsx` |
| Fingerprint, face or passcode | `oneledger-mobile/src/i18n/areas/account.ts` |
| 16 or older | `web/components/legal/PrivacyPolicy.tsx` |

## Check and redraw

- `node oneledger-mobile/store/google-play/check-listing.mjs`
- `python3 brand-source/oneledger/generate-play-graphics.py`

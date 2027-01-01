# Google Play store page

**Texts, banner and phone pictures approved by the owner on 31 December 2026. Nothing here has been entered on Google Play.**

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

## Phone pictures

Eight per language, 1080 x 1920, no alpha: [English](screenshots/en), [French](screenshots/fr), in number order.
Four show the Classic look (1, 4, 7, 8), three the Minimal look (2, 3, 5), and 6 shows both, as the owner asked.
The untouched screens are in `screenshots/raw`: Build 15's code on an Android 7 emulator, a local test server and
made-up people and amounts, with the clock set to 18 November 2026. Budgets, goals and extra Spaces are left out
because they need a paid plan.

| Picture | Alt text, English | Alt text, French |
|---|---|---|
| 1 | Home screen with the balance, quick transfers and recent transactions | Écran d'accueil avec le solde, les envois rapides et les transactions récentes |
| 2 | Choosing who to pay from a list of recent people and shops | Choix de la personne ou du commerce à payer dans une liste |
| 3 | Typing an amount of 5,000 francs to send | Saisie d'un montant de 5 000 francs à envoyer |
| 4 | List of transactions grouped by day | Liste des transactions, jour par jour |
| 5 | Spending for the month, split by category | Dépenses du mois, par catégorie |
| 6 | The home screen in the Classic and Minimal looks | L'écran d'accueil dans les styles Classic et Minimal |
| 7 | Form to add a transaction by hand | Formulaire pour ajouter une transaction à la main |
| 8 | Importing a CSV statement into a wallet | Import d'un relevé CSV dans un portefeuille |

Google's forms and the reviewer notes are drafted in [forms.md](forms.md) and [review-notes.txt](review-notes.txt). The owner approved the answers on 31 December 2026; lines in [BRACKETS] in the notes are not true yet.

Category: Finance. Support address: contact@cybersafehills.com. Website: https://www.oneledger.me.

## Before it goes live

- The Android texts say nothing about automatic recording of money messages. The paragraph is ready in
  `add-later-automatic-tracking.txt` (English and French). Add it only after the current tracking work is released and it has worked on a real Android phone.
- The "Open your provider's payment code" part also needs one check on a real Android phone. If it fails, remove it.
- "Paid plans are not sold in the Android app" must change if that decision changes.
- The icon here has two stray green slivers removed. The app's own icon still has them.
- Google's audience is set to 18 and over, so the texts give no age. The Privacy Policy's minimum stays 16.

## Where the claims come from

| Claim | Source |
|---|---|
| Free: one wallet; no budgets, goals or sharing | `web/shared/pricing-policy.ts`, `free` |
| Spending by category | Categories screen, no switch and no plan needed |
| Plans are not sold on Android | `docs/google-play-setup.md`; the store module is Apple only |
| CSV goes into a franc account | `oneledger-mobile/src/app/(app)/import-statement.tsx` |
| Fingerprint, face or passcode | `oneledger-mobile/src/i18n/areas/account.ts` |

## Check and redraw

- `node oneledger-mobile/store/google-play/check-listing.mjs`
- `python3 brand-source/oneledger/generate-play-graphics.py`
- `python3 brand-source/oneledger/generate-play-screenshots.py`

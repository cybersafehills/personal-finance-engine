# Listing

App Store Connect > OneLedger > 1.0.0. English (U.S.) is there now. For French, add
**French** from the language menu.

| Field | English | French | Limit |
|---|---|---|---|
| Name | [name](paste/en/name.txt), unchanged | [name](paste/fr/name.txt) | 30 characters |
| Subtitle | [subtitle](paste/en/subtitle.txt), unchanged | [subtitle](paste/fr/subtitle.txt) | 30 characters |
| Promotional text | [text](paste/en/promotional-text.txt) | [text](paste/fr/promotional-text.txt) | 170 characters |
| Description | [text](paste/en/description.txt) | [text](paste/fr/description.txt) | 4,000 characters |
| Keywords | [words](paste/en/keywords.txt) | [words](paste/fr/keywords.txt) | 100 **bytes**; é counts as 2 |
| What's New | [text](paste/en/whats-new.txt) | [text](paste/fr/whats-new.txt) | 4,000 characters |

**What's New has no field on a first version**
([Apple](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/)).
Keep the text only in case Apple shows the field.

| Field, both languages | Value |
|---|---|
| Support URL | `https://www.oneledger.me/help` |
| Marketing URL | `https://www.oneledger.me` |
| Privacy Policy URL | `https://app.oneledger.me/legal/privacy` |
| Privacy Choices URL | `https://app.oneledger.me/legal/privacy-choices` |
| Copyright | `2026 CyberSafeHills & Partners Ltd` |
| Licence agreement | Leave Apple's standard one. The Terms link is in the description |

## Claims and where they come from

| Claim | Source |
|---|---|
| Free: 1 wallet, no budgets, no goals | `web/shared/pricing-policy.ts`, `free` |
| Personal: 5 wallets, 5 budgets, 3 goals | same file, `personal` |
| Personal Plus: no limits, 5 people | same file, `vip` |
| Business: no limits, 3 people, organization Space | same file, `business`; refusal text in `web/app/api/mobile/billing/intents/route.ts` |
| CSV import goes into a franc account | Import a statement lists franc accounts only |
| MTN MoMo messages in francs | `supabase/functions/capture/handler.ts` refuses the rest |
| Renewal and 24 hours | Terms of Use, and the plan screen |
| 18 or older | Privacy Policy |

There are no prices: they differ by country, and Apple shows them.

**If MT-16 (message capture) is not passed on an iPhone, delete the "RECORD MTN MOMO
MESSAGES" paragraph in both languages, and the matching part of the review notes.**

## Check after saving

- [ ] Both languages say budgets and savings goals are not in the Free plan.
- [ ] The Terms and Privacy links open on a phone that is not on your network.
- [ ] No text names Android, a holiday or a launch date.

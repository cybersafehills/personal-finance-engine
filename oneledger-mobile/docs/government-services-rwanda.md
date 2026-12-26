# Government services: where every line comes from

The list is changed in the platform console, under **App content**: edit the form, confirm you
checked the official source, and publish. Phones get it the next time the app is opened, with no app
update. This page records where the first list, checked on **26 December 2026**, came from. The copy
inside the app (`src/features/app-content/bundled.ts`) is only used until a phone has read the
published list once.

Article numbers are on Irembo's help centre:
`https://support.irembo.gov.rw/en/support/solutions/articles/<number>`.
"New" means `https://support.new.irembo.gov.rw/en/support/solutions/articles/<number>`.

## Codes that carry a number

| Code | Source |
| --- | --- |
| MTN `*182*3*7*<bill>#` | 47001146862, 47001271847 |
| Airtel `*182*4*5*1*<bill>#` | 47001146862, 47001271847 |

These are the only two. They were read on two official pages; **neither has been dialled on a real
SIM yet**. Bills start with 88 (87 for some police and vehicle services). B2 and C2 numbers are
application numbers and can't be paid. Irembo doesn't publish the length of a bill number, so the
app only stops numbers under 8 or over 20 digits.

## Services

| Service | Source |
| --- | --- |
| Traffic fines | New 47001309292, 47001309893 |
| Provisional driving test | 47001234512 |
| Definitive driving test | 47001234811 |
| Driving licence renewal / replacement | 47001199243 / 47001205310 |
| Vehicle inspection | 47001283857 |
| Mutuelle de Santé | New 47001308415 |
| Ejo Heza | https://ejoheza.rssb.rw/en/about |
| Yellow fever vaccination | 47001225494 |
| National ID / replacement | 47001191847 / 47001191857 |
| Passport / replacement | 47001165759 / 47001204449 |
| Laissez-passer | 47001155416 |
| Visa | 47001155415 |
| Immigration penalties | 47001198816 |
| Birth certificate / record | 47001193156 / 47001200821 |
| Marriage certificate / civil marriage | 47001193158 / 47001212849 |
| Certificate of being single | 47001200472 |
| Certificate of residence | 47001200861 |
| Criminal record | 47001147721 |
| Notary | 47001178433 |
| Apostille | 47001262102 |
| School certificate equivalence | 47001147310 |
| Degree equivalence | New 47001283791 |
| Land title transfer | 47001218114 |
| Construction permit | New 47001282818 |
| Water connection | New 47001283230 |
| Income tax, VAT, PAYE; road levy | RRA Tax Handbook 2025 (road levy: pages 292 to 295) |
| Property tax, rental income tax, trading licence | https://www.rra.gov.rw, Local government taxes. They are declared on https://localgov.rra.gov.rw, which is the page the app opens |

## Left out on purpose

- `*127#` for traffic fines: no official source found.
- `*182*3*6*<reference>#` for RRA: only a guess from the menu order, so the app gives the menu steps.
- School fees through Urubuto (`*775#`): a private company, and only second-hand sources.
- Court fees, RDB business registration, City of Kigali parking, national exam fees: not confirmed.
- Water and electricity bills: already paid from Utilities.

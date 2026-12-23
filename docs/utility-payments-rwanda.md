# Paying utilities with mobile money in Rwanda

Checked on the web on 23 December 2026. This is what the app's **Utilities** screen is built on, and the list of USSD codes to check before entering any.

**No code below has been tried on a real SIM. None is entered or published in OneLedger.** Sources disagree with each other, and most give the *menu* code (dial, then answer questions), not one that already contains the number and the amount.

## How the app finds a code

A code is used only when exactly one published code fits all of these:

| What | Must be |
| --- | --- |
| Purpose (`intent`) | the one in the table below |
| Company (provider) | for internet and TV, the company being paid. Electricity and water have one national supplier each, so any provider is accepted |
| Network | the network of the account the person pays from |
| State | published, and within its dates |
| Blanks | exactly one ID (kind `meter_number`, `billing_id` or `account_reference`), at most one amount, nothing else |

None, or two that fit: the utility is hidden, unless someone saved a number for it: then it stays, and says paying isn't available right now. A failed check hides nothing. Phones pick up a newly published code without an app update.

Example of the shape, not a real code: `*999*{number}*{amount}#`. Without `{amount}`, the app says the phone will ask for it, and that payment is not tracked as a prepared payment.

## Services and slots

| Service | Purpose (`intent`) | Company (provider slug) | Number the person needs | Number format |
| --- | --- | --- | --- | --- |
| Electricity | `buy_electricity` | Cash Power, REG (`reg`) | Meter number | 11 digits in [1] and [2]. The app accepts 6 to 20, as before |
| Water | `pay_water` | WASAC (`wasac`) | Account number ("account or meter number" in [3], "meter number" in [4], "account number" in [5]) | Unconfirmed |
| Internet, monthly | `pay_internet_postpaid` | MTN (`mtn-rwanda`), Airtel (`airtel-rwanda`), Liquid Home (`liquid-home-rwanda`) | Customer number | Unconfirmed: no public source found |
| Internet, prepaid | `pay_internet_prepaid` | CanalBox (`canalbox-rwanda`) | Customer number | Unconfirmed |
| Internet, prepaid | `pay_internet_prepaid` | MTN, Airtel | Phone number | 10 digits, `07…` |
| TV | `pay_tv` | CANAL+ (`canal-plus-rwanda`) | Decoder number | Unconfirmed |
| TV | `pay_tv` | StarTimes (`startimes-rwanda`) | Smartcard number | 11 digits on StarTimes' own help page [6]; another source says 12 |
| TV | `pay_tv` | DStv (`dstv-rwanda`) | Smartcard number | Unconfirmed for Rwanda |

Where the format is unconfirmed the app accepts 3 to 40 letters, digits or dashes, and the person still sees the name their phone shows before typing a PIN.

Any other company appears in the app by itself once a code is published for it under one of these five purposes. The exception is TV: a TV code filed under MTN or Airtel is ignored, because it doesn't say which TV company it pays.

## Candidate codes to check (all unconfirmed)

| Service | MTN | Airtel | Notes |
| --- | --- | --- | --- |
| Electricity | `*720*1#` [3]; `*720#`, `*662*1#`, `*182#` [7]; `*182#` then Buy, Electricity [8] | `*500#` [7]; `*182#` then Pay Bill [9] | REG's 2020 post also lists `*508#` for both networks [7]. OneLedger already holds `*720*1*{meter}*{amount}#` as **temporarily unavailable**; it stays held |
| Water | `*182*3*5#` [3]; `*182*3#` in an older guide | `*182#` then Pay Bill [9] | WASAC confirms both networks but prints no code [10] |
| CanalBox | `*182*2*4#` or `*860#` [11] | none found | Read in a search summary only; the page itself refused to open. CanalBox support: 8600 |
| CANAL+ | `*182*2*3#` or `*860#` [12] | `*500*4*3*2*4#` or `*182*4*3*6#` [12] | Same: search summary only |
| StarTimes | in the MTN MoMo app [5] | none found | No Rwandan USSD code found |
| DStv | none found | none found | |
| MTN and Airtel postpaid internet, Liquid Home | none found | none found | Ask the companies |

The steps that follow a menu code can often be added to it (for example `…*{number}*{amount}#`), but that has to be tried on a real SIM for each one before publishing: a wrong step could open a different menu.

`*182#` item 4, "Bills", is described as covering REG, WASAC, RRA, schools and pay-TV [13].

## Left out on purpose

Irembo bills, RRA taxes and school fees are also paid with a number, but they are not utilities. They would need their own purpose and place in the app.

## Logos

Only MTN and Airtel have logos in the app today. The other companies show their initials until artwork is supplied.

## Sources

1. tariffs.africa, Rwanda electricity (meter number length)
2. livinginkigali.com, Cash Power guide (meter number length)
3. Pebla, 1 July 2026: https://www.pebla.io/blog/momo-ussd-codes-rwanda and https://www.pebla.io/blog/pay-bills-rwanda
4. HeptaPay: https://heptapay.com/rw/help/pay-water-bill
5. MTN MoMo app: https://www.mtn.co.rw/momo-app/
6. StarTimes help: https://m.startimestv.com/browser/faq
7. REG on X, 2020: https://x.com/reg_rwanda/status/1280466246757224449
8. MTN Rwanda (older page): http://www.mtn.co.rw/Content/Pages/117/Deposit--Send--Receive_Mobile_Money
9. Airtel Money customer charter (PDF): https://cdn-webportal.airtelstream.net/website/rwanda/assets/pdf/Airtel_Money_Customer_Service_Chatter.pdf
10. WASAC payment options: https://www.wasac.rw/en/my-bill/payment-options
11. The New Times, December 2025, article 31975 (not opened directly)
12. The New Times, article 38653 (not opened directly)
13. momocalc.com, June 2026

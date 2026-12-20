# Phone numbers, airtime and electricity

## Verified phone numbers (`20270328000000`)

Production-readiness follow-ups `20270401000000` through `20270401000005` add a protected runtime switch, quotas, delivery state, exclusive ownership, recent authentication and separate fixed-utility release control. See [the runbook](sms-verification-runbook.md) for configuration and the [readiness report](sms-verification-readiness-results.md) for local evidence. The descriptions below refer to the original feature; the runbook is authoritative for launch.

A person proves a Rwandan mobile number with a texted 6-digit code. Up to three
numbers; one is primary (the phone they transact from). Codes are stored as an
HMAC, expire after 10 minutes, allow 5 tries, and sending is capped per person
(1 a minute, 5 an hour, 10 a day) and per number (5 a day). Only service_role
can start or check a code. `profiles.contact_phone` is unchanged and unverified.

Where: web `/onboarding/phone` and `/settings/phone-numbers`, a prompt on
`/pay`, the mobile setup screens, the app's Settings → Mobile numbers, and the
app's airtime and electricity screen (`/api/mobile/phones`, `/api/mobile/meters`).

### Switching it on (web project environment)

| Variable | Value |
|---|---|
| `PHONE_VERIFICATION_ENABLED` | `true` |
| `PHONE_OTP_SECRET` | a long random string, server only |
| `PINDO_API_TOKEN` | from the Pindo dashboard |
| `PINDO_SENDER_ID` | approved exact sender name |

Then verify one real number end to end before telling testers: no SMS has been
sent through Pindo yet.

For local development, `PHONE_SMS_TRANSPORT=stand-in` with dummy credentials and a loopback `PINDO_BASE_URL` supports local tests without printing codes or sending real SMS. See `docs/sms-verification-runbook.md` for the new runtime controls.

## Utility codes

| Payment | Code |
|---|---|
| Airtime, own number | `*182*2*1*1*1*{amount}#` |
| Airtime, another number | `*182*2*1*1*2*{amount}*{phone}#` |
| Electricity | `*720*1*{meter}*{amount}#` |

Supplied by the product owner, published for MTN only, not yet verified against
an MTN publication. "Own number" means no number or the primary number
(`web/lib/pay/utility.ts`). The main electricity meter is a saved payee of kind
`meter` with `is_default`, one per Space.

The airtime and electricity codes do not depend on the phone flag: they go live
when the migration is applied, which also changes what the existing
`mtn-airtime-self` directory entry dials.

## Not done

The app's number and utility screens are in English and French
(`oneledger-mobile/src/i18n`). The app sends its language to `/api/mobile/phones`,
so the text message and the errors follow it (`web/lib/phone-numbers/words.ts`).
Web pages are English. The French needs a native reader. The "Mobile numbers"
row in Settings and errors from preparing a payment are still English, like the
rest of those screens. The privacy policy wording about Pindo is a draft for the
owner to approve.

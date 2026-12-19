# Phone numbers, airtime and electricity

## Verified phone numbers (`20270328000000`)

A person proves a Rwandan mobile number with a texted 6-digit code. Up to three
numbers; one is primary (the phone they transact from). Codes are stored as an
HMAC, expire after 10 minutes, allow 5 tries, and sending is capped per person
(1 a minute, 5 an hour, 10 a day) and per number (5 a day). Only service_role
can start or check a code. `profiles.contact_phone` is unchanged and unverified.

Where: web `/onboarding/phone` and `/settings/phone-numbers`, a prompt on
`/pay`, the mobile setup screens (`POST /api/mobile/phones`).

### Switching it on (web project environment)

| Variable | Value |
|---|---|
| `PHONE_VERIFICATION_ENABLED` | `true` |
| `PHONE_OTP_SECRET` | a long random string, server only |
| `PINDO_API_TOKEN` | from the Pindo dashboard |
| `PINDO_SENDER_ID` | approved sender name (default `OneLedger`) |

For local development, `PHONE_SMS_TRANSPORT=log` prints the code instead of
sending it (ignored in production).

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

The airtime and electricity codes do not depend on the phone flag.

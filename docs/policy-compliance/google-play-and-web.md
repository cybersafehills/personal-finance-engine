# Android (Google Play) and web handoff

Package `me.oneledger.companion`. Verified in source only; no Android build or
device was tested. Google's definitions differ from Apple's: data sent to a
service provider acting for us is **not "shared"**, and user-directed transfers
are not either.

## Data safety form (draft answers)

**Replaced on 31 December 2026 by [forms.md](../../oneledger-mobile/store/google-play/forms.md), which corrects several rows.**

Encrypted in transit: **Yes**. Users can request deletion: **Yes, only once
register D1 is closed.**

| Google type | Collected | Shared | Required or optional | Purposes |
|---|---|---|---|---|
| Name | Yes | No | Optional | App functionality, Account management |
| Email address | Yes | No | Required | App functionality, Account management, Developer communications |
| User IDs | Yes | No | Required | App functionality, Account management |
| Phone number | Yes | No | Optional | App functionality |
| User payment info (account numbers) | Yes | No | Optional | App functionality |
| Purchase history | Yes | No | Optional | App functionality |
| Other financial info | Yes | No | Required | App functionality |
| SMS or MMS / Other in-app messages | Yes (captured notification text) | No | Optional | App functionality |
| Contacts | Yes (one chosen contact) | No | Optional | App functionality |
| Photos | Yes (profile photo) | No | Optional | App functionality |
| App interactions | Yes | No | Optional | App functionality, Analytics |
| Device or other IDs | Yes | No | Optional | App functionality |
| Crash logs (only once a build has `EXPO_PUBLIC_SENTRY_DSN`) | Yes | No | Required | App functionality |
| Personal info > Other info (gender) | Yes | No | Optional | App functionality, Personalization |

The gender row is for the first Android build that asks the question (build 4
onwards, `me.oneledger.companion`). Google's "Other info" definition lists gender
identity. Approved by the owner 21 December 2026; not filed.

**Open before filing:** the app bundles Google ML Kit (text recognition in
`oneledger-poster`, barcode scanning through `expo-camera`). Google publishes
its own data disclosure for ML Kit (device information and diagnostics). Include
what it lists.

Choose the message type to match Google's definitions: the app reads
notifications, not the SMS store.

## Play requirements

| Item | State |
|---|---|
| Privacy policy in Console and in app | Link added in this branch (settings, sign-up) |
| Account deletion in app | Exists; works only when the flag is on and the job runs (D1) |
| Account deletion web resource | `/legal/privacy-choices`, added in this branch |
| Financial features declaration | Required for any app with financial features. **Not filed** |
| Prominent disclosure for notification access | Present in source on the Connect screen; capture a device screenshot (D18) |
| `READ_CONTACTS` | Play restricts broad contacts access from 2027 where a picker suffices; move Android to a permission-free picker |
| `BIND_NOTIFICATION_LISTENER_SERVICE` | Sensitive; reviewer instructions and a demo video are advisable |

## Web

| Surface | Finding |
|---|---|
| Cookies | Sign-in session, chosen Space, sign-up handoff, sign-in greeting, integration OAuth state. All necessary; no banner built. Legal to confirm |
| Browser storage | Display choices only |
| Marketing analytics | Vercel Analytics code exists behind `PUBLIC_CONVERSION_ANALYTICS_ENABLED`, which is not set in production: **DISABLED**. Update the policy before setting it |
| Waitlist | Email, three answers, campaign tag, salted IP hash for rate limiting. No retention period set |
| Advertising enquiries | Company, name, email, organisation type, optional phone, website and message, salted IP hash for rate limiting. No retention period set |
| Marketing deploy | Production is on an older commit than main; its copy changes ship only when that project is deployed. Publishing there must keep `PUBLIC_WAITLIST_ENABLED=true` |

## Not audited

Owner console role permissions and staff access to customer data; household
tenant isolation (existing harness tests were run, no new review); web and
Android purchase flows beyond confirming that no billing is connected; the
integrations developer API.

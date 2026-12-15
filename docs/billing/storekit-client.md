# StoreKit 2 client

Built 15 December 2026. Dark: nothing is sold until the owner registers the products
(`appleRegistration: "registered"` in `web/shared/billing/products.ts`) and the server reports
`subscriptions: true` in `GET /api/mobile/config`.

## Parts

| Part | File | Job |
| --- | --- | --- |
| Native core | `oneledger-mobile/modules/oneledger-store/ios/StoreCore.swift` | Products, localized price, trial eligibility, purchase with `appAccountToken`, unfinished and current transactions, latest transaction, finish, listener. No Expo dependency, so it can be tested with Apple's `SKTestSession`. |
| Bridge | `OneLedgerStoreModule.swift` | Exposes the core to JavaScript, plus `sync` (Restore) and `manage`. |
| Provider | `src/features/plan/apple-store.ts` | The order of steps, below. |
| Seam | `src/features/plan/billing.ts` | `storeOffer`, `purchasePlan`, `restorePurchases`, `manageSubscription`. With no provider, nothing is sold. |
| Start-up | `AppleStoreSession.tsx` | Mounted per signed-in user: connects the provider, asks the server whether it sells, loads products, sends unfinished payments, listens for updates and returns-to-foreground. |

## The order of steps (a purchase)

1. Ask the server for a purchase intent (`POST /api/mobile/billing/intents`), sending the newest StoreKit transaction so the server can refuse a second Space on the same Apple Account **before** Apple's sheet opens.
2. Open Apple's sheet with the intent as `appAccountToken`.
3. Send Apple's **signed** transaction to the server (`POST /api/mobile/billing/apple/transaction`).
4. `finish()` the transaction only after the server answered 200. If the phone loses signal or crashes first, Apple hands the transaction back (`Transaction.unfinished`) and it is sent again. The server treats a repeat as `duplicate`.
5. Re-read the Space's plan from the server (up to three times) and only then say "You're on VIP". A purchase the server has not confirmed is reported as "payment recorded, access pending", never as success.

**The phone never unlocks anything.** Access comes from the server's verified record of Apple's signed data and Apple's own notifications (renewal, expiry, billing retry, refund, revocation). StoreKit state is used for showing prices and whether a trial is available, nothing else.

## Outcomes

| Apple says | App does |
| --- | --- |
| Success (verified) | Sends it; shows success only after the server confirms |
| Success (unverified) | Does nothing, does not finish; Apple returns it if it becomes valid |
| Pending (Ask to Buy, bank) | "Waiting for approval", nothing charged yet; the transaction arrives later through the listener |
| Cancelled | Nothing |
| Downgrade or change of length | "Your current plan stays until it renews" |
| Server says 409 another account | Leaves it unfinished; "belongs to a different OneLedger account" |
| Server says `skipped` | "Payment recorded, contact support. Please don't buy again" |
| No connection | Before Apple's sheet: nothing is started. After payment: kept and re-sent |

## Prices and trial

- The only price shown on iPhone is `product.displayPrice`. No RWF figure, no link to the web price list.
- A product the App Store does not return shows "Not available" and a disabled button.
- The free trial is shown only when StoreKit says this Apple Account is eligible, and never on Business.
- Every purchase screen shows the price, period, automatic renewal, cancellation path, Restore Purchases, Terms and Privacy.

## What is proven, and what is not

Proven by tests (`apple-store.test.ts`, 20 cases; screen tests): the order of steps, no sheet when the server refuses or is offline, a payment kept through a lost connection and re-sent, one submission per transaction, no success without server confirmation, downgrade wording, restore outcomes, nothing sold before registration or when the server does not sell. `StoreCore.swift` compiles against the iOS 16 simulator SDK.

Proven on a simulator against Apple's StoreKit test session: the 18 tests described below.

**Not proven here:** a purchase against Apple's servers (TestFlight sandbox), billing retry and grace period end to end, and the server receiving a genuine Apple signature or notification. They need a signed build and App Store Connect products, which are owner actions. The server's verification is tested against a self-made certificate chain, not a genuine Apple payload; run `web/scripts/verify-apple-payload.mts` on the first real sandbox payload.

## Running the StoreKit tests

18 tests run the real `StoreCore.swift` against Apple's StoreKit test session in an iOS simulator, with the eight products in `tests/OneLedger.storekit`. No sign-in, no App Store Connect, no charge.

```sh
cd oneledger-mobile/modules/oneledger-store/tests
GEM_HOME=$(brew --prefix cocoapods)/libexec ruby generate_project.rb
xcodebuild test -project OneLedgerStoreCheck.xcodeproj -scheme OneLedgerStoreCheck \
  -destination 'platform=iOS Simulator,name=<a simulator>' -test-timeouts-enabled YES CODE_SIGNING_ALLOWED=NO
```

Covered: products and localized price, trial eligibility (Personal and VIP only, once for the whole group), purchase with the server's token, cancellation, Ask to Buy then approval, unfinished until finished, interrupted purchase, current entitlements (restore), renewal, expiry, refund, upgrade, downgrade. StoreKit applies some changes a moment late, so a few tests wait for the state to settle.

## The 17 scenarios in the brief, and what proves each

| Scenario | App logic (Jest) | Apple StoreKit test session | Server (Deno + database harness) | Still needs TestFlight sandbox |
| --- | --- | --- | --- | --- |
| Successful purchase | yes | yes | yes | yes |
| Cancelled purchase | yes | yes | n/a | no |
| Pending purchase | yes | yes (Ask to Buy, then approval) | yes (3-day intent window) | yes |
| Restore | yes | yes (current entitlements) | yes | yes |
| Trial | yes | yes (once per group, not on Business) | yes | yes |
| Renewal | plan re-read on update | yes | yes | yes |
| Expiration | server-driven | yes | yes | yes |
| Upgrade | yes (no success until the new tier shows) | yes | yes | yes |
| Downgrade | yes | yes | yes | yes |
| Billing retry | server-driven | **no** | yes (status mapping) | **yes, unproven end to end** |
| Revoked / refunded | plan re-read on update | yes | yes | yes |
| Network interruption | yes | interrupted purchase | yes (idempotent) | yes |
| App restart | yes (unfinished re-sent) | yes (unfinished until finished) | yes | yes |
| Reinstall | yes (restore path) | partly (entitlements without a new purchase) | yes | **yes** |
| Second device | yes (restore path) | partly, same as reinstall | yes | **yes** |
| Account switch | yes (another account's payment is left unclaimed) | n/a | yes | yes |
| Transaction replay | yes (one submission) | n/a | yes | no |
| Duplicate server notification | n/a | n/a | yes | no |

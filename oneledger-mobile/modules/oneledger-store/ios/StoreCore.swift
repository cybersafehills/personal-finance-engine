import Foundation
import StoreKit

/// Everything OneLedger asks of StoreKit 2, with no dependency on Expo so it can be tested with
/// SKTestSession (see tests/storekit). It never decides access: it hands Apple's signed
/// transactions over, and the server decides.
enum StoreCore {
  struct Failure: LocalizedError {
    let code: String
    var errorDescription: String? { code }
  }

  enum Outcome {
    case purchased([String: Any])
    case pending
    case cancelled
  }

  // MARK: Products

  static func products(_ ids: [String]) async throws -> [[String: Any]] {
    var out: [[String: Any]] = []
    for product in try await Product.products(for: ids) {
      guard let sub = product.subscription else { continue }
      var row: [String: Any] = [
        "id": product.id,
        "displayPrice": product.displayPrice,
        "currencyCode": product.priceFormatStyle.currencyCode,
        "groupId": sub.subscriptionGroupID,
        "periodDays": days(sub.subscriptionPeriod),
        "trialDays": NSNull(),
      ]
      // Apple decides eligibility, once per Apple Account for the whole group.
      if let intro = sub.introductoryOffer, intro.paymentMode == .freeTrial, await sub.isEligibleForIntroOffer {
        row["trialDays"] = days(intro.period) * intro.periodCount
      }
      out.append(row)
    }
    return out
  }

  /// Consumable products (OneLedger Credit packs). Separate from `products`, which keeps only
  /// subscriptions. The server lists which pack ids exist; Apple supplies the local price.
  static func consumables(_ ids: [String]) async throws -> [[String: Any]] {
    var out: [[String: Any]] = []
    for product in try await Product.products(for: ids) where product.type == .consumable {
      out.append([
        "id": product.id,
        "displayPrice": product.displayPrice,
        "currencyCode": product.priceFormatStyle.currencyCode,
      ])
    }
    return out
  }

  static func days(_ p: Product.SubscriptionPeriod) -> Int {
    switch p.unit {
    case .day: return p.value
    case .week: return p.value * 7
    case .month: return p.value * 30
    case .year: return p.value * 365
    @unknown default: return 0
    }
  }

  // MARK: Purchase

  /// `accountToken` is the server's purchase intent: it ties the payment to a Space.
  static func purchase(_ id: String, accountToken: String) async throws -> Outcome {
    guard let token = UUID(uuidString: accountToken) else { throw Failure(code: "invalid_token") }
    guard let product = try await Product.products(for: [id]).first else { throw Failure(code: "product_unavailable") }
    return try outcome(await product.purchase(options: [.appAccountToken(token)]))
  }

  static func outcome(_ result: Product.PurchaseResult) throws -> Outcome {
    switch result {
    case .success(let verification):
      // An unverified result is never granted or finished; a good one arrives again by itself.
      guard case .verified = verification else { throw Failure(code: "unverified") }
      return .purchased(row(verification))
    case .pending: return .pending
    case .userCancelled: return .cancelled
    @unknown default: throw Failure(code: "unknown_result")
    }
  }

  // MARK: Transactions

  static func row(_ result: VerificationResult<Transaction>) -> [String: Any] {
    let t = result.unsafePayloadValue
    return [
      "transactionId": String(t.id),
      "productId": t.productID,
      // The signed form. This is the only thing the server trusts.
      "signedTransaction": result.jwsRepresentation,
    ]
  }

  /// Payments the server has not confirmed yet, including ones from before a crash or restart.
  static func unfinished() async -> [[String: Any]] {
    var out: [[String: Any]] = []
    for await r in Transaction.unfinished { if case .verified = r { out.append(row(r)) } }
    return out
  }

  /// What this Apple Account is entitled to now; used by Restore Purchases.
  static func entitlements() async -> [[String: Any]] {
    var out: [[String: Any]] = []
    for await r in Transaction.currentEntitlements { if case .verified = r { out.append(row(r)) } }
    return out
  }

  /// The newest transaction for any of our products, current or ended. The server uses it, before
  /// a purchase, to see whether this Apple Account already pays for another Space.
  static func latest(_ ids: [String]) async -> [String: Any]? {
    var newest: (Date, [String: Any])?
    for id in ids {
      guard let r = await Transaction.latest(for: id), case .verified(let t) = r else { continue }
      if newest == nil || t.purchaseDate > newest!.0 { newest = (t.purchaseDate, row(r)) }
    }
    return newest?.1
  }

  /// Called only after the server answered. False when nothing unfinished has that id.
  static func finish(_ id: String) async -> Bool {
    for await r in Transaction.unfinished where String(r.unsafePayloadValue.id) == id {
      await r.unsafePayloadValue.finish()
      return true
    }
    return false
  }

  /// Renewals, approvals (Ask to Buy), refunds and purchases made elsewhere, while the app runs.
  static func listen(_ handler: @escaping ([String: Any]) -> Void) -> Task<Void, Never> {
    Task.detached { for await r in Transaction.updates { if case .verified = r { handler(row(r)) } } }
  }
}

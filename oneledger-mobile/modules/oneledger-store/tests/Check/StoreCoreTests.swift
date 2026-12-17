import Foundation
import StoreKit
import StoreKitTest
import XCTest

/// The real StoreCore against Apple's StoreKit test session: the eight OneLedger products, one
/// subscription group, a 7-day introductory trial on the six Personal and VIP products.
final class StoreCoreTests: XCTestCase {
  static let ids = [
    "me.oneledger.personal.weekly", "me.oneledger.personal.monthly", "me.oneledger.personal.yearly",
    "me.oneledger.vip.weekly", "me.oneledger.vip.monthly", "me.oneledger.vip.yearly",
    "me.oneledger.business.monthly", "me.oneledger.business.yearly",
  ]
  var session: SKTestSession!
  let token = UUID().uuidString

  override func setUp() async throws {
    let url = Bundle(for: StoreCoreTests.self).url(forResource: "OneLedger", withExtension: "storekit")!
    session = try SKTestSession(contentsOf: url)
    session.resetToDefaultState()
    session.clearTransactions()
    session.disableDialogs = true
    // The previous test's purchases take a moment to disappear.
    let clean = try await eventually {
      self.session.clearTransactions()
      let owned = await StoreCore.entitlements(); let waiting = await StoreCore.unfinished()
      return owned.isEmpty && waiting.isEmpty
    }
    XCTAssertTrue(clean, "StoreKit did not reach a clean state")
  }

  /// The JWS payload, decoded the way the server does before it checks the signature.
  func payload(_ jws: String) throws -> [String: Any] {
    var body = String(jws.split(separator: ".")[1]).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    while body.count % 4 != 0 { body += "=" }
    return try JSONSerialization.jsonObject(with: Data(base64Encoded: body)!) as! [String: Any]
  }

  func bought(_ id: String, token: String? = nil) async throws -> [String: Any] {
    guard case .purchased(let t) = try await StoreCore.purchase(id, accountToken: token ?? self.token) else { XCTFail("not purchased"); return [:] }
    return t
  }

  /// StoreKit applies some changes a moment later. Waits up to 10 seconds for the state to be true.
  func eventually(_ check: () async -> Bool) async throws -> Bool {
    for _ in 0..<40 {
      if await check() { return true }
      try await Task.sleep(nanoseconds: 250_000_000)
    }
    return false
  }

  /// Entitlements bought by THIS test (each test has its own token), so a late change from the
  /// previous test cannot be mistaken for one.
  func mine() async -> [[String: Any]] {
    await StoreCore.entitlements().filter { row in
      ((try? payload(row["signedTransaction"] as! String))?["appAccountToken"] as? String)?.lowercased() == token.lowercased()
    }
  }

  // MARK: products

  func testAllEightProductsLoadWithAStorePriceAndOnlyPersonalAndVipOfferATrial() async throws {
    let rows = try await StoreCore.products(Self.ids)
    XCTAssertEqual(Set(rows.map { $0["id"] as! String }), Set(Self.ids))
    let byId = Dictionary(uniqueKeysWithValues: rows.map { ($0["id"] as! String, $0) })
    XCTAssertEqual(byId["me.oneledger.vip.monthly"]?["displayPrice"] as? String, "$3.99")
    XCTAssertEqual(Set(rows.map { $0["groupId"] as! String }).count, 1, "one subscription group")
    for id in Self.ids {
      let trial = byId[id]?["trialDays"] as? Int
      XCTAssertEqual(trial, id.contains("business") ? nil : 7, id)
    }
  }

  func testAnUnknownProductIsNotReturned() async throws {
    let v1 = try await StoreCore.products(["me.oneledger.business.weekly"])
    XCTAssertTrue(try v1.isEmpty)
  }

  // MARK: purchase

  func testPurchaseGivesASignedTransactionCarryingTheServersToken() async throws {
    let t = try await bought("me.oneledger.vip.monthly")
    let p = try payload(t["signedTransaction"] as! String)
    XCTAssertEqual(p["productId"] as? String, "me.oneledger.vip.monthly")
    XCTAssertEqual((p["appAccountToken"] as? String)?.lowercased(), token.lowercased())
    XCTAssertEqual(p["offerType"] as? Int, 1, "the introductory offer was applied")
  }

  func testATransactionStaysUnfinishedUntilTheServerAnswers() async throws {
    let t = try await bought("me.oneledger.vip.monthly")
    let id = t["transactionId"] as! String
    let kept = try await eventually { await StoreCore.unfinished().contains { $0["transactionId"] as? String == id } }
    XCTAssertTrue(kept, "a purchase the server has not confirmed is still there")
    let finished = await StoreCore.finish(id)
    XCTAssertTrue(finished)
    let gone = try await eventually { await StoreCore.unfinished().isEmpty }
    XCTAssertTrue(gone)
  }

  func testAnInvalidTokenNeverOpensTheSheet() async throws {
    do { _ = try await StoreCore.purchase("me.oneledger.vip.monthly", accountToken: "not-a-uuid"); XCTFail() }
    catch let e as StoreCore.Failure { XCTAssertEqual(e.code, "invalid_token") }
  }

  func testAnUnknownProductCannotBeBought() async throws {
    do { _ = try await StoreCore.purchase("me.oneledger.business.weekly", accountToken: token); XCTFail() }
    catch let e as StoreCore.Failure { XCTAssertEqual(e.code, "product_unavailable") }
  }

  func testCancelling() async throws {
    try await session.setSimulatedError(.generic(.userCancelled), forAPI: .purchase)
    guard case .cancelled = try await StoreCore.purchase("me.oneledger.vip.monthly", accountToken: token) else { return XCTFail() }
    let v4 = await StoreCore.entitlements()
    XCTAssertTrue(v4.isEmpty)
  }

  func testAskToBuyIsPendingAndArrivesWhenApproved() async throws {
    session.askToBuyEnabled = true
    guard case .pending = try await StoreCore.purchase("me.oneledger.vip.monthly", accountToken: token) else { return XCTFail("not pending") }
    let waiting = session.allTransactions().first!
    let arrived = expectation(description: "approved purchase arrives through updates")
    let listener = StoreCore.listen { row in if row["productId"] as? String == "me.oneledger.vip.monthly" { arrived.fulfill() } }
    defer { listener.cancel() }
    try session.approveAskToBuyTransaction(identifier: waiting.identifier)
    await fulfillment(of: [arrived], timeout: 10)
    let v6 = await mine()
    XCTAssertEqual(v6.count, 1)
  }

  // MARK: trial

  func testOneTrialPerAppleAccountAcrossProductsInTheGroup() async throws {
    _ = try await bought("me.oneledger.personal.monthly")
    let rows = try await StoreCore.products(Self.ids)
    for row in rows { XCTAssertNil(row["trialDays"] as? Int, "\(row["id"]!) still offers a trial after one was used") }
  }

  func testTheTrialReturnsAfterTheTestSessionIsReset() async throws {
    _ = try await bought("me.oneledger.personal.monthly")
    session.resetToDefaultState(); session.clearTransactions()
    let vip = try await StoreCore.products(["me.oneledger.vip.monthly"]).first!
    XCTAssertEqual(vip["trialDays"] as? Int, 7)
  }

  // MARK: restore, second device, reinstall

  func testCurrentEntitlementsComeBackWithoutANewPurchase() async throws {
    let t = try await bought("me.oneledger.business.yearly")
    let owned = await StoreCore.entitlements()
    XCTAssertEqual(owned.map { $0["productId"] as? String }, ["me.oneledger.business.yearly"])
    let p = try payload(owned[0]["signedTransaction"] as! String)
    XCTAssertEqual(p["originalTransactionId"] as? String, t["transactionId"] as? String, "the original transaction, which carries the token")
    XCTAssertEqual((p["appAccountToken"] as? String)?.lowercased(), token.lowercased())
  }

  func testLatestFindsTheNewestTransactionForTheGroup() async throws {
    let v7 = await StoreCore.latest(Self.ids)
    XCTAssertNil(v7)
    _ = try await bought("me.oneledger.personal.weekly")
    let latest = await StoreCore.latest(Self.ids)
    XCTAssertEqual(latest?["productId"] as? String, "me.oneledger.personal.weekly")
  }

  // MARK: renewal, expiry, refund, billing retry, upgrade

  func testRenewalProducesANewTransactionWithTheSameOriginal() async throws {
    session.timeRate = .monthlyRenewalEveryThirtySeconds
    let first = try payload(try await bought("me.oneledger.vip.monthly")["signedTransaction"] as! String)
    try session.forceRenewalOfSubscription(productIdentifier: "me.oneledger.vip.monthly")
    try await Task.sleep(nanoseconds: 1_500_000_000)
    let all = session.allTransactions()
    XCTAssertGreaterThanOrEqual(all.count, 2)
    let renewed = await StoreCore.entitlements()
    let p = try payload(renewed.first!["signedTransaction"] as! String)
    XCTAssertEqual(p["originalTransactionId"] as? String, first["originalTransactionId"] as? String)
  }

  func testExpiryRemovesTheEntitlement() async throws {
    _ = try await bought("me.oneledger.vip.monthly")
    let owned = try await eventually { !(await StoreCore.entitlements().isEmpty) }
    XCTAssertTrue(owned)
    try session.expireSubscription(productIdentifier: "me.oneledger.vip.monthly")
    let ended = try await eventually { await StoreCore.entitlements().isEmpty }
    XCTAssertTrue(ended)
  }

  func testARefundIsRevokedAndReachesTheListener() async throws {
    let t = try await bought("me.oneledger.vip.monthly")
    let id = t["transactionId"] as! String
    let revoked = expectation(description: "the revoked transaction is handed over, which is what the app sends to the server")
    revoked.assertForOverFulfill = false
    let listener = StoreCore.listen { row in
      guard row["transactionId"] as? String == id, let p = try? self.payload(row["signedTransaction"] as! String), p["revocationDate"] != nil else { return }
      revoked.fulfill()
    }
    defer { listener.cancel() }
    try await Task.sleep(nanoseconds: 500_000_000)
    try session.refundTransaction(identifier: UInt(id)!)
    await fulfillment(of: [revoked], timeout: 15)
    var owned = await StoreCore.entitlements()
    for _ in 0..<20 where !owned.isEmpty {
      try await Task.sleep(nanoseconds: 500_000_000)
      owned = await StoreCore.entitlements()
    }
    XCTAssertTrue(owned.isEmpty, "a refunded purchase is not an entitlement")
  }

  func testAnInterruptedPurchaseCompletesLaterAndIsWaitingForTheApp() async throws {
    // The test store is still applying setUp's clean-up. A purchase made on top of it is sometimes
    // listed as owned although the store itself says it is interrupted (0 of 16 times after a pause).
    try await Task.sleep(nanoseconds: 1_500_000_000)
    session.interruptedPurchasesEnabled = true
    // Apple needs something from the person first (new terms, a payment problem).
    guard case .pending = try await StoreCore.purchase("me.oneledger.vip.monthly", accountToken: token) else { return XCTFail("an interrupted purchase must be reported as pending") }
    let before = await mine()
    XCTAssertTrue(before.isEmpty, "nothing is owned while the purchase is interrupted")
    let held = try XCTUnwrap(session.allTransactions().first)
    session.interruptedPurchasesEnabled = false
    try session.resolveIssueForTransaction(identifier: held.identifier)
    var waiting = await StoreCore.unfinished()
    for _ in 0..<20 where waiting.isEmpty {
      try await Task.sleep(nanoseconds: 500_000_000)
      waiting = await StoreCore.unfinished()
    }
    XCTAssertEqual(waiting.map { $0["productId"] as? String }, ["me.oneledger.vip.monthly"], "it is there to send to the server, with no new purchase")
  }

  func testUpgradeMarksTheOldTransactionAsUpgraded() async throws {
    let personal = try await bought("me.oneledger.personal.monthly")
    _ = try await bought("me.oneledger.vip.monthly")
    let all = await StoreCore.unfinished()
    let old = all.first { $0["transactionId"] as? String == personal["transactionId"] as? String }!
    XCTAssertEqual(try payload(old["signedTransaction"] as! String)["isUpgraded"] as? Bool, true)
    let v10 = await StoreCore.entitlements()
    XCTAssertEqual(v10.map { $0["productId"] as? String }, ["me.oneledger.vip.monthly"], "one active subscription in the group")
  }

  func testDowngradeKeepsTheCurrentPlanUntilRenewal() async throws {
    _ = try await bought("me.oneledger.vip.monthly")
    let t = try await bought("me.oneledger.personal.monthly")
    // StoreKit returns the subscription that is still running, not the one chosen.
    XCTAssertEqual(t["productId"] as? String, "me.oneledger.vip.monthly")
  }
}

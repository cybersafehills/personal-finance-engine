import ExpoModulesCore
import StoreKit

/// The bridge only: every rule is in StoreCore.
public class OneLedgerStoreModule: Module {
  private var updates: Task<Void, Never>?

  public func definition() -> ModuleDefinition {
    Name("OneLedgerStore")
    Events("onTransaction")

    OnStartObserving {
      self.updates?.cancel()
      self.updates = StoreCore.listen { [weak self] row in self?.sendEvent("onTransaction", row) }
    }
    OnStopObserving {
      self.updates?.cancel()
      self.updates = nil
    }
    OnDestroy { self.updates?.cancel() }

    AsyncFunction("products") { (ids: [String]) async throws -> [[String: Any]] in
      try await StoreCore.products(ids)
    }
    AsyncFunction("consumables") { (ids: [String]) async throws -> [[String: Any]] in
      try await StoreCore.consumables(ids)
    }
    AsyncFunction("purchase") { (id: String, accountToken: String) async throws -> [String: Any] in
      switch try await StoreCore.purchase(id, accountToken: accountToken) {
      case .purchased(let transaction): return ["status": "purchased", "transaction": transaction]
      case .pending: return ["status": "pending"]
      case .cancelled: return ["status": "cancelled"]
      }
    }
    AsyncFunction("unfinished") { () async -> [[String: Any]] in await StoreCore.unfinished() }
    AsyncFunction("entitlements") { () async -> [[String: Any]] in await StoreCore.entitlements() }
    AsyncFunction("latest") { (ids: [String]) async -> [String: Any]? in await StoreCore.latest(ids) }
    AsyncFunction("finish") { (id: String) async -> Bool in await StoreCore.finish(id) }
    // Asks for the Apple Account password if needed, so it runs only when someone taps Restore.
    AsyncFunction("sync") { () async throws in try await AppStore.sync() }
    AsyncFunction("manage") { @MainActor () async throws in
      guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first(where: { $0.activationState == .foregroundActive }) else {
        throw StoreCore.Failure(code: "no_window")
      }
      try await AppStore.showManageSubscriptions(in: scene)
    }
  }
}

import SwiftUI

// An empty app: StoreKit only answers inside a process that has a bundle identifier, so the
// tests run hosted by this. It sells nothing and is never shipped.
@main struct HostApp: App { var body: some Scene { WindowGroup { Text("OneLedger StoreKit test host") } } }

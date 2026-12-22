import ExpoModulesCore
import WidgetKit

/// The one small file shared with the Left to spend widget (plugins/ios-budget-widget.cjs).
/// iOS encrypts it whenever the phone is locked, and it is never backed up.
public class OneLedgerWidgetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OneLedgerWidget")

    /// False in a build without the widget, which has no shared folder.
    Function("available") { () -> Bool in Self.file != nil }

    Function("read") { () -> String? in
      guard let file = Self.file else { return nil }
      return try? String(contentsOf: file, encoding: .utf8)
    }

    Function("write") { (json: String) throws in
      guard var file = Self.file else { return }
      try Data(json.utf8).write(to: file, options: [.atomic, .completeFileProtection])
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try? file.setResourceValues(values)
      Self.reload()
    }

    Function("clear") { () throws in
      guard let file = Self.file, FileManager.default.fileExists(atPath: file.path) else { return }
      try FileManager.default.removeItem(at: file)
      Self.reload()
    }
  }

  private static var file: URL? {
    guard let app = Bundle.main.bundleIdentifier else { return nil }
    return FileManager.default
      .containerURL(forSecurityApplicationGroupIdentifier: "group.\(app)")?
      .appendingPathComponent("left-to-spend.json")
  }

  private static func reload() {
    WidgetCenter.shared.reloadTimelines(ofKind: "OneLedger.LeftToSpend")
  }
}

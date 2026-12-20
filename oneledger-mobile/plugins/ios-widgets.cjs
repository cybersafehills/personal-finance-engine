const { ACTIONS, CONTROLS: main } = require('./ios-native-actions.cjs');

function widgets() {
  return `import AppIntents
import SwiftUI
import WidgetKit

enum LedgerAction: String, AppEnum, CaseIterable {
${ACTIONS.map(([id, key]) => `    case action${id} = "${key}"`).join('\n')}
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "OneLedger action"
    static var caseDisplayRepresentations: [Self: DisplayRepresentation] = [
${ACTIONS.map(([id,,title]) => `        .action${id}: "${title}",`).join('\n')}
    ]
    var title: LocalizedStringKey {
        switch self {
${ACTIONS.map(([id,,title]) => `        case .action${id}: return "${title}"`).join('\n')}
        }
    }
    var icon: String {
        switch self {
${ACTIONS.map(([id,,,,icon]) => `        case .action${id}: return "${icon}"`).join('\n')}
        }
    }
    var link: URL { URL(string: "oneledger://actions/\\(rawValue)")! }
}

struct ChooseAction: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Choose an action"
    @Parameter(title: "Primary action", default: .actionSendMoney)
    var primary: LedgerAction
}

struct Entry: TimelineEntry {
    let date = Date()
    let action: LedgerAction
}
struct Provider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(action: .actionSendMoney) }
    func snapshot(for configuration: ChooseAction, in context: Context) async -> Entry {
        Entry(action: configuration.primary)
    }
    func timeline(for configuration: ChooseAction, in context: Context) async -> Timeline<Entry> {
        Timeline(entries: [Entry(action: configuration.primary)], policy: .never)
    }
}

struct ActionView: View {
    @Environment(\\.widgetFamily) private var family
    let action: LedgerAction
    var body: some View {
        Group {
            switch family {
            case .accessoryCircular:
                Image(systemName: action.icon).accessibilityLabel(Text(action.title))
            case .accessoryRectangular, .accessoryInline:
                Label { Text(action.title) } icon: { Image(systemName: action.icon) }
            default:
                VStack(alignment: .leading, spacing: 8) {
                    Text("OneLedger").font(.caption.bold()).foregroundStyle(.secondary)
                    if family == .systemSmall {
                        Image(systemName: action.icon).font(.title).widgetAccentable().accessibilityHidden(true)
                        Text(action.title).font(.headline).minimumScaleFactor(0.75)
                    } else {
                        let choices: [LedgerAction] = [
                            .actionSendMoney, .actionScan, .actionServices, .actionRecordExpense,
                            .actionRequestMoney, .actionRecordIncome, .actionWallets, .actionBills
                        ]
                        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 4) {
                            ForEach(([action] + choices.filter { $0 != action }).prefix(family == .systemLarge ? 8 : 4), id: \\.self) { item in
                                Link(destination: item.link) {
                                    Label { Text(item.title).lineLimit(2).minimumScaleFactor(0.75) }
                                    icon: { Image(systemName: item.icon).widgetAccentable() }
                                    .font(.subheadline.bold()).frame(maxWidth: .infinity, minHeight: 44)
                                    .background(.green.opacity(0.13), in: RoundedRectangle(cornerRadius: 12))
                                }
                                .accessibilityLabel(Text(item.title))
                            }
                        }
                    }
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .widgetURL(action.link)
        .containerBackground(for: .widget) { Color.green.opacity(0.06) }
    }
}
struct QuickActions: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "OneLedger.QuickActions", intent: ChooseAction.self, provider: Provider()) {
            ActionView(action: $0.action)
        }
        .configurationDisplayName("OneLedger actions")
        .description("Open a protected workflow. Account information stays inside OneLedger.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryInline, .accessoryRectangular])
    }
}

${main.map(([id,key,title,,icon]) => `@available(iOSApplicationExtension 18.0, *)
struct ${id}Control: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "OneLedger.control.${key}") {
            ControlWidgetButton(action: OpenOneLedgerControlIntent(target: .action${id})) {
                Label("${title}", systemImage: "${icon}")
            }
        }
        .displayName("${title}")
        .description("Open OneLedger to review this action.")
    }
}`).join('\n')}

@main
struct OneLedgerWidgets: WidgetBundle {
    var body: some Widget {
        QuickActions()
        if #available(iOSApplicationExtension 18.0, *) {
${main.map(([id]) => `            ${id}Control()`).join('\n')}
        }
    }
}
`;
}

module.exports = { widgets, main };

function iconDelegate(source) {
  const marker = '  // OneLedger icon actions';
  if (source.includes(marker)) return source;
  const header = /class AppDelegate:\s*ExpoAppDelegate[^\n{]*\{/;
  if (!header.test(source) || source.includes('performActionFor shortcutItem:')) {
    throw new Error('Check Expo AppDelegate before installing OneLedger icon actions');
  }
  return source.replace(header, match => `${match}
${marker}
  public override func application(
    _ application: UIApplication,
    performActionFor shortcutItem: UIApplicationShortcutItem,
    completionHandler: @escaping (Bool) -> Void
  ) {
    let allowed = [${main.map(([, key]) => `"${key}"`).join(', ')}]
    guard allowed.contains(shortcutItem.type),
          let url = URL(string: "oneledger://actions/\\(shortcutItem.type)") else {
      super.application(application, performActionFor: shortcutItem, completionHandler: completionHandler)
      return
    }
    application.open(url, options: [:], completionHandler: completionHandler)
  }
`);
}
module.exports.iconDelegate = iconDelegate;

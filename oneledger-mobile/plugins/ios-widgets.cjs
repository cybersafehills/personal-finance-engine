const { ACTIONS, CONTROLS: main } = require('./ios-native-actions.cjs');
const { symbolName } = require('./ios-icons.cjs');

/** Shared with the Left to spend widget (ios-budget-widget.cjs). */
const PALETTE = `/// OneLedger's black, white and lime. iOS recolours tinted and clear widgets and keeps only
/// opacity, so there the buttons turn translucent; solid ones would hide their icons.
struct Palette {
    let dark: Bool
    let fullColor: Bool
    static let ink = Color(red: 17 / 255, green: 17 / 255, blue: 17 / 255)
    static let lime = Color(red: 190 / 255, green: 215 / 255, blue: 66 / 255)
    static let olive = Color(red: 56 / 255, green: 71 / 255, blue: 23 / 255)

    var background: Color { dark ? Self.ink : .white }
    var text: Color { !fullColor ? .primary : dark ? .white : Self.ink }
    var muted: Color { !fullColor ? .secondary : dark ? Color(red: 185 / 255, green: 188 / 255, blue: 196 / 255) : Color(red: 85 / 255, green: 86 / 255, blue: 92 / 255) }
    var ring: Color { dark ? Color(red: 36 / 255, green: 38 / 255, blue: 31 / 255) : Color(red: 238 / 255, green: 243 / 255, blue: 214 / 255) }
    var main: Color { fullColor ? Self.lime : .primary.opacity(0.28) }
    var onMain: Color { fullColor ? Self.ink : .primary }
    var tile: Color { !fullColor ? .primary.opacity(0.14) : dark ? Color(red: 38 / 255, green: 39 / 255, blue: 42 / 255) : Color(red: 240 / 255, green: 241 / 255, blue: 236 / 255) }
    var tileIcon: Color { !fullColor ? .primary : dark ? Self.lime : Self.olive }
    var second: Color { !fullColor ? .primary.opacity(0.14) : dark ? Color(red: 51 / 255, green: 53 / 255, blue: 47 / 255) : Self.ink }
    var onSecond: Color { fullColor ? Self.lime : .primary }
}
`;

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
    var shortTitle: LocalizedStringKey {
        switch self {
${ACTIONS.map(([id,,,,,,short]) => `        case .action${id}: return "${short}"`).join('\n')}
        }
    }
    /// A custom symbol in this extension's asset catalog, drawn from the app's own icon.
    var icon: String {
        switch self {
${ACTIONS.map(([id,,,,,icon]) => `        case .action${id}: return "${symbolName(icon)}"`).join('\n')}
        }
    }
    var link: URL { URL(string: "oneledger://actions/\\(rawValue)")! }
}

struct ChooseAction: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Choose an action"
    @Parameter(title: "Primary action", default: .actionSendMoney)
    var primary: LedgerAction
    @Parameter(title: "Second action", default: .actionServices)
    var secondary: LedgerAction
}

struct Entry: TimelineEntry {
    let date = Date()
    /// The two chosen actions, then the usual ones, without repeats.
    let actions: [LedgerAction]
    init(primary: LedgerAction = .actionSendMoney, secondary: LedgerAction = .actionServices) {
        let usual: [LedgerAction] = [
            .actionSendMoney, .actionServices, .actionScan, .actionRecordExpense,
            .actionRequestMoney, .actionRecordIncome, .actionAirtime, .actionWallets, .actionBills
        ]
        var unique: [LedgerAction] = []
        for action in [primary, secondary] + usual where !unique.contains(action) { unique.append(action) }
        actions = unique
    }
}
struct Provider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry() }
    func snapshot(for configuration: ChooseAction, in context: Context) async -> Entry {
        Entry(primary: configuration.primary, secondary: configuration.secondary)
    }
    func timeline(for configuration: ChooseAction, in context: Context) async -> Timeline<Entry> {
        Timeline(entries: [Entry(primary: configuration.primary, secondary: configuration.secondary)], policy: .never)
    }
}

${PALETTE}
/// Links do not work in the small size, so its two halves are buttons that open the app
/// through the same protected intents as Shortcuts and Siri.
struct ActionButton<Content: View>: View {
    let action: LedgerAction
    @ViewBuilder let content: () -> Content
    var body: some View {
        button.buttonStyle(.plain).accessibilityLabel(Text(action.title))
    }
    @ViewBuilder private var button: some View {
        switch action {
${ACTIONS.map(([id]) => `        case .action${id}: Button(intent: OneLedger${id}Intent(), label: content)`).join('\n')}
        }
    }
}

struct SmallView: View {
    let actions: [LedgerAction]
    let palette: Palette
    var body: some View {
        VStack(spacing: 4) {
            ActionButton(action: actions[0]) {
                HStack(spacing: 6) {
                    circle(actions[0], fill: palette.main, icon: palette.onMain)
                    name(actions[0], alignment: .leading)
                }.contentShape(Rectangle())
            }
            ActionButton(action: actions[1]) {
                HStack(spacing: 6) {
                    name(actions[1], alignment: .trailing)
                    circle(actions[1], fill: palette.second, icon: palette.onSecond)
                }.contentShape(Rectangle())
            }
        }
        .padding(12)
    }
    private func circle(_ action: LedgerAction, fill: Color, icon: Color) -> some View {
        Circle().fill(fill)
            .overlay { Image(action.icon).font(.system(size: 26)).foregroundStyle(icon).widgetAccentable() }
            .aspectRatio(1, contentMode: .fit)
    }
    private func name(_ action: LedgerAction, alignment: Alignment) -> some View {
        Text(action.shortTitle)
            .font(.system(size: 16, weight: .semibold)).foregroundStyle(palette.text)
            .lineLimit(2).minimumScaleFactor(0.6)
            .multilineTextAlignment(alignment == .leading ? .leading : .trailing)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: alignment)
    }
}

/// Two columns of equal tiles that fill the medium and large sizes.
struct TilesView: View {
    let actions: [LedgerAction]
    let palette: Palette
    var body: some View {
        VStack(spacing: 8) {
            ForEach(Array(stride(from: 0, to: actions.count, by: 2)), id: \\.self) { row in
                HStack(spacing: 8) {
                    tile(actions[row], isMain: row == 0)
                    tile(actions[row + 1], isMain: false)
                }
            }
        }
        .padding(12)
    }
    private func tile(_ action: LedgerAction, isMain: Bool) -> some View {
        Link(destination: action.link) {
            HStack(spacing: 10) {
                Image(action.icon).font(.system(size: 20))
                    .foregroundStyle(isMain ? palette.onMain : palette.tileIcon)
                    .frame(width: 24).widgetAccentable()
                Text(action.title).font(.subheadline.weight(.semibold))
                    .foregroundStyle(isMain ? palette.onMain : palette.text)
                    .lineLimit(2).minimumScaleFactor(0.75).multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(isMain ? palette.main : palette.tile, in: RoundedRectangle(cornerRadius: 15))
        }
        .accessibilityLabel(Text(action.title))
    }
}

struct ActionView: View {
    @Environment(\\.widgetFamily) private var family
    @Environment(\\.colorScheme) private var scheme
    @Environment(\\.widgetRenderingMode) private var mode
    let actions: [LedgerAction]
    private var palette: Palette { Palette(dark: scheme == .dark, fullColor: mode == .fullColor) }
    var body: some View {
        Group {
            switch family {
            case .accessoryCircular:
                Image(actions[0].icon).font(.title2).accessibilityLabel(Text(actions[0].title))
            case .accessoryRectangular, .accessoryInline:
                Label { Text(actions[0].title) } icon: { Image(actions[0].icon) }
            case .systemSmall:
                SmallView(actions: actions, palette: palette)
            default:
                TilesView(actions: Array(actions.prefix(family == .systemLarge ? 8 : 4)), palette: palette)
            }
        }
        .widgetURL(actions[0].link)
        .containerBackground(for: .widget) {
            ZStack {
                palette.background
                if family == .systemSmall { rings }
            }
        }
    }
    /// Two quarter rings, after the O in the OneLedger logo, behind the empty corners.
    private var rings: some View {
        GeometryReader { space in
            ForEach([CGPoint(x: space.size.width, y: 0), CGPoint(x: 0, y: space.size.height)], id: \\.x) { corner in
                Circle().stroke(palette.ring, lineWidth: 20).frame(width: 112, height: 112).position(corner)
            }
        }
    }
}
struct QuickActions: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "OneLedger.QuickActions", intent: ChooseAction.self, provider: Provider()) {
            ActionView(actions: $0.actions)
        }
        .configurationDisplayName("OneLedger actions")
        .description("Open a protected workflow. Account information stays inside OneLedger.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryInline, .accessoryRectangular])
        .contentMarginsDisabled()
    }
}

${main.map(([id,key,title,,,icon]) => `@available(iOSApplicationExtension 18.0, *)
struct ${id}Control: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "OneLedger.control.${key}") {
            ControlWidgetButton(action: OpenOneLedgerControlIntent(target: .action${id})) {
                Label("${title}", image: "${symbolName(icon)}")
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

module.exports = { widgets, main, PALETTE };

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

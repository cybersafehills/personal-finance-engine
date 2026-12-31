const { test } = require('node:test');
const assert = require('node:assert/strict');
const { shortcutsXml, stringsXml, FRENCH } = require('../with-native-actions.cjs');
const { XML } = require('expo/config-plugins');
test('Android shortcuts encode only navigation, not a payment operation', async () => {
  const xml = await XML.parseXMLAsync(shortcutsXml('me.oneledger.app'));
  const shortcuts = xml.shortcuts.shortcut;
  assert.equal(shortcuts.length, 4);
  assert.equal(new Set(shortcuts.map(s => s.$['android:shortcutId'])).size, 4);
  for (const s of shortcuts) {
    assert.equal(s.intent[0].$['android:targetPackage'], 'me.oneledger.app');
    assert.match(s.intent[0].$['android:data'], /^oneledger:\/\/actions\/[a-z-]+$/);
    assert.equal(s.intent[0].$['android:action'], 'android.intent.action.VIEW');
  }
  const strings = await XML.parseXMLAsync(stringsXml());
  assert.equal(strings.resources.string.length, shortcuts.length);
  assert.deepEqual(Object.keys(FRENCH).sort(), shortcuts.map(s => s.$['android:shortcutId']).sort());
  assert.match(stringsXml(FRENCH), />Payer</);
  assert.throws(() => shortcutsXml('bad" android:data="evil'));
});

test('iOS intents expose only fixed protected navigation and require an unlocked device', () => {
  const { swiftSource, ACTIONS } = require('../ios-native-actions.cjs');
  const source = swiftSource();
  assert.equal(ACTIONS.length, 16);
  assert.equal((source.match(/struct OneLedger\w+Intent: AppIntent/g) ?? []).length, ACTIONS.length);
  assert.equal((source.match(/AppShortcut\(intent:/g) ?? []).length, 10);
  assert.equal((source.match(/requiresLocalDeviceAuthentication/g) ?? []).length, ACTIONS.length + 1);
  assert.equal((source.match(/\.foreground\(\.immediate\)/g) ?? []).length, ACTIONS.length);
  assert.equal((source.match(/\\\(\.applicationName\)/g) ?? []).length, 10);
  assert.equal((source.match(/@Parameter\(/g) ?? []).length, 1);
  assert.match(source, /var target: OneLedgerControlDestination/);
  assert.doesNotMatch(source, /UserDefaults|balance|amount|https?:|tel:/);
  for (const [, action] of ACTIONS) assert.ok(source.includes(`openLedgerAction("${action}")`));
});

test('unverified iOS integration stays off unless explicitly selected in native build config', () => {
  const plugin = require('../with-native-actions.cjs');
  const baseline = plugin({ name: 'OneLedger', slug: 'oneledger' });
  assert.equal(baseline.mods?.ios, undefined);
  const enabled = plugin({ name: 'OneLedger', slug: 'oneledger' }, { iosAppIntents: true });
  assert.equal(typeof enabled.mods.ios.xcodeproj, 'function');
});

test('every user-visible iOS action string has French', () => {
  const { swiftSource } = require('../ios-native-actions.cjs');
  const { widgets, main } = require('../ios-widgets.cjs');
  const { FR, localizable, appShortcuts, quickActionsFr } = require('../ios-actions-strings.cjs');
  const swift = swiftSource() + widgets();
  const patterns = [
    /LocalizedStringResource = "([^"]+)"/g, /IntentDescription\("([^"]+)"\)/g, /DisplayRepresentation = "([^"]+)"/g,
    /^\s+\.action\w+: "([^"]+)",$/gm, /@Parameter\(title: "([^"]+)"/g, /shortTitle: "([^"]+)"/g,
    /Label\("([^"]+)", image/g, /\.(?:displayName|description|configurationDisplayName)\("([^"]+)"\)/g,
    /case \.action\w+: return "([^"]+)"$/gm,
  ];
  const shown = new Set(patterns.flatMap(re => [...swift.matchAll(re)].map(m => m[1])));
  const icons = new Set(require('../ios-native-actions.cjs').ACTIONS.map(a => `ledger.${a[5]}`));
  const missing = [...shown].filter(s => !icons.has(s) && !FR[s]);
  assert.deepEqual(missing, []);
  assert.ok(shown.size > 25);
  const catalog = JSON.parse(localizable());
  assert.equal(catalog.sourceLanguage, 'en');
  for (const entry of Object.values(catalog.strings)) assert.ok(entry.localizations.fr.stringUnit.value);
  assert.deepEqual(Object.keys(quickActionsFr()), main.map(a => a[2]));
  const lines = appShortcuts().trim().split('\n');
  assert.equal(lines.length, require('../ios-native-actions.cjs').ACTIONS.length);
  for (const line of lines) assert.match(line, /^"[^"]+ \$\{applicationName\}" = "[^"]+ \$\{applicationName\}";$/);
});

test('widgets, controls and the icon menu use the app icons, and every one exists', () => {
  const { ACTIONS } = require('../ios-native-actions.cjs');
  const { widgets, main } = require('../ios-widgets.cjs');
  const { OUTLINES, symbolSvg, menuSvg, menuName } = require('../ios-icons.cjs');
  const source = widgets();
  assert.doesNotMatch(source, /systemImage|systemName/);
  assert.equal(new Set(ACTIONS.map(a => a[5])).size, ACTIONS.length);
  for (const [, , , , , icon] of ACTIONS) {
    assert.ok(OUTLINES[icon], icon);
    const svg = symbolSvg(icon);
    for (const id of ['Ultralight-S', 'Regular-S', 'Black-S', 'left-margin-Regular-S', 'right-margin-Regular-S', 'Baseline-S', 'Capline-S']) {
      assert.equal(svg.split(`id="${id}"`).length, 2, id);
    }
    assert.doesNotMatch(svg + menuSvg(icon), /NaN|undefined|<path[^>]*stroke/);
  }
  for (const [, , title, , , icon] of main) assert.ok(source.includes(`Label("${title}", image: "ledger.${icon}")`));
  const plugin = require('../with-native-actions.cjs');
  assert.equal(typeof plugin, 'function');
  assert.equal(menuName('send'), 'LedgerMenu-send');
});

test('the small widget pairs two different actions, Send and USSD by default', () => {
  const { ACTIONS } = require('../ios-native-actions.cjs');
  const source = require('../ios-widgets.cjs').widgets();
  assert.match(source, /title: "Primary action", default: \.actionSendMoney/);
  assert.match(source, /title: "Second action", default: \.actionServices/);
  assert.match(source, /where !unique\.contains\(action\)/);
  for (const [id] of ACTIONS) assert.ok(source.includes(`case .action${id}: Button(intent: OneLedger${id}Intent(), label: content)`));
});

test('Left to spend is a separate extension that iOS hides while the phone is locked', () => {
  const { budgetWidget, BUDGET_FR, entitlements, entitlementsPlist, appGroup } = require('../ios-budget-widget.cjs');
  const { widgets, PALETTE } = require('../ios-widgets.cjs');
  const { catalog } = require('../ios-actions-strings.cjs');
  const bundle = 'me.oneledger.app';
  const source = budgetWidget(bundle);
  assert.equal(entitlements(bundle)['com.apple.developer.default-data-protection'], 'NSFileProtectionComplete');
  assert.deepEqual(entitlements(bundle)['com.apple.security.application-groups'], [appGroup(bundle)]);
  assert.match(entitlementsPlist(bundle), /<string>NSFileProtectionComplete<\/string>/);
  assert.ok(source.includes(`"${appGroup(bundle)}"`));
  // It only draws what the app wrote, and iOS shows the amount-free placeholder while locked.
  assert.doesNotMatch(source, /URLSession|UserDefaults|https?:/);
  assert.match(source, /func placeholder\(in context: Context\) -> BudgetEntry \{ BudgetEntry\(date: \.now, stage: \.locked\) \}/);
  // The action widgets still cannot reach the figures.
  assert.doesNotMatch(widgets(), /appGroup|containerURL|left-to-spend/);
  assert.ok(source.includes(PALETTE) && widgets().includes(PALETTE));
  const shown = [...source.matchAll(/(?:Text|title|displayName|configurationDisplayName|description|localized:)\(?\s?(?:f\.over \? |row\.over \? )?"([^"\\]+)"/g)].map(m => m[1]);
  assert.ok(shown.length > 12);
  assert.deepEqual(shown.filter(text => !BUDGET_FR[text]), []);
  for (const entry of Object.values(JSON.parse(catalog(Object.entries(BUDGET_FR))).strings)) assert.ok(entry.localizations.fr.stringUnit.value);
  for (const [en, fr] of Object.entries(BUDGET_FR)) assert.equal((en.match(/%(?:@|lld)/g) ?? []).join(), (fr.match(/%(?:@|lld)/g) ?? []).join(), en);
});

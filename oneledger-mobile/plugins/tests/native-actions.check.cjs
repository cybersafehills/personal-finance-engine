const { test } = require('node:test');
const assert = require('node:assert/strict');
const { shortcutsXml, stringsXml } = require('../with-native-actions.cjs');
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
  assert.throws(() => shortcutsXml('bad" android:data="evil'));
});

test('iOS intents expose only fixed protected navigation and require an unlocked device', () => {
  const { swiftSource, ACTIONS } = require('../ios-native-actions.cjs');
  const source = swiftSource();
  assert.equal(ACTIONS.length, 15);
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

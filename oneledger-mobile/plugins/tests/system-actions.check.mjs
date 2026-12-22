// Runs on plain Node (22.15 or newer), no Expo installation required. Covers source generation, not iOS execution.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { ACTIONS, swiftSource } from '../ios-native-actions.cjs';
import { widgets, main, iconDelegate } from '../ios-widgets.cjs';

// The app's own files import each other without ".ts", which Metro and TypeScript accept and Node does not.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (error.code !== 'ERR_MODULE_NOT_FOUND' || !specifier.startsWith('.')) throw error;
      return next(`${specifier}.ts`, context);
    }
  },
});
const {
  NATIVE_ACTIONS, canDispatchAction, clearNativeActions, nativeActionPath, receiveNativeAction, takePendingNativeAction,
} = await import('../../src/features/native-actions/routes.ts');

beforeEach(clearNativeActions);
test('every native identifier resolves to one fixed destination', () => {
  // "express" (open Pay, App Experience) is a link-only action with no intent.
  assert.deepEqual(ACTIONS.map(([, key]) => key).sort(), Object.keys(NATIVE_ACTIONS).filter(key => key !== 'express').sort());
  for (const [name, key] of ACTIONS) {
    assert.equal(nativeActionPath('oneledger://actions/' + key), NATIVE_ACTIONS[key]);
    assert.equal(nativeActionPath('/actions/' + key), NATIVE_ACTIONS[key]);
    assert.ok(widgets().includes('case action' + name + ' = "' + key + '"'));
  }
  assert.equal(NATIVE_ACTIONS['record-income'], '/add-transaction?entry=income');
  assert.equal(NATIVE_ACTIONS['record-expense'], '/add-transaction');
});
test('P0 controls, icon items and automatic shortcuts agree', () => {
  const source = swiftSource();
  assert.equal(source.match(/AppShortcut\(intent:/g).length, 10);
  assert.equal(source.match(/requiresLocalDeviceAuthentication/g).length, ACTIONS.length + 1);
  assert.match(source, /struct OpenOneLedgerControlIntent: OpenIntent/);
  assert.deepEqual(main.map(([, key]) => key), ['send-money','scan','services','record-expense']);
  const delegate = iconDelegate('class AppDelegate: ExpoAppDelegate {\n}');
  assert.equal(iconDelegate(delegate), delegate);
  assert.throws(() => iconDelegate('class Unknown {}'));
  for (const [id, key] of main) {
    assert.ok(source.includes('AppShortcut(intent: OneLedger' + id + 'Intent()'));
    assert.ok(widgets().includes('ControlWidgetButton(action: OpenOneLedgerControlIntent(target: .action' + id + '))'));
    assert.ok(source.includes('case action' + id + ' = "' + key + '"'));
    assert.ok(delegate.includes('"' + key + '"'));
  }
  assert.doesNotMatch(source + widgets(), /UserDefaults|URLSession|tel:|amount|recipient|balance|success/i);
  assert.doesNotMatch(source.replace(/#if !OL_EXTENSION[^]*?#endif/g, '').replace(/#if OL_EXTENSION[^]*?#endif/g, ''), /UIApplication|UIKit/);
});
test('invalid inputs never dispatch', () => {
  for (const url of ['https://actions/scan','oneledger://actions/pay?amount=3','oneledger://actions/scan#x',
    '/actions/%73can','/actions/../actions/pay','/actions/%2e%2e/actions/pay','/actions/constructor',
    'oneledger://foo:bar@actions/pay','/actions/toString','/actions/__proto__','/actions/' + 'x'.repeat(2049)]) {
    assert.equal(receiveNativeAction(url), '/', url);
    assert.equal(takePendingNativeAction(), null);
  }
});
test('latest wins, same action debounces and stale or switched sessions drop work', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 100 });
  receiveNativeAction('/actions/pay');
  receiveNativeAction('/actions/scan');
  assert.equal(takePendingNativeAction(), '/scan');
  receiveNativeAction('/actions/scan');
  assert.equal(takePendingNativeAction(), null);
  t.mock.timers.tick(2000);
  receiveNativeAction('/actions/scan');
  assert.equal(takePendingNativeAction(), '/scan');
  receiveNativeAction('/actions/bills');
  t.mock.timers.tick(120000);
  assert.equal(takePendingNativeAction(), null);
  receiveNativeAction('/actions/send-money');
  clearNativeActions();
  assert.equal(takePendingNativeAction(), null);
});
test('existing pairing and detail links retain only allowed fields', () => {
  const code = 'olp_abcdefghijklmnopqrst';
  assert.equal(nativeActionPath('oneledger://pair?c=' + code), '/pair?c=' + code);
  assert.equal(nativeActionPath('oneledger://pair?c=' + code + '&next=evil'), '/');
  const path = '/request/11111111-1111-1111-1111-111111111111';
  assert.equal(nativeActionPath('oneledger://' + path + '?destination=evil'), path);
  assert.equal(nativeActionPath('oneledger://pay-new?amount=99'), '/pay-new');
});
test('default build retains baseline and opt-in matches extension identifier', async () => {
  const config = JSON.parse(readFileSync(new URL('../../app.json', import.meta.url))).expo;
  // Expo loads app.config.ts as CommonJS, where require exists; Node loads it here as a module.
  globalThis.require = createRequire(new URL('../../app.config.ts', import.meta.url));
  const { default: configure } = await import('../../app.config.ts');
  delete process.env.ONELEDGER_IOS_ACTIONS;
  assert.deepEqual(configure({ config }).plugins, config.plugins);
  process.env.ONELEDGER_IOS_ACTIONS = '1';
  const result = configure({ config });
  assert.equal(result.extra.eas.build.experimental.ios.appExtensions[0].bundleIdentifier, config.ios.bundleIdentifier + '.actions');
  const [actions, budget] = result.extra.eas.build.experimental.ios.appExtensions;
  assert.equal(actions.entitlements, undefined);
  assert.equal(budget.bundleIdentifier, config.ios.bundleIdentifier + '.budget');
  assert.deepEqual(budget.entitlements['com.apple.security.application-groups'], ['group.' + config.ios.bundleIdentifier]);
  assert.equal(result.plugins.filter(p => Array.isArray(p) && p[1]?.iosWidgets).length, 1);
  // EAS signs what is declared here; the Xcode targets come from actions-target.rb. They must be the same.
  const installer = readFileSync(new URL('../actions-target.rb', import.meta.url), 'utf8');
  const built = [...installer.matchAll(/  name = '(\w+)'[^]*?"#\{identifier\}(\.\w+)"/g)].map(m => [m[1], config.ios.bundleIdentifier + m[2]]);
  assert.deepEqual(built, [actions, budget].map(e => [e.targetName, e.bundleIdentifier]));
  const { build } = JSON.parse(readFileSync(new URL('../../eas.json', import.meta.url)));
  assert.equal(build.production.ios.env.ONELEDGER_IOS_ACTIONS, '1');
});
test('only foreground, authenticated, scoped and unobscured workflows can dispatch', () => {
  const valid = { foreground: true, ready: true, expiresAt: Date.now()/1000 + 60,
    mfaRequired: false, setupPending: false, locked: false, obscured: false, hasScope: true };
  assert.equal(canDispatchAction(valid), true);
  for (const [key, value] of Object.entries(valid)) {
    if (typeof value === 'boolean') assert.equal(canDispatchAction({ ...valid, [key]: !value }), false, key);
  }
  for (const expiresAt of [undefined, NaN, Infinity, 0, Date.now()/1000]) {
    assert.equal(canDispatchAction({ ...valid, expiresAt }), false);
  }
});

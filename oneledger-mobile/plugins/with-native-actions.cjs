const { withPodfile, withInfoPlist, withAppDelegate, withAndroidManifest, withDangerousMod, withXcodeProject, withEntitlementsPlist, IOSConfig } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

const ACTIONS = [
  ['pay', 'Pay', 'Open OneLedger Pay'],
  ['request-money', 'Request money', 'Create a payment request'],
  ['wallets', 'Wallets', 'Open your wallets'],
  ['record-expense', 'Record expense', 'Record an expense'],
];

function shortcutsXml(packageName) {
  if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(packageName)) throw new Error('Invalid Android package');
  return `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
${ACTIONS.map(([id]) => `  <shortcut android:shortcutId="${id}" android:enabled="true" android:icon="@mipmap/ic_launcher" android:shortcutShortLabel="@string/ol_action_${id.replaceAll('-', '_')}">
    <intent android:action="android.intent.action.VIEW" android:targetPackage="${packageName}" android:targetClass="${packageName}.MainActivity" android:data="oneledger://actions/${id}" />
  </shortcut>`).join('\n')}
</shortcuts>\n`;
}
// The long-press menu's names on a phone set to French.
const FRENCH = Object.fromEntries(ACTIONS.map(([id, label]) => [id, require('./ios-actions-strings.cjs').FR[label]]));
function stringsXml(names = {}) {
  return `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${ACTIONS.map(([id, english]) => [id, names[id] ?? english]).map(([id, label]) => `  <string name="ol_action_${id.replaceAll('-', '_')}">${label}</string>`).join('\n')}\n</resources>\n`;
}
function withNativeActions(config, { iosAppIntents = false, iosWidgets = false } = {}) {
  // Remains opt-in until a full Xcode build, intent metadata extraction and
  // physical-device authentication/handoff verification have passed.
  if (iosAppIntents === true) {
    config = withXcodeProject(config, async mod => {
      const projectName = mod.modRequest.projectName;
      if (!projectName) throw new Error('iOS project name missing for App Intents');
      const filename = 'OneLedgerAppIntents.swift';
      await fs.writeFile(path.join(mod.modRequest.platformProjectRoot, projectName, filename), require('./ios-native-actions.cjs').swiftSource());
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath: `${projectName}/${filename}`, groupName: projectName, project: mod.modResults });
      // French for the intent titles and the Siri and Shortcuts phrases (ios-actions-strings.cjs).
      const strings = require('./ios-actions-strings.cjs');
      // The icon menu's French is in app.config.ts `locales`: a second InfoPlist file here would clash with it.
      const catalogs = { 'Localizable.xcstrings': strings.localizable() };
      // Phrases: a classic .strings file; actions-target.rb adds it to the app as a localised group.
      await fs.mkdir(path.join(mod.modRequest.platformProjectRoot, projectName, 'fr.lproj'), { recursive: true });
      await fs.writeFile(path.join(mod.modRequest.platformProjectRoot, projectName, 'fr.lproj', 'AppShortcuts.strings'), strings.appShortcuts());
      for (const [name, contents] of Object.entries(catalogs)) {
        await fs.writeFile(path.join(mod.modRequest.platformProjectRoot, projectName, name), contents);
        if (!mod.modResults.hasFile(`${projectName}/${name}`)) {
          IOSConfig.XcodeUtils.addResourceFileToGroup({ filepath: `${projectName}/${name}`, groupName: projectName, project: mod.modResults, isBuildFile: true });
        }
      }
      if (!mod.modResults.pbxProjectSection()[mod.modResults.getFirstProject().uuid].knownRegions.includes('fr')) mod.modResults.addKnownRegion('fr');
      return mod;
    });
  }
  if (iosWidgets) {
    if (!iosAppIntents) throw new Error('Widgets require host intents');
    const { main, widgets, iconDelegate } = require('./ios-widgets.cjs');
    const { menuName, writeMenuImages, writeSymbols } = require('./ios-icons.cjs');
    config = withInfoPlist(config, mod => {
      mod.modResults.UIApplicationShortcutItems = main.map(([, key, title, , , icon]) => ({
        UIApplicationShortcutItemType: key,
        UIApplicationShortcutItemTitle: title,
        UIApplicationShortcutItemIconFile: menuName(icon),
      }));
      return mod;
    });
    config = withAppDelegate(config, mod => {
      mod.modResults.contents = iconDelegate(mod.modResults.contents);
      return mod;
    });
    const budget = require('./ios-budget-widget.cjs');
    // The folder the app shares with the Left to spend widget.
    config = withEntitlementsPlist(config, mod => {
      const key = 'com.apple.security.application-groups';
      mod.modResults[key] = [...new Set([...(mod.modResults[key] ?? []), budget.appGroup(mod.ios.bundleIdentifier)])];
      return mod;
    });
    config = withPodfile(config, async mod => {
      const { platformProjectRoot: root, projectName } = mod.modRequest;
      const bundle = mod.ios?.bundleIdentifier;
      if (!projectName || !/^[A-Za-z0-9_-]+$/.test(projectName) ||
          !bundle || !/^[A-Za-z0-9.-]+$/.test(bundle)) throw new Error('Invalid OneLedger target');
      const dir = path.join(root, 'OneLedgerActions');
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, 'Actions.swift'), widgets());
      await fs.writeFile(path.join(dir, 'Localizable.xcstrings'), require('./ios-actions-strings.cjs').localizable());
      await writeSymbols(path.join(dir, 'Assets.xcassets'), require('./ios-native-actions.cjs').ACTIONS.map(a => a[5]));
      await writeMenuImages(path.join(root, projectName, 'Images.xcassets'), main.map(a => a[5]));
      const budgetDir = path.join(root, budget.TARGET);
      await fs.mkdir(budgetDir, { recursive: true });
      await fs.writeFile(path.join(budgetDir, 'Budget.swift'), budget.budgetWidget(bundle));
      await fs.writeFile(path.join(budgetDir, 'Localizable.xcstrings'), require('./ios-actions-strings.cjs').catalog(Object.entries(budget.BUDGET_FR)));
      await fs.writeFile(path.join(budgetDir, `${budget.TARGET}.entitlements`), budget.entitlementsPlist(bundle));
      await writeSymbols(path.join(budgetDir, 'Assets.xcassets'), [budget.ICON]);
      await fs.copyFile(path.join(__dirname, 'actions-target.rb'), path.join(dir, 'install.rb'));
      const marker = "require_relative 'OneLedgerActions/install'";
      if (!mod.modResults.contents.includes(marker)) {
        mod.modResults.contents += `\n${marker}\ninstall_ledger_actions(__dir__, '${projectName}', '${bundle}')\ninstall_ledger_budget(__dir__, '${projectName}', '${bundle}')\n`;
      }
      return mod;
    });
  }
  config = withAndroidManifest(config, mod => {
    const application = mod.modResults.manifest.application?.[0];
    const main = application?.activity?.find(a => a.$['android:name'] === '.MainActivity');
    if (!main) throw new Error('MainActivity not found for native shortcuts');
    const metadata = main['meta-data'] ?? [];
    main['meta-data'] = metadata.filter(m => m.$['android:name'] !== 'android.app.shortcuts');
    main['meta-data'].push({ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/oneledger_shortcuts' } });
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const res = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res');
    await fs.mkdir(path.join(res, 'xml'), { recursive: true });
    await fs.mkdir(path.join(res, 'values'), { recursive: true });
    await fs.writeFile(path.join(res, 'xml/oneledger_shortcuts.xml'), shortcutsXml(mod.android.package));
    await fs.writeFile(path.join(res, 'values/oneledger_shortcuts.xml'), stringsXml());
    await fs.mkdir(path.join(res, 'values-fr'), { recursive: true });
    await fs.writeFile(path.join(res, 'values-fr/oneledger_shortcuts.xml'), stringsXml(FRENCH));
    return mod;
  }]);
}
module.exports = withNativeActions;
module.exports.shortcutsXml = shortcutsXml;
module.exports.stringsXml = stringsXml;
module.exports.FRENCH = FRENCH;

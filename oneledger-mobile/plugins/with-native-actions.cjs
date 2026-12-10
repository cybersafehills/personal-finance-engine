const { withAndroidManifest, withDangerousMod, withXcodeProject, IOSConfig } = require('expo/config-plugins');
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
function stringsXml() {
  return `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${ACTIONS.map(([id, label]) => `  <string name="ol_action_${id.replaceAll('-', '_')}">${label}</string>`).join('\n')}\n</resources>\n`;
}
function withNativeActions(config, { iosAppIntents = false } = {}) {
  // Remains opt-in until a full Xcode build, intent metadata extraction and
  // physical-device authentication/handoff verification have passed.
  if (iosAppIntents === true) {
    config = withXcodeProject(config, async mod => {
      const projectName = mod.modRequest.projectName;
      if (!projectName) throw new Error('iOS project name missing for App Intents');
      const filename = 'OneLedgerAppIntents.swift';
      await fs.writeFile(path.join(mod.modRequest.platformProjectRoot, projectName, filename), require('./ios-native-actions.cjs').swiftSource());
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath: `${projectName}/${filename}`, groupName: projectName, project: mod.modResults });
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
    return mod;
  }]);
}
module.exports = withNativeActions;
module.exports.shortcutsXml = shortcutsXml;
module.exports.stringsXml = stringsXml;

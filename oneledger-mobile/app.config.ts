import { existsSync } from "node:fs";

import type { ConfigContext, ExpoConfig } from "expo/config";

// app.json holds the static config; this adds the one value that must not be
// committed: Firebase's google-services.json (Android push, docs/mobile-push.md).
//
//   - EAS cloud builds: store the file as an EAS file variable named
//     GOOGLE_SERVICES_JSON; EAS sets the variable to the file's path.
//   - Local runs: a git-ignored ./google-services.json is picked up if present.
//   - Neither: the field is omitted and everything else builds exactly as
//     before (the app just cannot get an Android push token yet).
export default ({ config }: ConfigContext): ExpoConfig => {
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ??
    (existsSync("./google-services.json") ? "./google-services.json" : undefined);

  const systemActions = process.env.ONELEDGER_IOS_ACTIONS === "1";
  const plugins = (config.plugins ?? []).map(plugin =>
    systemActions && plugin === "./plugins/with-native-actions.cjs"
      ? [plugin, { iosAppIntents: true, iosWidgets: true }] as [string, Record<string, boolean>]
      : plugin
  );
  const eas = config.extra?.eas;
  // Loaded only when used: the plain build does not need it.
  const budget = systemActions ? require("./plugins/ios-budget-widget.cjs") : null;
  return {
    ...(config as ExpoConfig),
    plugins,
    ...(systemActions ? {
      // One French InfoPlist file: the permission texts plus the icon menu's titles.
      locales: { ...config.locales, fr: { ios: { ...require("./locales/fr.json").ios, ...require("./plugins/ios-actions-strings.cjs").quickActionsFr() } } },
      extra: {
        ...config.extra,
        iosSystemActions: true,
        eas: {
          ...eas,
          build: { ...eas?.build, experimental: { ...eas?.build?.experimental, ios: {
            ...eas?.build?.experimental?.ios,
            appExtensions: [
              ...(eas?.build?.experimental?.ios?.appExtensions ?? []),
              { targetName: "OneLedgerActions", bundleIdentifier: `${config.ios?.bundleIdentifier}.actions` },
              // Left to spend: EAS adds these permissions to its Apple profile.
              { targetName: budget.TARGET, bundleIdentifier: `${config.ios?.bundleIdentifier}.budget`, entitlements: budget.entitlements(config.ios?.bundleIdentifier) },
            ],
          } } },
        },
      },
    } : {}),
    android: {
      ...config.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
  };
};

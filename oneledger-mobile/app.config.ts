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
  // Uploads source maps so error reports are readable; the build is unchanged without all three.
  const { SENTRY_ORG, SENTRY_PROJECT_MOBILE, SENTRY_AUTH_TOKEN } = process.env;
  const sentry: NonNullable<ExpoConfig["plugins"]> = SENTRY_ORG && SENTRY_PROJECT_MOBILE && SENTRY_AUTH_TOKEN
    ? [["@sentry/react-native/expo", { organization: SENTRY_ORG, project: SENTRY_PROJECT_MOBILE }]]
    : [];
  const smallApk = process.env.ONELEDGER_SMALL_APK === "1" ? ["./plugins/with-small-apk.cjs"] : [];
  const plugins = [...(config.plugins ?? []), ...sentry, ...smallApk].map(plugin =>
    systemActions && plugin === "./plugins/with-native-actions.cjs"
      ? [plugin, { iosAppIntents: true, iosWidgets: true }] as [string, Record<string, boolean>]
      : plugin
  );
  const eas = config.extra?.eas;
  // Loaded only when used: the plain build does not need it.
  const budget = systemActions ? require("./plugins/ios-budget-widget.cjs") : null;
  // Declared only in a build that sends error reports (src/features/recovery/report-error.ts).
  const manifests = config.ios?.privacyManifests;
  const crashData = {
    NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeCrashData",
    NSPrivacyCollectedDataTypeLinked: false,
    NSPrivacyCollectedDataTypeTracking: false,
    NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
  };
  const ios = process.env.EXPO_PUBLIC_SENTRY_DSN
    ? { ...config.ios, privacyManifests: { ...manifests, NSPrivacyCollectedDataTypes: [...(manifests?.NSPrivacyCollectedDataTypes ?? []), crashData] } }
    : config.ios;
  return {
    ...(config as ExpoConfig),
    ...(ios ? { ios } : {}),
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

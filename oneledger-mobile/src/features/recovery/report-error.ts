// Error reports from the app. Off until EXPO_PUBLIC_SENTRY_DSN is set for a build. What a
// report may contain is decided in web/shared/error-report.ts, the same as on the website.
//
// Only JavaScript errors are sent. The SDK's native half is left out of the build
// (react-native.config.js): native crash logs would skip that filter, and Apple and Google
// already collect them.
import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";

import { ERROR_REPORT_OPTIONS, errorIntegrations, scrubErrorEvent } from "../../../../web/shared/error-report";

type Sdk = Pick<typeof import("@sentry/react-native"), "init" | "captureException">;
let sdk: Sdk | null = null;

const app = () => ({
  id: Constants.expoConfig?.ios?.bundleIdentifier ?? "me.oneledger.app",
  version: Constants.expoConfig?.version ?? "0",
  build: String((Platform.OS === "ios" ? Constants.expoConfig?.ios?.buildNumber : Constants.expoConfig?.android?.versionCode) ?? "0"),
});

/** Call before installFatalRecovery, which then passes errors on to this. */
export function startErrorReports(
  dsn = process.env.EXPO_PUBLIC_SENTRY_DSN,
  development = __DEV__,
  // Loaded only when used, so a build without it runs none of the SDK.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  load: () => Sdk = () => require("@sentry/react-native"),
): void {
  if (!dsn || development || sdk) return;
  try {
    const { id, version, build } = app();
    const loaded = load();
    loaded.init({
      dsn,
      ...ERROR_REPORT_OPTIONS,
      enableNative: false,
      enableNativeNagger: false,
      enableAutoSessionTracking: false,
      sendDefaultPii: false,
      release: `${id}@${version}+${build}`,
      dist: build,
      environment: "production",
      integrations: errorIntegrations,
      beforeSend: (event) => scrubErrorEvent({
        ...event,
        // The native half would set this; source maps are only matched with it.
        platform: "javascript",
        contexts: {
          os: { name: Platform.OS === "ios" ? "iOS" : "Android", version: String(Platform.Version) },
          device: { model: Device.modelName ?? undefined },
          app: { app_version: version, app_build: build },
        },
      }),
    });
    sdk = loaded;
  } catch { /* the app must open without it */ }
}

/** `where` is a fixed name from our code, never data. */
export function reportError(error: unknown, where: string): void {
  try { sdk?.captureException(error, { tags: { where } }); } catch { /* never in the way of recovery */ }
}

export function resetErrorReportsForTests(): void { sdk = null; }

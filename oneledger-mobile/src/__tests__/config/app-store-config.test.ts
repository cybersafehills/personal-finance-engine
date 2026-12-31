import { readFileSync } from "node:fs";
import { join } from "node:path";

import appConfig from "../../../app.config";

// Guards the App Store Connect-facing configuration (docs/policy-compliance/ios-1.0-readiness-ledger.md).
const root = join(__dirname, "..", "..", "..");
const read = (file: string) => JSON.parse(readFileSync(join(root, file), "utf8"));
const app = read("app.json").expo;
const eas = read("eas.json");

type Plugin = string | [string, Record<string, unknown>];
const options = (name: string): Record<string, unknown> => {
  const hit = (app.plugins as Plugin[]).find((p) => (Array.isArray(p) ? p[0] : p) === name);
  if (!hit || !Array.isArray(hit)) throw new Error(`plugin ${name} missing or has no options`);
  return hit[1];
};
const text = (value: unknown) => {
  expect(typeof value).toBe("string");
  expect((value as string).trim().length).toBeGreaterThan(20);
};

describe("iOS identity", () => {
  it("keeps the registered bundle id, version and build number", () => {
    expect(app.ios.bundleIdentifier).toBe("me.oneledger.app");
    expect(app.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(Number(app.ios.buildNumber)).toBeGreaterThanOrEqual(1);
    expect(app.ios.supportsTablet).toBe(false);
    expect(app.scheme).toBe("oneledger");
  });

  it("answers export compliance in the build so App Store Connect does not ask", () => {
    expect(app.ios.config.usesNonExemptEncryption).toBe(false);
  });

  it("uses the 1024 icon and has no universal-link domains it cannot serve", () => {
    expect(app.ios.icon).toMatch(/ios-app-icon-1024\.png$/);
    // No apple-app-site-association file is published, so none may be declared.
    expect(app.ios.associatedDomains).toBeUndefined();
  });

  it("registers no development URL scheme (exp+oneledger)", () => {
    expect(options("expo-dev-client").addGeneratedScheme).toBe(false);
  });

  it("does not hand-write plist keys that plugins own", () => {
    // No plugin sets the language list, so it is the one key written by hand.
    expect(app.ios.infoPlist).toEqual({ CFBundleLocalizations: ["en", "fr"] });
  });
});

describe("permission purpose strings", () => {
  it("explains camera, contacts, Face ID and photos in plain words", () => {
    text(options("expo-camera").cameraPermission);
    text(options("expo-contacts").contactsPermission);
    text(options("expo-local-authentication").faceIDPermission);
    text(options("expo-secure-store").faceIDPermission);
    text(options("expo-image-picker").photosPermission);
  });

  it("says each of them in French too", () => {
    const keys: Record<string, string> = {
      cameraPermission: "NSCameraUsageDescription",
      contactsPermission: "NSContactsUsageDescription",
      faceIDPermission: "NSFaceIDUsageDescription",
      photosPermission: "NSPhotoLibraryUsageDescription",
    };
    const french = read(app.locales.fr).ios;
    const asked = (app.plugins as Plugin[])
      .flatMap((p) => (Array.isArray(p) ? Object.entries(p[1]) : []))
      .filter(([name, value]) => name.endsWith("Permission") && typeof value === "string");
    expect(asked.length).toBeGreaterThan(3);
    // A new permission without French fails here.
    for (const [name, english] of asked) {
      text(french[keys[name]]);
      expect(french[keys[name]]).not.toBe(english);
    }
    expect(Object.keys(french).sort()).toEqual(Object.values(keys).sort());
  });

  it("keeps them in the App Store build, in the same French file as the icon menu's titles", () => {
    const before = process.env.ONELEDGER_IOS_ACTIONS;
    process.env.ONELEDGER_IOS_ACTIONS = "1";
    try {
      const built = appConfig({ config: app } as unknown as Parameters<typeof appConfig>[0]);
      const { ios } = built.locales!.fr as { ios: Record<string, string> };
      expect(ios).toMatchObject(read(app.locales.fr).ios);
      expect(ios["Send money"] ?? ios.Pay).toBeTruthy();
    } finally {
      if (before === undefined) delete process.env.ONELEDGER_IOS_ACTIONS;
      else process.env.ONELEDGER_IOS_ACTIONS = before;
    }
    // Two sources for fr.lproj/InfoPlist.strings would clash in Xcode.
    expect(readFileSync(join(root, "plugins/with-native-actions.cjs"), "utf8")).not.toContain("InfoPlist.xcstrings");
  });

  // false makes this plugin remove the camera permission from the whole Android app, scanning included.
  it("lets the photo picker keep the camera", () => {
    text(options("expo-image-picker").cameraPermission);
  });

  it("asks for no microphone", () => {
    expect(options("expo-camera").microphonePermission).toBe(false);
    expect(options("expo-image-picker").microphonePermission).toBe(false);
  });

  it("declares no tracking, location, Bluetooth, health or media-library plugins", () => {
    const names = (app.plugins as Plugin[]).map((p) => (Array.isArray(p) ? p[0] : p));
    for (const banned of ["expo-tracking-transparency", "expo-location", "expo-media-library", "expo-av", "expo-audio", "expo-calendar", "expo-sms"]) {
      expect(names).not.toContain(banned);
    }
  });
});

describe("privacy manifest", () => {
  it("declares the required-reason APIs React Native and Expo use", () => {
    const declared = app.ios.privacyManifests.NSPrivacyAccessedAPITypes.map(
      (entry: { NSPrivacyAccessedAPIType: string; NSPrivacyAccessedAPITypeReasons: string[] }) => [
        entry.NSPrivacyAccessedAPIType,
        entry.NSPrivacyAccessedAPITypeReasons,
      ],
    );
    expect(declared).toEqual([
      ["NSPrivacyAccessedAPICategoryUserDefaults", ["CA92.1"]],
      ["NSPrivacyAccessedAPICategoryFileTimestamp", ["C617.1"]],
      ["NSPrivacyAccessedAPICategorySystemBootTime", ["35F9.1"]],
    ]);
  });

  it("builds SDWebImage from source, because Expo's prebuilt copy has no privacy manifest", () => {
    // Apple lists SDWebImage among the SDKs that must carry one. It arrives with expo-image-manipulator.
    expect(read("package.json").expo.autolinking.ios.buildFromSource).toContain("expo-image-manipulator");
  });

  it("declares the published App Privacy answers (15 December 2026), plus gender and notes typed by the person", () => {
    // Change this list only together with App Store Connect and the privacy policy.
    // OtherDataTypes is gender; OtherUserContent is notes on a transaction and uploaded bills.
    // App Store Connect needs both before the next build is submitted.
    const rows = app.ios.privacyManifests.NSPrivacyCollectedDataTypes as Record<string, unknown>[];
    expect(rows.map((r) => String(r.NSPrivacyCollectedDataType).replace("NSPrivacyCollectedDataType", "")).sort()).toEqual([
      "Contacts", "CustomerSupport", "DeviceID", "EmailAddress", "EmailsOrTextMessages", "Name", "OtherDataTypes", "OtherFinancialInfo", "OtherUserContent",
      "PaymentInfo", "PhoneNumber", "PhotosorVideos", "ProductInteraction", "PurchaseHistory", "UserID",
    ]);
    for (const row of rows) {
      expect(row.NSPrivacyCollectedDataTypeLinked).toBe(true);
      expect(row.NSPrivacyCollectedDataTypeTracking).toBe(false);
      const personal = ["NSPrivacyCollectedDataTypeOtherFinancialInfo", "NSPrivacyCollectedDataTypeOtherDataTypes"]
        .includes(String(row.NSPrivacyCollectedDataType));
      expect(row.NSPrivacyCollectedDataTypePurposes).toEqual([
        "NSPrivacyCollectedDataTypePurposeAppFunctionality",
        ...(personal ? ["NSPrivacyCollectedDataTypePurposeProductPersonalization"] : []),
        // Optional usage sharing: screens seen, and that a trial or subscription started.
        ...(["NSPrivacyCollectedDataTypeProductInteraction", "NSPrivacyCollectedDataTypePurchaseHistory"].includes(String(row.NSPrivacyCollectedDataType))
          ? ["NSPrivacyCollectedDataTypePurposeAnalytics"] : []),
      ]);
    }
  });

  it("declares crash data only in a build that sends error reports, and leaves Sentry's native code out", () => {
    const types = () => (appConfig({ config: app } as unknown as Parameters<typeof appConfig>[0]).ios!.privacyManifests!.NSPrivacyCollectedDataTypes ?? [])
      .filter((r) => r.NSPrivacyCollectedDataType.endsWith("CrashData"));
    const before = process.env.EXPO_PUBLIC_SENTRY_DSN;
    try {
      delete process.env.EXPO_PUBLIC_SENTRY_DSN;
      expect(types()).toEqual([]);
      process.env.EXPO_PUBLIC_SENTRY_DSN = "https://key@example.test/1";
      expect(types()).toMatchObject([{ NSPrivacyCollectedDataTypeLinked: false, NSPrivacyCollectedDataTypeTracking: false }]);
    } finally {
      if (before === undefined) delete process.env.EXPO_PUBLIC_SENTRY_DSN;
      else process.env.EXPO_PUBLIC_SENTRY_DSN = before;
    }
    expect(jest.requireActual("../../../react-native.config.js").dependencies["@sentry/react-native"].platforms).toEqual({ ios: null, android: null });
    // Expo links Android modules from its own list.
    expect(read("package.json").expo.autolinking.android.exclude).toContain("@sentry/react-native");
  });

  it("does not claim tracking", () => {
    expect(app.ios.privacyManifests.NSPrivacyTracking).toBeUndefined();
  });
});

describe("EAS", () => {
  it("points the production profile at HTTPS and submits to the listed app", () => {
    expect(eas.build.production.env.EXPO_PUBLIC_API_BASE_URL).toMatch(/^https:\/\//);
    expect(eas.submit.production.ios.ascAppId).toBe("6846672560");
  });

  it("does not ship growth or paywall switches in the store profile", () => {
    const env = eas.build.production.env as Record<string, string>;
    expect(env.EXPO_PUBLIC_GROWTH_ONBOARDING).toBeUndefined();
    expect(env.EXPO_PUBLIC_JOURNEY_ONBOARDING).toBeUndefined();
    expect(env.EXPO_PUBLIC_TRIAL_PAYWALL).toBeUndefined();
  });

  it("offers phone alerts in store builds on both phones, and in the Android test APK", () => {
    expect(eas.build.production.ios.env.EXPO_PUBLIC_PUSH_ENABLED).toBe("true");
    expect(eas.build.production.env.EXPO_PUBLIC_PUSH_ENABLED).toBeUndefined();
    expect(eas.build.production.android.env).toEqual({ EXPO_PUBLIC_PUSH_ENABLED: "true" });
    expect(eas.build.preview.android.env.EXPO_PUBLIC_PUSH_ENABLED).toBe("true");
  });

  it("turns on widgets, shortcuts and controls for iOS production builds only (owner, 20 Dec)", () => {
    expect(eas.build.production.ios.env).toEqual({ EXPO_PUBLIC_PUSH_ENABLED: "true", ONELEDGER_IOS_ACTIONS: "1" });
    expect(eas.build.production.env.ONELEDGER_IOS_ACTIONS).toBeUndefined();
    for (const [name, profile] of Object.entries(eas.build)) {
      if (name !== "production") expect([name, JSON.stringify(profile).includes("ONELEDGER_IOS_ACTIONS")]).toEqual([name, false]);
    }
  });

  it("slims the directly installed APK only, because Google Play splits its bundle per phone", () => {
    expect(eas.build.preview.android.env.ONELEDGER_SMALL_APK).toBe("1");
    expect(JSON.stringify(eas.build.production)).not.toContain("ONELEDGER_SMALL_APK");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { smallApk } = require("../../../plugins/with-small-apk.cjs");
    const out = smallApk([
      { type: "property", key: "reactNativeArchitectures", value: "armeabi-v7a,arm64-v8a,x86,x86_64" },
      { type: "property", key: "hermesEnabled", value: "true" },
    ]);
    expect(out).toEqual([
      { type: "property", key: "hermesEnabled", value: "true" },
      { type: "property", key: "reactNativeArchitectures", value: "armeabi-v7a,arm64-v8a" },
      { type: "property", key: "expo.useLegacyPackaging", value: "true" },
    ]);
  });

  it("keeps the build number under manual control (appVersionSource is local)", () => {
    expect(eas.cli.appVersionSource).toBe("local");
    expect(eas.build.production.autoIncrement).toBe(false);
  });
});

describe("App Store icon", () => {
  it("is 1024x1024 with no alpha channel", () => {
    const png = readFileSync(join(root, "assets/branding/ios-app-icon-1024.png"));
    expect(png.readUInt32BE(16)).toBe(1024);
    expect(png.readUInt32BE(20)).toBe(1024);
    const colourType = png[25];
    expect([0, 2, 3]).toContain(colourType); // 4 and 6 carry alpha
  });
});

describe("iOS web cache", () => {
  const { disableHttpCache } = jest.requireActual("../../../plugins/with-no-http-cache.cjs") as { disableHttpCache(source: string): string };
  const launch = "  public override func application(\n    _ application: UIApplication,\n    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil\n  ) -> Bool {\n    let delegate = ReactNativeDelegate()\n";

  it("is switched off before React Native starts, once", () => {
    expect(app.plugins).toContain("./plugins/with-no-http-cache.cjs");
    const out = disableHttpCache(launch);
    expect(out.indexOf("URLCache.shared = URLCache(memoryCapacity: 0, diskCapacity: 0")).toBeGreaterThan(0);
    expect(out.indexOf("URLCache.shared")).toBeLessThan(out.indexOf("ReactNativeDelegate()"));
    expect(disableHttpCache(out)).toBe(out);
  });

  it("fails the build rather than shipping without it", () => {
    expect(() => disableHttpCache("class AppDelegate {}")).toThrow("launch method not found");
  });
});

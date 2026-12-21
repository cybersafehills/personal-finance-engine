// Which builds of the mobile app should ask the person to update
// (GET /api/mobile/app-version). Read from environment variables, one set per
// platform, so a release can raise the bar without an app change:
//
//   MOBILE_<IOS|ANDROID>_MIN_BUILD     builds below this must update (the app is blocked)
//   MOBILE_<IOS|ANDROID>_LATEST_BUILD  builds below this are offered an update they can skip
//   MOBILE_<IOS|ANDROID>_STORE_URL     where the Update button goes (https only)
//
// Builds are the native build numbers: iOS `buildNumber`, Android `versionCode`
// (oneledger-mobile/app.json), because several builds share one version string.
// Anything unset or malformed means "no prompt": the app never blocks on a policy
// it cannot read. Pure, so it is tested without a server.

export type MobilePlatform = "ios" | "android";

export type AppVersionPolicy = {
  platform: MobilePlatform;
  /** Builds below this must update; null when nothing is required. */
  minBuild: number | null;
  /** Builds below this are offered an update; never below minBuild. */
  latestBuild: number | null;
  /** https link to the store listing; with none, the app shows no prompt. */
  storeUrl: string | null;
};

type Env = Record<string, string | undefined>;

export function parseMobilePlatform(value: string | null): MobilePlatform | null {
  return value === "ios" || value === "android" ? value : null;
}

function build(value: string | undefined): number | null {
  const text = (value ?? "").trim();
  if (!/^\d{1,9}$/.test(text)) return null;
  const n = Number(text);
  return n > 0 ? n : null;
}

function httpsUrl(value: string | undefined): string | null {
  const text = (value ?? "").trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function appVersionPolicy(platform: MobilePlatform, env: Env): AppVersionPolicy {
  const prefix = platform === "ios" ? "MOBILE_IOS" : "MOBILE_ANDROID";
  const minBuild = build(env[`${prefix}_MIN_BUILD`]);
  const latest = build(env[`${prefix}_LATEST_BUILD`]);
  const latestBuild = minBuild !== null && (latest === null || latest < minBuild) ? minBuild : latest;
  return { platform, minBuild, latestBuild, storeUrl: httpsUrl(env[`${prefix}_STORE_URL`]) };
}

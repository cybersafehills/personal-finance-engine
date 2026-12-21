// Whether this build should ask the person to update (GET /api/mobile/app-version,
// web/lib/mobile-app-version.ts). Pure, so the rules are tested without a phone.
//
// Builds are native build numbers (iOS buildNumber, Android versionCode), because
// several builds share one version string. It fails open: anything it cannot read
// (no build number, a malformed answer, no store link) means no prompt, so the app
// never blocks someone because of a bad response or a dropped connection.

export type UpdatePolicy = { minBuild: number | null; latestBuild: number | null; storeUrl: string | null };

export type UpdateDecision =
  | { kind: "none" }
  /** This build is no longer supported: the app is covered until it is updated. */
  | { kind: "required"; storeUrl: string }
  /** A newer build exists; the person may choose Later. `latestBuild` is what "Later" remembers. */
  | { kind: "optional"; storeUrl: string; latestBuild: number };

const NONE: UpdateDecision = { kind: "none" };

function positiveInt(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

export function parseUpdatePolicy(body: unknown): UpdatePolicy | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b.ok !== true) return null;
  const storeUrl = typeof b.storeUrl === "string" && b.storeUrl.startsWith("https://") ? b.storeUrl : null;
  return { minBuild: positiveInt(b.minBuild), latestBuild: positiveInt(b.latestBuild), storeUrl };
}

/** The native build number as a whole number, or null (Expo Go, web, or unreadable). */
export function parseBuild(value: unknown): number | null {
  if (typeof value === "number") return positiveInt(value);
  if (typeof value === "string" && /^\d{1,9}$/.test(value.trim())) return positiveInt(Number(value.trim()));
  return null;
}

/**
 * @param dismissedBuild the newest build the person already said "Later" to; an
 *   optional update is offered again only once a newer one is published.
 */
export function decideUpdate(policy: UpdatePolicy | null, build: number | null, dismissedBuild: number | null): UpdateDecision {
  if (!policy || build === null || !policy.storeUrl) return NONE;
  if (policy.minBuild !== null && build < policy.minBuild) return { kind: "required", storeUrl: policy.storeUrl };
  if (policy.latestBuild !== null && build < policy.latestBuild) {
    if (dismissedBuild !== null && dismissedBuild >= policy.latestBuild) return NONE;
    return { kind: "optional", storeUrl: policy.storeUrl, latestBuild: policy.latestBuild };
  }
  return NONE;
}

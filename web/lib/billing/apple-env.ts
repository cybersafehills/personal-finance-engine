// Environment routing for Apple verification. Pure so it can be tested without the library.
export type ClaimedEnvironment = "Production" | "Sandbox";

/**
 * The environment a payload CLAIMS. It only selects which verifier checks the payload;
 * that verifier then proves the claim (the library rejects a payload whose signed
 * environment differs from its own). Never use this to decide what to trust.
 */
export function claimedEnvironment(jws: string): ClaimedEnvironment | null {
  try {
    const payloadPart = jws.split(".")[1];
    if (!payloadPart) return null;
    const json = JSON.parse(atob(payloadPart.replace(/-/g, "+").replace(/_/g, "/")));
    const env = json?.data?.environment ?? json?.environment;
    return env === "Production" || env === "Sandbox" ? env : null;
  } catch {
    return null;
  }
}

export type EnvironmentGate = "ok" | "no_pinned_root" | "unknown_environment" | "sandbox_not_allowed" | "app_apple_id_missing";

/** Sandbox and production are kept apart: sandbox is refused unless explicitly allowed, production needs the app id. */
export function gateEnvironment(claimed: ClaimedEnvironment | null, c: { hasRoots: boolean; allowSandbox: boolean; hasAppAppleId: boolean }): EnvironmentGate {
  if (!c.hasRoots) return "no_pinned_root";
  if (claimed === null) return "unknown_environment";
  if (claimed === "Sandbox" && !c.allowSandbox) return "sandbox_not_allowed";
  if (claimed === "Production" && !c.hasAppAppleId) return "app_apple_id_missing";
  return "ok";
}

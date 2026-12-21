// Billing feature flags. Every flag is OFF unless exactly "true". Nothing in
// the billing engine enforces an entitlement; the database master switches
// (subscription_provider_controls, plan_enforcement_controls) remain the authority.
import "server-only";
import { createAppleVerifier } from "./apple-verifier";
import type { AppleVerifier } from "./apple-types.ts";

type Env = Record<string, string | undefined>;

export const billingAppleEnabled = (env: Env = process.env): boolean => env.BILLING_APPLE_ENABLED === "true";
export const billingReconcileEnabled = (env: Env = process.env): boolean => env.BILLING_RECONCILE_ENABLED === "true";
export const billingReprocessEnabled = (env: Env = process.env): boolean => env.BILLING_REPROCESS_ENABLED === "true";
/** Selling OneLedger Credit packs through the App Store (consumables). Also needs CREDITS_ENABLED and the database switches. */
export const creditPurchasesAppleEnabled = (env: Env = process.env): boolean => env.CREDIT_PURCHASES_APPLE_ENABLED === "true";
export const appleBundleId = (env: Env = process.env): string => env.APPLE_BUNDLE_ID ?? "me.oneledger.app";

/** Null when Apple is not configured; callers then refuse rather than guess. */
export function appleVerifierFromEnv(env: Env = process.env): AppleVerifier | null {
  const pem = env.APPLE_ROOT_CA_PEM;
  if (!pem) return null;
  const appId = env.APPLE_APP_APPLE_ID ? Number(env.APPLE_APP_APPLE_ID) : null;
  return createAppleVerifier({
    rootCertificatesPem: pem, bundleId: appleBundleId(env),
    appAppleId: appId !== null && Number.isSafeInteger(appId) ? appId : null,
    allowSandbox: env.BILLING_APPLE_ALLOW_SANDBOX === "true",
    onlineChecks: env.BILLING_APPLE_ONLINE_CHECKS !== "false",
  });
}

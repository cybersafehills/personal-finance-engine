// Billing feature flags. Every flag is OFF unless exactly "true". Nothing in
// the billing engine enforces an entitlement: BILLING_ENTITLEMENTS_ENABLED
// only exposes a read model, and PLAN_TIER_MAP is still undecided.
type Env = Record<string, string | undefined>;

export const billingAppleEnabled = (env: Env = process.env): boolean => env.BILLING_APPLE_ENABLED === "true";
export const billingEntitlementReadsEnabled = (env: Env = process.env): boolean => env.BILLING_ENTITLEMENTS_ENABLED === "true";
export const billingIremboEnabled = (env: Env = process.env): boolean => env.BILLING_IREMBO_ENABLED === "true";
export const appleBundleId = (env: Env = process.env): string => env.APPLE_BUNDLE_ID ?? "me.oneledger.app";

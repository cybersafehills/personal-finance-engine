// Google Play Billing for credit packs (one-time, consumable in-app products). PREPARED, NOT LIVE:
// there is no Play Console merchant setup, no service account and no product yet, so nothing here
// calls Google. Every entry point refuses with "not configured" until the env below exists AND a
// real verifier is written (TODO at googlePlayVerifierFromEnv).
//
// Once verified, a Google purchase goes through the same grant path as Apple
// (../purchases.ts grantPackPurchase -> credit_purchase_grant), idempotent on Google's orderId.
//
// Needed before this can go live (owner / console steps):
//   1. Play Console: a merchant account and the app (package name, see GOOGLE_PLAY_PACKAGE_NAME).
//   2. Play Console -> Monetize -> In-app products: one managed product per pack in credit_packs
//      (provider 'google'); prices set there. The app consumes it after the server confirms.
//   3. Google Cloud: a service account with the Play Developer API enabled, invited in Play Console
//      (Users and permissions) with "View financial data" and "Manage orders"; its JSON key goes in
//      GOOGLE_PLAY_SERVICE_ACCOUNT_JSON.
//   4. Play Console -> Monetization setup -> Real-time developer notifications: a Pub/Sub topic with
//      a push subscription to OneLedger (for voided purchases / refunds); the push endpoint's OIDC
//      audience goes in GOOGLE_PLAY_RTDN_AUDIENCE.
//   5. CREDIT_PURCHASES_GOOGLE_ENABLED=true and credit_purchase_controls (provider 'google') on.
import { grantPackPurchase, type CreditPurchaseStore, type GrantResult, type PackPurchase } from "../purchases.ts";

type Env = Record<string, string | undefined>;

/** Every env var the Google Play path needs, in the order they are checked. */
export const GOOGLE_PLAY_ENV = [
  "CREDIT_PURCHASES_GOOGLE_ENABLED",
  "GOOGLE_PLAY_PACKAGE_NAME",
  "GOOGLE_PLAY_SERVICE_ACCOUNT_JSON",
  "GOOGLE_PLAY_RTDN_AUDIENCE",
] as const;

export type GooglePlayConfig = { packageName: string; serviceAccountJson: string; rtdnAudience: string };

export function googlePlayConfigFromEnv(env: Env): { ok: true; config: GooglePlayConfig } | { ok: false; missing: string[] } {
  const missing = GOOGLE_PLAY_ENV.filter((k) => (k === "CREDIT_PURCHASES_GOOGLE_ENABLED" ? env[k] !== "true" : !env[k]));
  if (missing.length) return { ok: false, missing };
  return { ok: true, config: { packageName: env.GOOGLE_PLAY_PACKAGE_NAME!, serviceAccountJson: env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON!, rtdnAudience: env.GOOGLE_PLAY_RTDN_AUDIENCE! } };
}

/**
 * The fields OneLedger reads from Google's ProductPurchase resource
 * (Play Developer API v3 purchases.products.get). Verify against Google's current documentation and a
 * real licence-tester purchase before enabling.
 */
export type GoogleProductPurchase = {
  /** 0 purchased, 1 cancelled (refunded/voided), 2 pending. */
  purchaseState?: number;
  /** 0 yet to be consumed, 1 consumed. */
  consumptionState?: number;
  orderId?: string;
  /** Present only for test (0), promo (1) or rewarded (2) purchases; absent for a normal purchase. */
  purchaseType?: number;
  /** Set by the app at purchase: the person's auth user id (setObfuscatedAccountId). */
  obfuscatedExternalAccountId?: string;
  purchaseTimeMillis?: string;
};

/** Reads one purchase from Google. Implemented only once credentials exist (see TODO below). */
export interface GooglePlayVerifier {
  productPurchase(productId: string, purchaseToken: string): Promise<GoogleProductPurchase>;
}

/**
 * TODO(google-play): implement with the service account (OAuth 2.0 JWT bearer for scope
 * https://www.googleapis.com/auth/androidpublisher) calling purchases.products.get for
 * GOOGLE_PLAY_PACKAGE_NAME. Until then this returns null, and every Google purchase is refused as
 * not configured, even with the env set: nothing is ever granted from an unverified purchase.
 */
export function googlePlayVerifierFromEnv(_env: Env): GooglePlayVerifier | null {
  return null;
}

export type GoogleMapping = { ok: true; purchase: PackPurchase } | { ok: false; reason: "pending" | "not_purchased" | "no_order" | "not_this_account" };

/** A verified ProductPurchase -> the provider-generic PackPurchase. Pure. */
export function mapGoogleProductPurchase(p: GoogleProductPurchase, ctx: { userId: string; productId: string }): GoogleMapping {
  if (p.purchaseState === 2) return { ok: false, reason: "pending" };
  if (p.purchaseState !== 0 && p.purchaseState !== 1) return { ok: false, reason: "not_purchased" };
  if (!p.orderId) return { ok: false, reason: "no_order" };
  if (!p.obfuscatedExternalAccountId || p.obfuscatedExternalAccountId.toLowerCase() !== ctx.userId.toLowerCase()) {
    return { ok: false, reason: "not_this_account" };
  }
  return {
    ok: true,
    purchase: {
      provider: "google", userId: ctx.userId, productId: ctx.productId, transactionRef: p.orderId,
      // A licence-tester (test) purchase is sandbox: granted only while sandbox is allowed for google.
      environment: p.purchaseType === 0 ? "sandbox" : "production",
      revoked: p.purchaseState === 1,
    },
  };
}

export type GoogleResult = GrantResult | { status: "not_configured"; missing: string[] } | { status: "not_granted"; reason: Exclude<GoogleMapping, { ok: true }>["reason"] };

/** The app's Google Play purchase of a pack -> the shared grant path. Refuses until configured. */
export async function processGooglePackPurchase(
  input: { productId: string; purchaseToken: string },
  d: { env: Env; verifier?: GooglePlayVerifier | null; store: CreditPurchaseStore; userId: string },
): Promise<GoogleResult> {
  const cfg = googlePlayConfigFromEnv(d.env);
  if (!cfg.ok) return { status: "not_configured", missing: cfg.missing };
  const verifier = d.verifier === undefined ? googlePlayVerifierFromEnv(d.env) : d.verifier;
  if (!verifier) return { status: "not_configured", missing: ["google_play_verifier (not implemented)"] };
  const mapped = mapGoogleProductPurchase(await verifier.productPurchase(input.productId, input.purchaseToken), { userId: d.userId, productId: input.productId });
  if (!mapped.ok) return { status: "not_granted", reason: mapped.reason };
  return grantPackPurchase(mapped.purchase, d.store);
}

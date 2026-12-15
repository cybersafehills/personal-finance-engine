import "server-only";

import type { X509Certificate } from "node:crypto";

import { supabaseServer } from "../supabase-server";
import {
  type AppleNotification, type AppleRenewal, type AppleTransaction, type VerifiedEvent,
  AppleJwsError, catalogueProduct, isPermanentRpcFailure, parseRootCertificate, verifyAppleJws,
} from "./apple";

// Server glue for Apple billing. Dark by construction: with no Apple root certificate in the
// environment nothing is verified, and even with one the database control for 'apple'
// (subscription_provider_controls.enabled, default false) must be switched on before
// apply_verified_subscription_event accepts anything.
//
//   APPLE_IAP_ROOT_CERT_PEM    Apple Root CA - G3 (public certificate, PEM or base64 DER)
//   APPLE_BUNDLE_ID            default me.oneledger.app
//   APPLE_ALLOWED_ENVIRONMENTS default "Production,Sandbox" (App Review and TestFlight are Sandbox)
//   APPLE_PRODUCT_MAP          optional JSON {"<apple product id>":"<catalogue product id>"}

export type AppleConfig = { root: X509Certificate; bundleId: string; environments: string[]; productMap: string | undefined };

export function appleConfig(): AppleConfig | null {
  const root = parseRootCertificate(process.env.APPLE_IAP_ROOT_CERT_PEM);
  if (!root) return null;
  return {
    root,
    bundleId: process.env.APPLE_BUNDLE_ID?.trim() || "me.oneledger.app",
    environments: (process.env.APPLE_ALLOWED_ENVIRONMENTS ?? "Production,Sandbox").split(",").map(s => s.trim()).filter(Boolean),
    productMap: process.env.APPLE_PRODUCT_MAP,
  };
}

export type Verified<T> = { ok: true; value: T } | { ok: false; reason: string };

export function verifySigned<T>(jws: unknown, config: AppleConfig): Verified<T & { bundleId?: string; environment?: string }> {
  try {
    const value = verifyAppleJws<T & { bundleId?: string; environment?: string }>(jws, config.root);
    if (value.bundleId !== undefined && value.bundleId !== config.bundleId) return { ok: false, reason: "wrong_bundle" };
    if (value.environment !== undefined && !config.environments.includes(value.environment)) return { ok: false, reason: "environment_not_allowed" };
    return { ok: true, value };
  } catch (e) {
    return { ok: false, reason: e instanceof AppleJwsError ? e.message : "invalid" };
  }
}

export function decodeNotification(signedPayload: unknown, config: AppleConfig): Verified<{ notification: AppleNotification; tx: AppleTransaction; renewal: AppleRenewal | null }> {
  const outer = verifySigned<AppleNotification>(signedPayload, config);
  if (!outer.ok) return outer;
  const data = outer.value.data;
  if (!data) return { ok: false, reason: "no_data" };
  if (data.bundleId !== config.bundleId || (data.environment && !config.environments.includes(data.environment))) return { ok: false, reason: "wrong_bundle_or_environment" };
  if (!data.signedTransactionInfo) return { ok: false, reason: "no_transaction" };
  const tx = verifySigned<AppleTransaction>(data.signedTransactionInfo, config);
  if (!tx.ok) return tx;
  let renewal: AppleRenewal | null = null;
  if (data.signedRenewalInfo) {
    const r = verifySigned<AppleRenewal>(data.signedRenewalInfo, config);
    if (!r.ok) return r;
    renewal = r.value;
  }
  return { ok: true, value: { notification: outer.value, tx: tx.value, renewal } };
}

export type ApplyOutcome = { kind: "applied" | "duplicate" | "stale" } | { kind: "permanent"; code: string } | { kind: "unavailable" } | { kind: "error" };

/** Hands one verified event to the service-role RPC. Never logs identifiers beyond the failure code. */
export async function applyAppleEvent(event: VerifiedEvent, intentId: string, config: AppleConfig): Promise<ApplyOutcome> {
  const db = supabaseServer();
  const { data: products } = await db.from("subscription_products").select("id");
  const product = catalogueProduct(event.appleProductId, config.productMap, (products ?? []).map(p => p.id as string));
  if (!product) return { kind: "permanent", code: "unknown_product" };
  const { data, error } = await db.rpc("apply_verified_subscription_event", {
    p_intent: intentId, p_provider: "apple", p_event_id: event.eventId, p_subscription_ref: event.subscriptionRef,
    p_product: product, p_status: event.status, p_period_end: event.periodEnd, p_occurred_at: event.occurredAt,
  });
  if (error) {
    if (error.code === "55000") return { kind: "unavailable" };
    if (isPermanentRpcFailure(error.code)) return { kind: "permanent", code: error.code ?? "rejected" };
    return { kind: "error" };
  }
  return { kind: data === "duplicate" ? "duplicate" : data === "stale" ? "stale" : "applied" };
}

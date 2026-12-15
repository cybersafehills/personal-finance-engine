// Apple App Store signed data (App Store Server Notifications V2 and StoreKit 2
// signed transactions): verification and mapping into the provider-neutral event
// that `apply_verified_subscription_event` (service role) accepts.
//
// Pure and framework-free (no `server-only`, no network) so it is unit tested.
// Nothing here is a credential: the only configuration is Apple's PUBLIC root
// certificate, supplied by the owner (APPLE_IAP_ROOT_CERT_PEM), which this module
// never fetches or embeds. The database, not this file, decides whether Apple
// processing is on (subscription_provider_controls.enabled for 'apple').
import { X509Certificate, createPublicKey, verify as cryptoVerify } from "node:crypto";

export class AppleJwsError extends Error {}

// DER-encoded OIDs Apple puts on the certificates that sign App Store data. The chain
// check alone is not enough: any Apple developer certificate chains to the same root, so
// without these markers anyone with a developer account could mint "signed" data.
const OID_LEAF = Buffer.from("2A864886F76364060B01", "hex"); // 1.2.840.113635.100.6.11.1
const OID_INTERMEDIATE = Buffer.from("2A864886F76364060201", "hex"); // 1.2.840.113635.100.6.2.1

function b64urlToBuffer(value: string): Buffer {
  return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

/** Accepts a PEM, or the bare base64 of the DER certificate, as pasted into an env var. */
export function parseRootCertificate(raw: string | undefined | null): X509Certificate | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  try {
    const pem = text.includes("BEGIN CERTIFICATE")
      ? text.replace(/\\n/g, "\n")
      : `-----BEGIN CERTIFICATE-----\n${text}\n-----END CERTIFICATE-----`;
    return new X509Certificate(pem);
  } catch {
    return null;
  }
}

/**
 * Verifies an Apple-signed JWS and returns its payload.
 * Checks: ES256 header with an x5c chain, every certificate valid now, each certificate
 * issued by the next, the chain ending at (or directly issued by) the configured Apple root,
 * Apple's leaf and intermediate markers, and the signature itself.
 */
export function verifyAppleJws<T = Record<string, unknown>>(jws: unknown, root: X509Certificate, now: number = Date.now()): T {
  if (typeof jws !== "string" || jws.length > 20000) throw new AppleJwsError("malformed");
  const parts = jws.split(".");
  if (parts.length !== 3 || parts.some(part => !part)) throw new AppleJwsError("malformed");
  let header: { alg?: unknown; x5c?: unknown };
  let payload: T;
  try {
    header = JSON.parse(b64urlToBuffer(parts[0]).toString("utf8"));
    payload = JSON.parse(b64urlToBuffer(parts[1]).toString("utf8"));
  } catch {
    throw new AppleJwsError("malformed");
  }
  if (header.alg !== "ES256") throw new AppleJwsError("unsupported_algorithm");
  const x5c = header.x5c;
  if (!Array.isArray(x5c) || x5c.length < 2 || x5c.length > 4 || x5c.some(entry => typeof entry !== "string")) throw new AppleJwsError("bad_chain");

  let chain: X509Certificate[];
  try {
    chain = (x5c as string[]).map(der => new X509Certificate(Buffer.from(der, "base64")));
  } catch {
    throw new AppleJwsError("bad_chain");
  }
  for (const cert of chain) {
    if (now < Date.parse(cert.validFrom) || now > Date.parse(cert.validTo)) throw new AppleJwsError("certificate_expired");
  }
  if (now < Date.parse(root.validFrom) || now > Date.parse(root.validTo)) throw new AppleJwsError("certificate_expired");
  for (let i = 0; i < chain.length - 1; i++) {
    if (!chain[i].checkIssued(chain[i + 1]) || !chain[i].verify(chain[i + 1].publicKey)) throw new AppleJwsError("bad_chain");
  }
  const top = chain[chain.length - 1];
  // The chain may include the root itself, or end at the certificate the root signed.
  const anchored = top.raw.equals(root.raw) || (top.checkIssued(root) && top.verify(root.publicKey));
  if (!anchored) throw new AppleJwsError("untrusted_root");
  const intermediate = chain[1];
  if (!chain[0].raw.includes(OID_LEAF) || !intermediate.raw.includes(OID_INTERMEDIATE)) throw new AppleJwsError("not_apple_store_certificate");

  const ok = cryptoVerify("sha256", Buffer.from(`${parts[0]}.${parts[1]}`), { key: createPublicKey(chain[0].publicKey.export({ type: "spki", format: "pem" })), dsaEncoding: "ieee-p1363" }, b64urlToBuffer(parts[2]));
  if (!ok) throw new AppleJwsError("bad_signature");
  return payload;
}

// ---------------------------------------------------------------- mapping

export type SubscriptionStatus = "trialing" | "active" | "pending" | "past_due" | "cancelled" | "expired" | "refunded" | "revoked";

export type AppleTransaction = {
  transactionId?: string; originalTransactionId?: string; bundleId?: string; productId?: string;
  expiresDate?: number; revocationDate?: number; appAccountToken?: string; type?: string;
  offerType?: number; offerDiscountType?: string; environment?: string; signedDate?: number;
};
export type AppleRenewal = { autoRenewStatus?: number; gracePeriodExpiresDate?: number; isInBillingRetryPeriod?: boolean; signedDate?: number };
export type AppleNotification = {
  notificationType?: string; subtype?: string; notificationUUID?: string; signedDate?: number;
  data?: { environment?: string; bundleId?: string; signedTransactionInfo?: string; signedRenewalInfo?: string };
};

/** What the verified-event RPC takes, minus the purchase intent. */
export type VerifiedEvent = {
  eventId: string; subscriptionRef: string; appleProductId: string; status: SubscriptionStatus;
  periodEnd: string | null; occurredAt: string; intentId: string | null;
};
export type Mapped = { ok: true; event: VerifiedEvent } | { ok: false; reason: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (ms: number | undefined): string | null => (typeof ms === "number" && Number.isFinite(ms) ? new Date(ms).toISOString() : null);

export function isFreeTrial(tx: AppleTransaction): boolean {
  return tx.offerType === 1 && tx.offerDiscountType === "FREE_TRIAL";
}

/** The state a transaction describes on its own, at `now`. */
export function transactionStatus(tx: AppleTransaction, now: number): SubscriptionStatus {
  if (typeof tx.revocationDate === "number") return "revoked";
  if (typeof tx.expiresDate === "number" && tx.expiresDate <= now) return "expired";
  return isFreeTrial(tx) ? "trialing" : "active";
}

/**
 * Notification types that change nothing about access are ignored (price-increase consent,
 * refund requests and declines, consumption requests, test pings, extensions of a pending renewal).
 * Only a purchase or an offer may START a trial; every later event reports an active
 * subscription as `active`, so a trial can never be re-opened by a toggle.
 */
export function mapNotification(n: AppleNotification, tx: AppleTransaction, renewal: AppleRenewal | null, now: number): Mapped {
  const type = n.notificationType;
  if (!type || !n.notificationUUID || n.notificationUUID.length > 200) return { ok: false, reason: "invalid_notification" };
  if (tx.type && tx.type !== "Auto-Renewable Subscription") return { ok: false, reason: "not_a_subscription" };
  if (!tx.originalTransactionId || !tx.productId) return { ok: false, reason: "invalid_transaction" };
  const occurredAt = iso(n.signedDate);
  if (!occurredAt) return { ok: false, reason: "invalid_notification" };
  const intentId = typeof tx.appAccountToken === "string" && UUID.test(tx.appAccountToken) ? tx.appAccountToken.toLowerCase() : null;

  const from = tx.expiresDate;
  const base = transactionStatus(tx, now);
  const keepEnded = (s: SubscriptionStatus): SubscriptionStatus => (s === "trialing" ? (type === "SUBSCRIBED" || type === "OFFER_REDEEMED" ? "trialing" : "active") : s);
  let status: SubscriptionStatus;
  let periodEnd = iso(from);
  switch (type) {
    case "SUBSCRIBED": case "OFFER_REDEEMED": case "DID_RENEW": case "DID_CHANGE_RENEWAL_PREF": case "RENEWAL_EXTENDED": case "REFUND_REVERSED":
      status = keepEnded(base); break;
    case "DID_CHANGE_RENEWAL_STATUS":
      status = keepEnded(base);
      // Auto-renew off: paid access continues to the end of the period, then ends.
      if ((n.subtype === "AUTO_RENEW_DISABLED" || renewal?.autoRenewStatus === 0) && (status === "active")) status = "cancelled";
      break;
    case "DID_FAIL_TO_RENEW": {
      const graceEnd = n.subtype === "GRACE_PERIOD" ? renewal?.gracePeriodExpiresDate : undefined;
      if (typeof graceEnd === "number" && graceEnd > now) { status = "active"; periodEnd = iso(graceEnd); }
      else status = "past_due";
      break;
    }
    case "GRACE_PERIOD_EXPIRED": case "EXPIRED": status = "expired"; break;
    case "REFUND": status = "refunded"; break;
    case "REVOKE": status = "revoked"; break;
    default: return { ok: false, reason: "ignored_type" };
  }
  if ((status === "active" || status === "trialing" || status === "cancelled" || status === "past_due") && !periodEnd) return { ok: false, reason: "missing_period" };
  return { ok: true, event: { eventId: n.notificationUUID, subscriptionRef: tx.originalTransactionId, appleProductId: tx.productId, status, periodEnd, occurredAt, intentId } };
}

/** The same for a transaction the app sends after a purchase or Restore. */
export function mapTransaction(tx: AppleTransaction, now: number, existingStatus: SubscriptionStatus | null): Mapped {
  if (tx.type && tx.type !== "Auto-Renewable Subscription") return { ok: false, reason: "not_a_subscription" };
  if (!tx.originalTransactionId || !tx.transactionId || !tx.productId) return { ok: false, reason: "invalid_transaction" };
  const occurredAt = iso(tx.signedDate);
  if (!occurredAt) return { ok: false, reason: "invalid_transaction" };
  let status = transactionStatus(tx, now);
  // A trial is only ever opened for a subscription we have not seen, or one still on trial.
  if (status === "trialing" && existingStatus !== null && existingStatus !== "trialing") status = "active";
  const periodEnd = iso(tx.expiresDate);
  if ((status === "active" || status === "trialing") && !periodEnd) return { ok: false, reason: "missing_period" };
  const intentId = typeof tx.appAccountToken === "string" && UUID.test(tx.appAccountToken) ? tx.appAccountToken.toLowerCase() : null;
  return { ok: true, event: { eventId: `tx:${tx.transactionId}:${tx.signedDate}`, subscriptionRef: tx.originalTransactionId, appleProductId: tx.productId, status, periodEnd, occurredAt, intentId } };
}

/** Apple product id -> catalogue product id. Optional JSON map in APPLE_PRODUCT_MAP; otherwise identity. */
export function catalogueProduct(appleProductId: string, mapJson: string | undefined, known: readonly string[]): string | null {
  let map: Record<string, unknown> = {};
  if (mapJson) { try { const parsed = JSON.parse(mapJson); if (parsed && typeof parsed === "object") map = parsed; } catch { /* identity */ } }
  const mapped = typeof map[appleProductId] === "string" ? (map[appleProductId] as string) : appleProductId;
  return known.includes(mapped) ? mapped : null;
}

/** Errors the database raises for events that can never succeed on retry (Apple should stop retrying). */
export function isPermanentRpcFailure(code: string | undefined): boolean {
  return code === "22023" || code === "23514" || code === "23505" || code === "42501";
}

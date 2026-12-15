/** @jest-environment node */
import { execFileSync } from "node:child_process";
import { createSign, X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  AppleJwsError, catalogueProduct, isPermanentRpcFailure, mapNotification, mapTransaction, parseRootCertificate, transactionStatus, verifyAppleJws,
  type AppleNotification, type AppleTransaction,
} from "../../../../../web/lib/billing/apple";

// A throwaway Apple-shaped chain (root -> intermediate -> leaf) made with the openssl CLI at test
// time. Nothing here is a real key; the OIDs are the markers Apple puts on its store certificates.
function haveOpenssl(): boolean { try { execFileSync("openssl", ["version"]); return true; } catch { return false; } }
const OID_LEAF = "1.2.840.113635.100.6.11.1";
const OID_INTERMEDIATE = "1.2.840.113635.100.6.2.1";

function makeChain(opts: { leafOid?: string | null; intermediateOid?: string | null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "apple-chain-"));
  const sh = (...args: string[]) => execFileSync("openssl", args, { cwd: dir, stdio: "pipe" });
  const ext = (name: string, body: string) => writeFileSync(join(dir, name), body);
  const key = (name: string) => sh("ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", name);
  key("root.key"); key("int.key"); key("leaf.key");
  sh("req", "-new", "-x509", "-key", "root.key", "-subj", "/CN=Test Root", "-days", "30", "-out", "root.pem");
  const extFor = (oid: string | null | undefined, ca: boolean) => `basicConstraints=CA:${ca ? "TRUE" : "FALSE"}\n${oid ? `${oid}=ASN1:NULL\n` : ""}`;
  ext("int.ext", extFor(opts.intermediateOid === undefined ? OID_INTERMEDIATE : opts.intermediateOid, true));
  ext("leaf.ext", extFor(opts.leafOid === undefined ? OID_LEAF : opts.leafOid, false));
  sh("req", "-new", "-key", "int.key", "-subj", "/CN=Test Intermediate", "-out", "int.csr");
  sh("x509", "-req", "-in", "int.csr", "-CA", "root.pem", "-CAkey", "root.key", "-CAcreateserial", "-days", "30", "-extfile", "int.ext", "-out", "int.pem");
  sh("req", "-new", "-key", "leaf.key", "-subj", "/CN=Test Leaf", "-out", "leaf.csr");
  sh("x509", "-req", "-in", "leaf.csr", "-CA", "int.pem", "-CAkey", "int.key", "-CAcreateserial", "-days", "30", "-extfile", "leaf.ext", "-out", "leaf.pem");
  const der = (file: string) => new X509Certificate(readFileSync(join(dir, file))).raw.toString("base64");
  return { dir, rootPem: readFileSync(join(dir, "root.pem"), "utf8"), x5c: [der("leaf.pem"), der("int.pem")], leafKey: readFileSync(join(dir, "leaf.key"), "utf8") };
}

const b64u = (value: Buffer | string) => Buffer.from(value).toString("base64url");
function sign(chain: ReturnType<typeof makeChain>, payload: unknown, header: Record<string, unknown> = {}) {
  const head = b64u(JSON.stringify({ alg: "ES256", x5c: chain.x5c, ...header }));
  const body = b64u(JSON.stringify(payload));
  const signature = createSign("sha256").update(`${head}.${body}`).sign({ key: chain.leafKey, dsaEncoding: "ieee-p1363" });
  return `${head}.${body}.${b64u(signature)}`;
}

const describeChain = haveOpenssl() ? describe : describe.skip;
describeChain("verifyAppleJws", () => {
  const chain = makeChain();
  const root = parseRootCertificate(chain.rootPem)!;
  const payload = { hello: "world" };

  it("accepts data signed by a leaf that chains to the configured root", () => {
    expect(verifyAppleJws(sign(chain, payload), root)).toEqual(payload);
  });
  it("accepts the root certificate pasted as bare base64", () => {
    const bare = chain.rootPem.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
    expect(parseRootCertificate(bare)).not.toBeNull();
    expect(parseRootCertificate(chain.rootPem.replace(/\n/g, "\\n"))).not.toBeNull();
    expect(parseRootCertificate("not a certificate")).toBeNull();
    expect(parseRootCertificate("")).toBeNull();
  });
  it("rejects a tampered payload", () => {
    const parts = sign(chain, payload).split(".");
    parts[1] = b64u(JSON.stringify({ hello: "attacker" }));
    expect(() => verifyAppleJws(parts.join("."), root)).toThrow(new AppleJwsError("bad_signature"));
  });
  it("rejects data signed with a different key under the same chain", () => {
    const other = makeChain();
    const forged = sign({ ...chain, leafKey: other.leafKey }, payload);
    expect(() => verifyAppleJws(forged, root)).toThrow(AppleJwsError);
  });
  it("rejects a chain that does not end at the configured root", () => {
    const other = makeChain();
    expect(() => verifyAppleJws(sign(other, payload), root)).toThrow(new AppleJwsError("untrusted_root"));
  });
  it("rejects a chain from the right root that lacks Apple's store markers (any developer certificate)", () => {
    const noLeaf = makeChain({ leafOid: null });
    expect(() => verifyAppleJws(sign(noLeaf, payload), parseRootCertificate(noLeaf.rootPem)!)).toThrow(new AppleJwsError("not_apple_store_certificate"));
    const noInt = makeChain({ intermediateOid: null });
    expect(() => verifyAppleJws(sign(noInt, payload), parseRootCertificate(noInt.rootPem)!)).toThrow(new AppleJwsError("not_apple_store_certificate"));
  });
  it("rejects an expired certificate, a wrong algorithm and malformed input", () => {
    expect(() => verifyAppleJws(sign(chain, payload), root, Date.now() + 400 * 24 * 3600 * 1000)).toThrow(new AppleJwsError("certificate_expired"));
    expect(() => verifyAppleJws(sign(chain, payload, { alg: "none" }), root)).toThrow(new AppleJwsError("unsupported_algorithm"));
    expect(() => verifyAppleJws(sign(chain, payload, { x5c: [] }), root)).toThrow(new AppleJwsError("bad_chain"));
    for (const bad of [undefined, null, 5, "", "a.b", "a.b.c", "....", "x".repeat(30000)]) expect(() => verifyAppleJws(bad, root)).toThrow(AppleJwsError);
  });
});

const NOW = Date.parse("2027-03-10T12:00:00Z");
const DAY = 86400000;
const INTENT = "0b8f4d3e-6a52-4f0e-9a43-5c1d2e3f4a5b";
const tx = (over: Partial<AppleTransaction> = {}): AppleTransaction => ({
  transactionId: "2000000000001", originalTransactionId: "1000000000001", productId: "personal_monthly", type: "Auto-Renewable Subscription",
  expiresDate: NOW + 30 * DAY, appAccountToken: INTENT, signedDate: NOW, environment: "Sandbox", ...over,
});
const note = (type: string, subtype?: string, over: Partial<AppleNotification> = {}): AppleNotification => ({ notificationType: type, subtype, notificationUUID: `uuid-${type}`, signedDate: NOW, ...over });
const status = (m: ReturnType<typeof mapNotification>) => (m.ok ? m.event.status : m.reason);

describe("mapNotification", () => {
  it("starts a free trial only from a purchase or an offer", () => {
    const trial = tx({ offerType: 1, offerDiscountType: "FREE_TRIAL", expiresDate: NOW + 7 * DAY });
    expect(status(mapNotification(note("SUBSCRIBED", "INITIAL_BUY"), trial, null, NOW))).toBe("trialing");
    expect(status(mapNotification(note("OFFER_REDEEMED"), trial, null, NOW))).toBe("trialing");
    // A renewal-preference change or toggle during the trial can never re-open it.
    expect(status(mapNotification(note("DID_CHANGE_RENEWAL_PREF", "UPGRADE"), trial, null, NOW))).toBe("active");
    expect(status(mapNotification(note("DID_RENEW"), trial, null, NOW))).toBe("active");
  });
  it("keeps paid access until the end of the period after auto-renew is turned off", () => {
    const m = mapNotification(note("DID_CHANGE_RENEWAL_STATUS", "AUTO_RENEW_DISABLED"), tx(), { autoRenewStatus: 0 }, NOW);
    expect(m).toMatchObject({ ok: true, event: { status: "cancelled", periodEnd: new Date(NOW + 30 * DAY).toISOString() } });
    expect(status(mapNotification(note("DID_CHANGE_RENEWAL_STATUS", "AUTO_RENEW_ENABLED"), tx(), { autoRenewStatus: 1 }, NOW))).toBe("active");
  });
  it("honours a billing grace period and ends access when billing retry has no grace", () => {
    const grace = NOW + 6 * DAY;
    const kept = mapNotification(note("DID_FAIL_TO_RENEW", "GRACE_PERIOD"), tx({ expiresDate: NOW - DAY }), { gracePeriodExpiresDate: grace }, NOW);
    expect(kept).toMatchObject({ ok: true, event: { status: "active", periodEnd: new Date(grace).toISOString() } });
    expect(status(mapNotification(note("DID_FAIL_TO_RENEW"), tx({ expiresDate: NOW - DAY }), null, NOW))).toBe("past_due");
    expect(status(mapNotification(note("DID_FAIL_TO_RENEW", "GRACE_PERIOD"), tx({ expiresDate: NOW - DAY }), { gracePeriodExpiresDate: NOW - 1000 }, NOW))).toBe("past_due");
    expect(status(mapNotification(note("GRACE_PERIOD_EXPIRED"), tx({ expiresDate: NOW - DAY }), null, NOW))).toBe("expired");
  });
  it("maps expiry, refund and revocation to ended states", () => {
    expect(status(mapNotification(note("EXPIRED", "VOLUNTARY"), tx({ expiresDate: NOW - 1 }), null, NOW))).toBe("expired");
    expect(status(mapNotification(note("REFUND"), tx({ revocationDate: NOW }), null, NOW))).toBe("refunded");
    expect(status(mapNotification(note("REVOKE"), tx({ revocationDate: NOW }), null, NOW))).toBe("revoked");
    expect(status(mapNotification(note("REFUND_REVERSED"), tx(), null, NOW))).toBe("active");
  });
  it("ignores types that change nothing, other products and malformed data", () => {
    for (const type of ["PRICE_INCREASE", "CONSUMPTION_REQUEST", "REFUND_DECLINED", "TEST", "RENEWAL_EXTENSION"]) expect(status(mapNotification(note(type), tx(), null, NOW))).toBe("ignored_type");
    expect(status(mapNotification(note("DID_RENEW"), tx({ type: "Consumable" }), null, NOW))).toBe("not_a_subscription");
    expect(status(mapNotification(note("DID_RENEW"), tx({ originalTransactionId: undefined }), null, NOW))).toBe("invalid_transaction");
    expect(status(mapNotification(note("DID_RENEW", undefined, { signedDate: undefined }), tx(), null, NOW))).toBe("invalid_notification");
    expect(status(mapNotification(note("DID_RENEW"), tx({ expiresDate: undefined }), null, NOW))).toBe("missing_period");
  });
  it("carries the intent from the signed account token and drops a non-UUID one", () => {
    expect(mapNotification(note("DID_RENEW"), tx({ appAccountToken: INTENT.toUpperCase() }), null, NOW)).toMatchObject({ ok: true, event: { intentId: INTENT, eventId: "uuid-DID_RENEW", subscriptionRef: "1000000000001" } });
    expect(mapNotification(note("DID_RENEW"), tx({ appAccountToken: "'; drop table x;--" }), null, NOW)).toMatchObject({ ok: true, event: { intentId: null } });
  });
});

describe("mapTransaction (purchase and Restore)", () => {
  it("opens a trial only for a subscription not seen before or one still on trial", () => {
    const trial = tx({ offerType: 1, offerDiscountType: "FREE_TRIAL" });
    expect(mapTransaction(trial, NOW, null)).toMatchObject({ ok: true, event: { status: "trialing" } });
    expect(mapTransaction(trial, NOW, "trialing")).toMatchObject({ ok: true, event: { status: "trialing" } });
    expect(mapTransaction(trial, NOW, "cancelled")).toMatchObject({ ok: true, event: { status: "active" } });
  });
  it("reports expired, refunded and active transactions truthfully", () => {
    expect(mapTransaction(tx({ expiresDate: NOW - 1 }), NOW, "active")).toMatchObject({ ok: true, event: { status: "expired" } });
    expect(mapTransaction(tx({ revocationDate: NOW - 5 }), NOW, "active")).toMatchObject({ ok: true, event: { status: "revoked" } });
    expect(transactionStatus(tx(), NOW)).toBe("active");
    expect(mapTransaction(tx({ transactionId: undefined }), NOW, null)).toMatchObject({ ok: false });
    expect(mapTransaction(tx({ type: "Non-Consumable" }), NOW, null)).toMatchObject({ ok: false, reason: "not_a_subscription" });
  });
  it("gives each signed transaction its own idempotency key", () => {
    const a = mapTransaction(tx(), NOW, null); const b = mapTransaction(tx({ signedDate: NOW + 1 }), NOW, null);
    expect(a.ok && b.ok && a.event.eventId !== b.event.eventId).toBe(true);
  });
});

describe("catalogueProduct", () => {
  const known = ["personal_monthly", "vip_yearly"];
  it("is the identity unless a map says otherwise, and never invents a product", () => {
    expect(catalogueProduct("personal_monthly", undefined, known)).toBe("personal_monthly");
    expect(catalogueProduct("me.oneledger.vip.year", '{"me.oneledger.vip.year":"vip_yearly"}', known)).toBe("vip_yearly");
    expect(catalogueProduct("unknown", undefined, known)).toBeNull();
    expect(catalogueProduct("personal_monthly", "{not json", known)).toBe("personal_monthly");
    expect(catalogueProduct("x", '{"x":"business_weekly"}', known)).toBeNull();
  });
  it("treats constraint failures as permanent and everything else as retryable", () => {
    for (const code of ["22023", "23514", "23505", "42501"]) expect(isPermanentRpcFailure(code)).toBe(true);
    for (const code of [undefined, "55000", "57014", "08006"]) expect(isPermanentRpcFailure(code)).toBe(false);
  });
});

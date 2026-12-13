// Verifies Apple-signed JWS payloads (App Store Server Notifications V2 and
// StoreKit 2 signed transactions). Fails closed.
//
// A payload is accepted only when:
//   1. the header is ES256 with an x5c certificate chain,
//   2. each certificate in the chain is signed by the next,
//   3. the LAST certificate is byte-identical to a pinned Apple root,
//   4. every certificate is valid at `now`,
//   5. the leaf key verifies the signature.
// The pinned root(s) come from configuration (APPLE_ROOT_CA_PEM, one or more PEM
// blocks: Apple Root CA - G3 from https://www.apple.com/certificateauthority/).
// They are never taken from the payload. Apple's OCSP/OID checks on the leaf
// are NOT performed here; see docs/billing/handover.md.
import { X509Certificate } from "node:crypto";

export type JwsResult<T> = { ok: true; payload: T } | { ok: false; reason: string };

const b64uToBytes = (s: string): Uint8Array<ArrayBuffer> => {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad), (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
};
const dec = new TextDecoder();

export function parsePemBundle(pem: string): X509Certificate[] {
  const blocks = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
  return blocks.map((b) => new X509Certificate(b));
}

export async function verifyAppleJws<T>(jws: string, pinnedRoots: X509Certificate[], now: Date = new Date()): Promise<JwsResult<T>> {
  try {
    if (pinnedRoots.length === 0) return { ok: false, reason: "no_pinned_root" };
    const parts = jws.split(".");
    if (parts.length !== 3) return { ok: false, reason: "malformed" };
    const header = JSON.parse(dec.decode(b64uToBytes(parts[0])));
    if (header.alg !== "ES256" || !Array.isArray(header.x5c) || header.x5c.length < 2) return { ok: false, reason: "bad_header" };

    const chain = (header.x5c as string[]).map((c) => new X509Certificate(Uint8Array.from(atob(c), (ch) => ch.charCodeAt(0))));
    for (const c of chain) {
      if (now < new Date(c.validFrom) || now > new Date(c.validTo)) return { ok: false, reason: "cert_expired" };
    }
    for (let i = 0; i < chain.length - 1; i++) {
      if (!chain[i].verify(chain[i + 1].publicKey)) return { ok: false, reason: "chain_broken" };
    }
    const top = chain[chain.length - 1];
    if (!pinnedRoots.some((r) => r.raw.equals(top.raw))) return { ok: false, reason: "untrusted_root" };

    const key = await crypto.subtle.importKey(
      "spki", new Uint8Array(chain[0].publicKey.export({ type: "spki", format: "der" })),
      { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" }, key, b64uToBytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!valid) return { ok: false, reason: "bad_signature" };
    return { ok: true, payload: JSON.parse(dec.decode(b64uToBytes(parts[1]))) as T };
  } catch {
    return { ok: false, reason: "malformed" };
  }
}

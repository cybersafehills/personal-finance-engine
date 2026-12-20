import "server-only";
import {
  Environment, SignedDataVerifier, VerificationException, VerificationStatus,
} from "@apple/app-store-server-library";
import { X509Certificate } from "node:crypto";
import type { AppleVerifier, JwsResult } from "./apple-types.ts";
import { claimedEnvironment, gateEnvironment } from "./apple-env.ts";

// Production Apple verification, delegated to Apple's official library (v3):
// chain to a pinned Apple root, Apple's leaf and intermediate extension OIDs,
// validity and OCSP revocation (enableOnlineChecks), bundle id, app id and
// environment. We add environment *routing and gating* only.
//
// Compatibility with genuine Apple payloads is NOT proven by this repository's
// tests (they use fakes); run scripts/verify-apple-payload.mts on a real sandbox
// payload before enabling (docs/billing/handover.md).

export type AppleVerifierConfig = {
  rootCertificatesPem: string;       // Apple Root CA - G3 (and G2 if used), PEM, public
  bundleId: string;
  appAppleId: number | null;         // required for the production environment
  allowSandbox: boolean;             // false on a production deployment unless App Review needs it
  onlineChecks: boolean;             // OCSP revocation; keep true in production
};

export const parseRootCertificates = (pem: string): Buffer[] =>
  (pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? []).map((b) => new X509Certificate(b).raw);

function reasonFor(e: unknown): { reason: string; retryable: boolean } {
  if (e instanceof VerificationException) {
    return { reason: `verification:${VerificationStatus[e.status] ?? e.status}`, retryable: e.status === VerificationStatus.RETRYABLE_VERIFICATION_FAILURE };
  }
  return { reason: "malformed", retryable: false };
}

export function createAppleVerifier(cfg: AppleVerifierConfig): AppleVerifier {
  const roots = parseRootCertificates(cfg.rootCertificatesPem);
  const cache = new Map<string, SignedDataVerifier>();
  const forEnv = (claimed: "Production" | "Sandbox" | null): SignedDataVerifier | string => {
    const gate = gateEnvironment(claimed, { hasRoots: roots.length > 0, allowSandbox: cfg.allowSandbox, hasAppAppleId: cfg.appAppleId !== null });
    if (gate !== "ok" || claimed === null) return gate === "ok" ? "unknown_environment" : gate;
    let v = cache.get(claimed);
    if (!v) {
      v = new SignedDataVerifier(roots, cfg.onlineChecks, claimed === "Production" ? Environment.PRODUCTION : Environment.SANDBOX,
        cfg.bundleId, claimed === "Production" ? cfg.appAppleId ?? undefined : undefined);
      cache.set(claimed, v);
    }
    return v;
  };
  const run = async (jws: string, f: (v: SignedDataVerifier) => Promise<unknown>): Promise<JwsResult<unknown>> => {
    const v = forEnv(claimedEnvironment(jws));
    if (typeof v === "string") return { ok: false, reason: v };
    try {
      return { ok: true, payload: await f(v) };
    } catch (e) {
      return { ok: false, ...reasonFor(e) };
    }
  };
  return {
    notification: (jws) => run(jws, (v) => v.verifyAndDecodeNotification(jws)),
    transaction: (jws) => run(jws, (v) => v.verifyAndDecodeTransaction(jws)),
    renewal: (jws) => run(jws, (v) => v.verifyAndDecodeRenewalInfo(jws)),
  };
}

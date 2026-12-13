// Verification results shared by the Apple verifier, the pipeline and tests.
export type JwsResult<T> = { ok: true; payload: T } | { ok: false; reason: string; retryable?: boolean };

/**
 * Verifies Apple-signed data. The production implementation wraps Apple's official
 * App Store Server Library (apple-verifier.ts); tests inject fakes. Implementations
 * must validate the certificate chain, Apple's extension OIDs, validity and
 * revocation, the bundle id, the app id and the environment.
 */
export interface AppleVerifier {
  notification(jws: string): Promise<JwsResult<unknown>>;
  transaction(jws: string): Promise<JwsResult<unknown>>;
  renewal(jws: string): Promise<JwsResult<unknown>>;
}

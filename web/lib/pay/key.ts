// The request id sent with "prepare payment". The server dedupes on it, so a
// double tap or a retry returns the same intent. It must change whenever what
// is being asked changes (amount, receiver or paying account): reusing an old id
// for an edited amount would silently return the OLD intent. Ported from the
// phone app (features/pay/key.ts). PURE.

/**
 * Hands back the same id for the same request and a fresh one when the request
 * changes. The fingerprint is whatever identifies "what is being asked".
 */
export function createKeyTracker(make: () => string = () => crypto.randomUUID()) {
  let lastFingerprint: string | null = null;
  let lastKey: string | null = null;
  return {
    keyFor(fingerprint: string): string {
      if (lastKey === null || fingerprint !== lastFingerprint) {
        lastKey = make();
        lastFingerprint = fingerprint;
      }
      return lastKey;
    },
  };
}

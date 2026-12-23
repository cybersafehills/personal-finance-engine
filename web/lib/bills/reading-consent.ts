// A bill may be read by an outside AI service only when the person who uploaded
// it has said yes. The switches in gate.ts turn the feature on; this decides
// whose documents may leave. No screen records a yes in 1.0, so with a real
// provider nothing is sent. Pure, so it is unit-testable with deno.

import type { ExtractionProviderName } from "./extraction/types.ts";

/** In the uploader's auth user_metadata: when they agreed (ISO time). Only they can write it. */
export const BILL_READING_CONSENT_KEY = "bill_reading_consent_at";

declare const granted: unique symbol;
/** Proof that the rule was applied. `classifyAndExtract` cannot be called without one. */
export type BillReadingAllowed = { readonly [granted]: true };

/** null means the document must not be sent. The mock provider sends nothing anywhere. */
export function allowBillReading(
  provider: ExtractionProviderName,
  uploaderMetadata: unknown,
): BillReadingAllowed | null {
  const at = (uploaderMetadata as Record<string, unknown> | null | undefined)
    ?.[BILL_READING_CONSENT_KEY];
  const agreed = typeof at === "string" && Number.isFinite(Date.parse(at));
  return provider === "mock" || agreed ? ({} as BillReadingAllowed) : null;
}

/**
 * The first `limit` documents that may be read, oldest first as given. Those
 * without consent stay queued and do not hold up the others. A failed lookup
 * counts as no consent.
 */
export async function pickReadableBills<T extends { created_by: string | null }>(
  docs: T[],
  limit: number,
  provider: ExtractionProviderName,
  metadataOf: (userId: string) => Promise<unknown>,
): Promise<{ doc: T; allowed: BillReadingAllowed }[]> {
  const known = new Map<string, BillReadingAllowed | null>();
  const picked: { doc: T; allowed: BillReadingAllowed }[] = [];
  for (const doc of docs) {
    if (picked.length >= limit) break;
    const who = doc.created_by ?? "";
    if (!known.has(who)) {
      const metadata = who && provider !== "mock"
        ? await metadataOf(who).catch(() => null)
        : null;
      known.set(who, allowBillReading(provider, metadata));
    }
    const allowed = known.get(who);
    if (allowed) picked.push({ doc, allowed });
  }
  return picked;
}

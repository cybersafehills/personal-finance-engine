import { NextRequest } from "next/server";

import { appleBundleId, billingAppleEnabled } from "../../../../../../lib/billing/config";
import { parsePemBundle, verifyAppleJws } from "../../../../../../lib/billing/apple-jws";
import { processAppleClientTransaction } from "../../../../../../lib/billing/process-apple";
import { supabaseBillingStore } from "../../../../../../lib/billing/store-supabase";
import { MobileApiError, mobilePost, mobilePostOptions } from "../../../../../../lib/mobile-request";

// POST /api/mobile/billing/apple/transaction { signedTransaction }
// The app submits a StoreKit 2 signed transaction after a purchase, or one per
// current entitlement when restoring. The server verifies the Apple signature
// itself and never trusts a client-supplied plan or status. Idempotent.
export const OPTIONS = mobilePostOptions;

export function POST(request: NextRequest) {
  return mobilePost(request, "billing-apple-transaction", async (body, { userId }) => {
    if (!billingAppleEnabled()) throw new MobileApiError(404, "not_found", "Subscriptions aren't available yet.");
    const { signedTransaction } = (body ?? {}) as Record<string, unknown>;
    if (typeof signedTransaction !== "string" || signedTransaction.length > 16 * 1024) {
      throw new MobileApiError(422, "invalid_request", "That purchase couldn't be read.");
    }
    const roots = parsePemBundle(process.env.APPLE_ROOT_CA_PEM ?? "");
    const result = await processAppleClientTransaction(signedTransaction, {
      verify: (jws) => verifyAppleJws(jws, roots),
      store: supabaseBillingStore(),
      expectedBundleId: appleBundleId(),
      userId,
    });
    if (result.status === "rejected") throw new MobileApiError(422, "rejected", "That purchase couldn't be verified.");
    return { status: result.status };
  });
}

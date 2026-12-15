import { NextRequest } from "next/server";

import { appleBundleId, appleVerifierFromEnv, billingAppleEnabled } from "../../../../../../lib/billing/config";
import { processAppleClientTransaction } from "../../../../../../lib/billing/process-apple";
import { supabaseBillingStore } from "../../../../../../lib/billing/store-supabase";
import { MobileApiError, mobilePost, mobilePostOptions } from "../../../../../../lib/mobile-request";

// POST /api/mobile/billing/apple/transaction { signedTransaction }
// The app submits a StoreKit 2 signed transaction after a purchase, or one per
// current entitlement when restoring. The server verifies the Apple signature
// itself and never trusts a client-supplied plan or status. Idempotent.
/** A StoreKit transaction carries its certificate chain, so it can pass the usual 8 KB. */
const SIGNED_BODY_BYTES = 20 * 1024;
export const OPTIONS = mobilePostOptions;

export function POST(request: NextRequest) {
  return mobilePost(request, "billing-apple-transaction", async (body, { userId }) => {
    if (!billingAppleEnabled()) throw new MobileApiError(404, "not_found", "Subscriptions aren't available yet.");
    const { signedTransaction } = (body ?? {}) as Record<string, unknown>;
    if (typeof signedTransaction !== "string" || signedTransaction.length > 16 * 1024) {
      throw new MobileApiError(422, "invalid_request", "That purchase couldn't be read.");
    }
    const verify = appleVerifierFromEnv();
    if (!verify) throw new MobileApiError(503, "not_configured", "Subscriptions aren't available yet.");
    const result = await processAppleClientTransaction(signedTransaction, {
      verify,
      store: supabaseBillingStore(),
      expectedBundleId: appleBundleId(),
      userId,
    });
    if (result.status === "rejected" && result.reason === "intent_belongs_to_another_user") {
      throw new MobileApiError(409, "belongs_to_another_account", "This Apple subscription belongs to a different OneLedger account. Sign in to that account to use it.");
    }
    if (result.status === "rejected") throw new MobileApiError(422, "rejected", "That purchase couldn't be verified.");
    return { status: result.status, detail: result.detail };
  }, SIGNED_BODY_BYTES);
}

import { NextRequest } from "next/server";

import { appleBundleId, appleVerifierFromEnv, creditPurchasesAppleEnabled } from "../../../../../../lib/billing/config";
import { isCreditsEnabled } from "../../../../../../lib/credits/server";
import { supabaseCreditPurchaseStore } from "../../../../../../lib/credits/purchase-store";
import { processApplePackTransaction, purchaseRefusalMessage } from "../../../../../../lib/credits/purchases";
import { MobileApiError, mobilePost, mobilePostOptions } from "../../../../../../lib/mobile-request";

// POST /api/mobile/credits/apple/transaction { signedTransaction }
// The app submits the StoreKit 2 signed transaction of a credit pack it just bought (or an unfinished
// one from before). The server verifies Apple's signature with the subscription verifier, checks the
// transaction names the caller (appAccountToken = their user id) and grants one purchased lot per
// Apple transaction id (credit_purchase_grant; idempotent). The app finishes the transaction only on
// a 200: {status: granted | duplicate | refunded, credits, balance}. Anything else leaves it
// unfinished, so Apple hands it back and nothing paid for is lost:
//   409 belongs_to_another_account, 422 rejected (unreadable), 503 not_added_yet (credits, purchases,
//   sandbox or the pack switched off, or an unknown pack), 404 while CREDIT_PURCHASES_APPLE_ENABLED
//   or CREDITS_ENABLED is off.
const SIGNED_BODY_BYTES = 20 * 1024;
export const OPTIONS = mobilePostOptions;

export function POST(request: NextRequest) {
  return mobilePost(request, "credits-apple-transaction", async (body, { userId }) => {
    if (!creditPurchasesAppleEnabled() || !isCreditsEnabled()) throw new MobileApiError(404, "not_found", "Credits can't be bought yet.");
    const { signedTransaction } = (body ?? {}) as Record<string, unknown>;
    if (typeof signedTransaction !== "string" || signedTransaction.length > 16 * 1024) {
      throw new MobileApiError(422, "invalid_request", "That purchase couldn't be read.");
    }
    const verify = appleVerifierFromEnv();
    if (!verify) throw new MobileApiError(503, "not_configured", "Credits can't be bought yet.");
    const result = await processApplePackTransaction(signedTransaction, {
      verify, store: supabaseCreditPurchaseStore(), expectedBundleId: appleBundleId(), userId,
    });
    if (result.status === "rejected") throw new MobileApiError(422, "rejected", "That purchase couldn't be verified.");
    if (result.status === "refused") {
      if (result.reason === "belongs_to_another_account") throw new MobileApiError(409, "belongs_to_another_account", purchaseRefusalMessage(result.reason));
      throw new MobileApiError(503, "not_added_yet", purchaseRefusalMessage(result.reason));
    }
    return { status: result.status, credits: result.credits, balance: result.balance };
  }, SIGNED_BODY_BYTES);
}

import { NextRequest } from "next/server";

import { isCreditsEnabled } from "../../../../../../lib/credits/server";
import { supabaseCreditPurchaseStore } from "../../../../../../lib/credits/purchase-store";
import { processGooglePackPurchase } from "../../../../../../lib/credits/providers/google-play";
import { purchaseRefusalMessage } from "../../../../../../lib/credits/purchases";
import { MobileApiError, mobilePost, mobilePostOptions } from "../../../../../../lib/mobile-request";

// POST /api/mobile/credits/google/purchase { productId, purchaseToken } - a Google Play purchase of a
// credit pack. PREPARED, NOT LIVE: 404 unless CREDIT_PURCHASES_GOOGLE_ENABLED and CREDITS_ENABLED
// are "true", then 503 not_configured until the Play credentials exist and the verifier is written
// (lib/credits/providers/google-play.ts). Once live it answers like the Apple route: 200 means the
// app may consume the purchase; anything else leaves it unconsumed.
export const OPTIONS = mobilePostOptions;

export function POST(request: NextRequest) {
  return mobilePost(request, "credits-google-purchase", async (body, { userId }) => {
    if (process.env.CREDIT_PURCHASES_GOOGLE_ENABLED !== "true" || !isCreditsEnabled()) {
      throw new MobileApiError(404, "not_found", "Credits can't be bought yet.");
    }
    const { productId, purchaseToken } = (body ?? {}) as Record<string, unknown>;
    if (typeof productId !== "string" || typeof purchaseToken !== "string" || productId.length > 100 || purchaseToken.length > 4096) {
      throw new MobileApiError(422, "invalid_request", "That purchase couldn't be read.");
    }
    const result = await processGooglePackPurchase({ productId, purchaseToken }, { env: process.env, store: supabaseCreditPurchaseStore(), userId });
    if (result.status === "not_configured") throw new MobileApiError(503, "not_configured", "Credits can't be bought yet.");
    if (result.status === "not_granted" || result.status === "rejected") throw new MobileApiError(422, "rejected", "That purchase couldn't be verified.");
    if (result.status === "refused") {
      if (result.reason === "belongs_to_another_account") throw new MobileApiError(409, "belongs_to_another_account", purchaseRefusalMessage(result.reason));
      throw new MobileApiError(503, "not_added_yet", purchaseRefusalMessage(result.reason));
    }
    return { status: result.status, credits: result.credits, balance: result.balance };
  });
}

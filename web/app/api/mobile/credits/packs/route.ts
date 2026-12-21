import { NextRequest } from "next/server";

import { appleVerifierFromEnv, creditPurchasesAppleEnabled } from "../../../../../lib/billing/config";
import { isCreditsEnabled } from "../../../../../lib/credits/server";
import { supabaseCreditPurchaseStore } from "../../../../../lib/credits/purchase-store";
import { MobileApiError, mobileGet, mobileOptions } from "../../../../../lib/mobile-request";

// GET /api/mobile/credits/packs?provider=apple - the credit packs the app may sell now, and every
// pack product id of that store (active or not) so the app can re-send an unfinished purchase.
// Answers {on, packs: [{productId, credits, label}], productIds}. Everything empty (and on:false)
// unless CREDITS_ENABLED, CREDIT_PURCHASES_APPLE_ENABLED and APPLE_ROOT_CA_PEM are all set; the
// database adds its own switches (credit_controls, credit_purchase_controls) and returns only active
// packs. The catalogue is empty until the owner decides pack sizes and prices.

export const OPTIONS = mobileOptions;

const OFF = { on: false, packs: [], productIds: [] };

export function GET(request: NextRequest) {
  return mobileGet(request, "credit-packs", async () => {
    if (request.nextUrl.searchParams.get("provider") !== "apple") throw new MobileApiError(400, "invalid_request", "Unknown store.");
    if (!isCreditsEnabled() || !creditPurchasesAppleEnabled() || !appleVerifierFromEnv()) return OFF;
    const sale = await supabaseCreditPurchaseStore().packsForSale("apple");
    return sale.on ? sale : { ...OFF, productIds: sale.productIds };
  });
}

import { NextRequest } from "next/server";

import { billingAppleEnabled } from "../../../../../lib/billing/config";
import { isProductKey, productByKey } from "../../../../../shared/billing/products";
import { MobileApiError, mobilePost, mobilePostOptions } from "../../../../../lib/mobile-request";
import { isUuid } from "../../../../../lib/mobile-pay";
import { supabaseSession } from "../../../../../lib/supabase-session-server";

// POST /api/mobile/billing/intents { workspaceId, productKey }
// Mints the appAccountToken the app passes to StoreKit so the server can tie a
// verified purchase to a workspace without trusting the client. Only an active
// owner of the workspace may start a subscription for it. It does not start a
// purchase, charge anything or grant access.
export const OPTIONS = mobilePostOptions;

export function POST(request: NextRequest) {
  return mobilePost(request, "billing-intent", async (body) => {
    if (!billingAppleEnabled()) throw new MobileApiError(404, "not_found", "Subscriptions aren't available yet.");
    const { workspaceId, productKey } = (body ?? {}) as Record<string, unknown>;
    if (!isUuid(workspaceId) || !isProductKey(productKey)) throw new MobileApiError(422, "invalid_request", "Choose a plan to continue.");
    const product = productByKey(productKey)!;
    if (product.appleRegistration !== "registered") {
      throw new MobileApiError(409, "product_unavailable", "That plan isn't available to buy yet.");
    }
    // The database enforces: signed-in owner of this Space, provider enabled, known product.
    const { data, error } = await (await supabaseSession()).rpc("create_subscription_intent", {
      p_workspace: workspaceId, p_product: productKey, p_provider: "apple",
    });
    if (error?.code === "42501") throw new MobileApiError(403, "forbidden", "Only the owner of this Space can subscribe for it.");
    if (error?.message === "already_subscribed") throw new MobileApiError(409, "already_subscribed", "This Space already has that plan.");
    if (error?.message === "space_already_subscribed_elsewhere") {
      throw new MobileApiError(409, "subscribed_elsewhere", "This Space already has a subscription through another payment method. Manage it there, or wait for it to end.");
    }
    if (error?.code === "55000") throw new MobileApiError(404, "not_found", "Subscriptions aren't available yet.");
    if (error) throw error;
    return { appAccountToken: data as string, appleProductId: product.appleProductId };
  });
}

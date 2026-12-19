import { NextRequest } from "next/server";

import { appleBundleId, appleVerifierFromEnv, billingAppleEnabled } from "../../../../../lib/billing/config";
import { appleAccountInUse } from "../../../../../lib/billing/process-apple";
import { supabaseBillingStore } from "../../../../../lib/billing/store-supabase";
import { supabaseServer } from "../../../../../lib/supabase-server";
import { isProductKey, productByKey } from "../../../../../shared/billing/products";
import { MobileApiError, mobilePost, mobilePostOptions } from "../../../../../lib/mobile-request";
import { isUuid } from "../../../../../lib/mobile-pay";
import { supabaseSession } from "../../../../../lib/supabase-session-server";

// POST /api/mobile/billing/intents { workspaceId, productKey, currentTransaction? }
// Mints the appAccountToken the app passes to StoreKit so the server can tie a
// verified purchase to a workspace without trusting the client. Only an active
// owner of the workspace may start a subscription for it. It does not start a
// purchase, charge anything or grant access. `currentTransaction` is the app's latest StoreKit
// transaction, if any: it lets us refuse BEFORE Apple charges someone whose Apple Account already
// pays for a different Space or OneLedger account.
/** A StoreKit transaction carries its certificate chain, so it can pass the usual 8 KB. */
const SIGNED_BODY_BYTES = 20 * 1024;
export const OPTIONS = mobilePostOptions;

export function POST(request: NextRequest) {
  return mobilePost(request, "billing-intent", async (body, { userId }) => {
    if (!billingAppleEnabled()) throw new MobileApiError(404, "not_found", "Subscriptions aren't available yet.");
    const { workspaceId, productKey, currentTransaction } = (body ?? {}) as Record<string, unknown>;
    if (!isUuid(workspaceId) || !isProductKey(productKey)) throw new MobileApiError(422, "invalid_request", "Choose a plan to continue.");
    const product = productByKey(productKey)!;
    if (product.appleRegistration !== "registered" || product.interval === "weekly") {
      throw new MobileApiError(409, "product_unavailable", "That plan isn't available to buy yet.");
    }
    const verify = appleVerifierFromEnv();
    // Without a verifier a payment could be taken but never confirmed, so nothing may be sold.
    if (!verify) throw new MobileApiError(404, "not_found", "Subscriptions aren't available yet.");
    // Nor while verified purchases are not allowed to change a Space's plan: Apple would charge
    // and OneLedger would grant nothing.
    const { data: controls } = await supabaseServer().from("subscription_provider_controls")
      .select("enabled, reconcile_entitlements").eq("provider", "apple").maybeSingle();
    if (!controls?.enabled || !controls?.reconcile_entitlements) throw new MobileApiError(404, "not_found", "Subscriptions aren't available yet.");
    if (typeof currentTransaction === "string" && currentTransaction.length <= 16 * 1024
      && await appleAccountInUse(currentTransaction, { verify, store: supabaseBillingStore(), expectedBundleId: appleBundleId(), userId, workspaceId })) {
      throw new MobileApiError(409, "apple_account_in_use", "Your Apple Account already pays for a plan in another Space or OneLedger account. Cancel that one first, or use a different Apple Account.");
    }
    // The database enforces: signed-in owner of this Space, provider enabled, known product.
    const { data, error } = await (await supabaseSession()).rpc("create_subscription_intent", {
      p_workspace: workspaceId, p_product: productKey, p_provider: "apple",
    });
    if (error?.code === "42501") throw new MobileApiError(403, "forbidden", "Only the owner of this Space can subscribe for it.");
    if (error?.message === "plan_space_type_unavailable") throw new MobileApiError(409, "plan_space_type_unavailable", "Choose Business in an Organization Space or Personal Plus in a Personal or Household Space.");
    if (error?.message === "plan_product_unavailable") throw new MobileApiError(409, "product_unavailable", "That interval is no longer offered for new subscriptions.");
    if (error?.message === "already_subscribed") throw new MobileApiError(409, "already_subscribed", "This Space already has that plan.");
    if (error?.message === "access_already_granted") {
      throw new MobileApiError(409, "access_already_granted", "This Space already has this plan free of charge, so there is nothing to buy. Nothing was charged.");
    }
    if (error?.message === "space_already_subscribed_elsewhere") {
      throw new MobileApiError(409, "subscribed_elsewhere", "This Space already has a subscription through another payment method. Manage it there, or wait for it to end.");
    }
    if (error?.code === "55000") throw new MobileApiError(404, "not_found", "Subscriptions aren't available yet.");
    if (error) throw error;
    return { appAccountToken: data as string, appleProductId: product.appleProductId };
  }, SIGNED_BODY_BYTES);
}

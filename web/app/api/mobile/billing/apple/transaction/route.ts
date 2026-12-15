import { NextRequest } from "next/server";

import { MobileApiError, mobilePost, mobilePostOptions } from "../../../../../../lib/mobile-request";
import { mapTransaction, type AppleTransaction, type SubscriptionStatus } from "../../../../../../lib/billing/apple";
import { appleConfig, applyAppleEvent, verifySigned } from "../../../../../../lib/billing/apple-server";
import { supabaseServer } from "../../../../../../lib/supabase-server";

// POST /api/mobile/billing/apple/transaction   { signedTransaction: "<StoreKit 2 JWS>" }
// Called by the app right after a purchase and from Restore Purchases. The server verifies
// Apple's signature itself; the client's word that it paid is never trusted. The Space is
// the one in the purchase intent whose id the app set as the transaction's appAccountToken,
// and that intent must belong to the caller. Dark: 404 unless the mobile API is on, 503
// until Apple is configured and the database control for 'apple' is enabled.
export const OPTIONS = mobilePostOptions;

export function POST(request: NextRequest) {
  return mobilePost(request, "billing-apple-transaction", async (body, ctx) => {
    const config = appleConfig();
    if (!config) throw new MobileApiError(503, "billing_unavailable", "Subscriptions aren't available yet.");
    const signed = (body as { signedTransaction?: unknown } | null)?.signedTransaction;
    const verified = verifySigned<AppleTransaction>(signed, config);
    if (!verified.ok) throw new MobileApiError(422, "invalid_purchase", "We couldn't verify that purchase with Apple.");

    const db = supabaseServer();
    const ref = verified.value.originalTransactionId;
    let existing: SubscriptionStatus | null = null;
    if (ref) {
      const { data } = await db.from("verified_subscriptions").select("status").eq("provider", "apple").eq("provider_subscription_id", ref).maybeSingle();
      existing = (data?.status as SubscriptionStatus | undefined) ?? null;
    }
    const mapped = mapTransaction(verified.value, Date.now(), existing);
    if (!mapped.ok) throw new MobileApiError(422, "invalid_purchase", "That purchase can't be applied to a plan.");
    const intentId = mapped.event.intentId;
    if (!intentId) throw new MobileApiError(422, "unattributed_purchase", "This purchase isn't linked to a OneLedger Space.");
    const { data: intent } = await db.from("subscription_purchase_intents").select("user_id").eq("id", intentId).eq("provider", "apple").maybeSingle();
    // A purchase made by someone else, or for an unknown intent, is the same answer.
    if (!intent || intent.user_id !== ctx.userId) throw new MobileApiError(403, "not_your_purchase", "This purchase belongs to another account.");

    const outcome = await applyAppleEvent(mapped.event, intentId, config);
    if (outcome.kind === "unavailable") throw new MobileApiError(503, "billing_unavailable", "Subscriptions aren't available yet.");
    if (outcome.kind === "error") throw new MobileApiError(503, "try_again", "We couldn't confirm your purchase. Nothing was lost; try Restore Purchases.");
    if (outcome.kind === "permanent") {
      const message = outcome.code === "23514" ? "A free trial was already used on this Apple account." : "We couldn't apply this purchase to your Space. Contact support and we will fix it.";
      throw new MobileApiError(409, "not_applied", message);
    }
    return { outcome: outcome.kind, status: mapped.event.status, periodEnd: mapped.event.periodEnd };
  });
}

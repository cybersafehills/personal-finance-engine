import { NextRequest } from "next/server";

import { isUuid } from "../../../../../lib/mobile-pay";
import {
  MobileApiError,
  mobilePost,
  mobilePostOptions,
  mobileSessionFresh,
} from "../../../../../lib/mobile-request";
import { createPaymentIntent } from "../../../../../lib/pay/create-intent";
import { isAssistedPayEnabled, paymentSessionFreshnessMinutes } from "../../../../../lib/pay/gate";
import { loadMobileIntent } from "../../../../../lib/pay/mobile-intent";
import { hashToken, isValidToken } from "../../../../../lib/payment-requests/payment-request";
import { isPaymentRequestsEnabled } from "../../../../../lib/payment-requests/public-view";
import { resolvePaymentRequestToken } from "../../../../../lib/payment-requests/resolve";
import { getActiveWorkspaceId } from "../../../../../lib/queries";
import { supabaseSession } from "../../../../../lib/supabase-session-server";
import { loadPhotoShare } from "../../../../../lib/transfer-photos/server";

// POST /api/mobile/payment-requests/pay { token, idempotencyKey }
// A signed-in user prepares their own payment of someone's payment request.
// NON-CUSTODIAL: the result is a draft intent and the USSD hand-off, as for any
// other assisted payment. Amount and recipient come from the request (the
// database overwrites anything else); no recipient, sender or avatar field is
// read from the body. The token travels in the body, never in a URL.

export const OPTIONS = mobilePostOptions;

export function POST(request: NextRequest) {
  return mobilePost(request, "payment-request-pay", async (body, { token: accessToken }) => {
    const workspaceId = await getActiveWorkspaceId();
    const requests = { PAYMENT_REQUESTS_ENABLED: process.env.PAYMENT_REQUESTS_ENABLED };
    if (!isPaymentRequestsEnabled(requests) || !isAssistedPayEnabled(workspaceId)) {
      throw new MobileApiError(404, "not_found", "Paying requests isn't available yet.");
    }
    const { token, idempotencyKey } = (body ?? {}) as Record<string, unknown>;
    if (!isValidToken(token) || !isUuid(idempotencyKey)) {
      throw new MobileApiError(422, "invalid_request", "That isn't a payment request link.");
    }

    const resolved = await resolvePaymentRequestToken(token);
    if (resolved.kind === "unavailable") throw new Error("resolve failed");
    const view = resolved.kind === "found" ? resolved.view : null;
    if (!view?.destination || view.currency !== "RWF") {
      throw new MobileApiError(422, "unavailable", "That payment request is no longer open.");
    }
    const merchant = view.destination.type === "merchant_code";

    const created = await createPaymentIntent({
      supabase: await supabaseSession(),
      workspaceId,
      paymentRequestTokenHash: await hashToken(token),
      input: {
        paymentType: merchant ? "pay_merchant" : "pay_person",
        amountMinor: Number(view.amountMinor),
        // The seeded merchant-pay code is MTN only (same rule as /r/<token>).
        provider: merchant ? "mtn" : undefined,
        recipientName: view.recipientDisplay,
        recipientMsisdn: merchant ? undefined : view.destination.value,
        merchantCode: merchant ? view.destination.value : undefined,
        idempotencyKey,
      },
      sessionFresh: mobileSessionFresh(accessToken, paymentSessionFreshnessMinutes()),
    });
    if (!created.ok) throw new MobileApiError(422, "could_not_prepare", created.error);

    const intent = await loadMobileIntent(created.id);
    if (!intent) throw new Error("prepared intent not readable");
    return { intent, existed: created.existed === true, photoShare: await loadPhotoShare(created.id) };
  });
}

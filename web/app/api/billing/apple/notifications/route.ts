import { NextRequest, NextResponse } from "next/server";

import { reportServerError } from "../../../../../lib/errors/server";
import { appleBundleId, appleVerifierFromEnv, billingAppleEnabled, creditPurchasesAppleEnabled } from "../../../../../lib/billing/config";
import { supabaseCreditPurchaseStore } from "../../../../../lib/credits/purchase-store";
import { processAppleNotification } from "../../../../../lib/billing/process-apple";
import { supabaseBillingStore } from "../../../../../lib/billing/store-supabase";

// POST /api/billing/apple/notifications - App Store Server Notifications V2.
// Dark: 404 unless BILLING_APPLE_ENABLED=true or CREDIT_PURCHASES_APPLE_ENABLED=true. Credit-pack
// notifications (refunds, revokes, one-time charges) go to the credits ledger whatever the switches
// say, so a refund is always honoured; subscription notifications are ignored while billing is off. Authentication IS the Apple JWS
// signature, verified by Apple's official library (chain pinned to APPLE_ROOT_CA_PEM, OIDs, OCSP, bundle, environment), checked before anything is parsed
// or stored. A bad signature is a 401 and is never retried into a state change;
// a failure after verification is a 500 so Apple retries; replays are idempotent.
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const subscriptionsOn = billingAppleEnabled();
  if (!subscriptionsOn && !creditPurchasesAppleEnabled()) return new NextResponse(null, { status: 404 });
  const text = await request.text();
  if (text.length > 64 * 1024) return NextResponse.json({ ok: false, error: "too_large" }, { status: 413 });
  let signedPayload: unknown;
  try { signedPayload = (JSON.parse(text) as { signedPayload?: unknown }).signedPayload; } catch { /* fallthrough */ }
  if (typeof signedPayload !== "string") return NextResponse.json({ ok: false, error: "invalid_request" }, { status: 400 });

  const verify = appleVerifierFromEnv();
  if (!verify) return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });
  try {
    const result = await processAppleNotification(signedPayload, {
      verify,
      store: supabaseBillingStore(),
      expectedBundleId: appleBundleId(),
      credits: supabaseCreditPurchaseStore(),
      subscriptionsOn,
    });
    if (result.status === "rejected") {
      // Details stay in the response code only; the payload is never logged.
      return NextResponse.json({ ok: false, error: result.reason }, { status: 401 });
    }
    return NextResponse.json({ ok: true, status: result.status });
  } catch (error) {
    await reportServerError(error, { where: "billing:apple-notification" });
    return NextResponse.json({ ok: false, error: "temporary_failure" }, { status: 500 });
  }
}

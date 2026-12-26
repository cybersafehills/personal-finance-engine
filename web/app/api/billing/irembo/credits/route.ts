import { NextRequest, NextResponse } from "next/server";

import { reportServerError } from "../../../../../lib/errors/server";
import { supabaseCreditPurchaseStore } from "../../../../../lib/credits/purchase-store";
import { processIremboPayWebhook } from "../../../../../lib/credits/providers/irembo-pay";

// POST /api/billing/irembo/credits - IremboPay webhook for credit packs bought on the web.
// PREPARED, NOT LIVE: 404 unless CREDIT_PURCHASES_IREMBO_ENABLED is "true", then 503 not_configured
// until IremboPay's API and webhook signature are known and the gateway is written
// (lib/credits/providers/irembo-pay.ts). The signature is checked before anything is parsed.
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (process.env.CREDIT_PURCHASES_IREMBO_ENABLED !== "true") return new NextResponse(null, { status: 404 });
  const raw = await request.text();
  if (raw.length > 64 * 1024) return NextResponse.json({ ok: false, error: "too_large" }, { status: 413 });
  try {
    const result = await processIremboPayWebhook(raw, request.headers, { env: process.env, store: supabaseCreditPurchaseStore() });
    if (result.status === "not_configured") return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });
    if (result.status === "not_granted" && result.reason === "bad_signature") return NextResponse.json({ ok: false, error: "bad_signature" }, { status: 401 });
    return NextResponse.json({ ok: true, status: result.status });
  } catch (error) {
    await reportServerError(error, { where: "billing:irembo-credits" });
    return NextResponse.json({ ok: false, error: "temporary_failure" }, { status: 500 });
  }
}

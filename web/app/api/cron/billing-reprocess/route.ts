import { NextRequest, NextResponse } from "next/server";

import { appleBundleId, appleVerifierFromEnv, billingReprocessEnabled } from "../../../../lib/billing/config";
import { reprocessParked } from "../../../../lib/billing/process-apple";
import { supabaseBillingStore } from "../../../../lib/billing/store-supabase";
import { isAuthorizedCronRequest } from "../../../../lib/cron-auth";

// Re-applies parked billing payloads (verified Apple payloads that could not be applied).
// DARK: no-op unless BILLING_REPROCESS_ENABLED=true. Re-verifies every payload; never edits state directly.
export async function POST(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!billingReprocessEnabled()) return NextResponse.json({ skipped: "disabled" });
  const verify = appleVerifierFromEnv();
  if (!verify) return NextResponse.json({ skipped: "not_configured" });
  const result = await reprocessParked({ verify, store: supabaseBillingStore(), expectedBundleId: appleBundleId() });
  return NextResponse.json(result);
}

import { NextRequest, NextResponse } from "next/server";

import { appleBundleId, appleVerifierFromEnv, billingReprocessEnabled } from "../../../../lib/billing/config";
import { reprocessParked } from "../../../../lib/billing/process-apple";
import { supabaseBillingStore } from "../../../../lib/billing/store-supabase";
import { isAuthorizedCronRequest } from "../../../../lib/cron-auth";
import { supabaseServer } from "../../../../lib/supabase-server";

// Re-applies parked billing payloads (verified Apple payloads that could not be applied).
// DARK: no-op unless BILLING_REPROCESS_ENABLED=true. Re-verifies every payload; never edits state directly.
// Also runs the unresolved-event escalation (flag at 30 days, review at 90), so no extra worker is needed.
export async function POST(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!billingReprocessEnabled()) return NextResponse.json({ skipped: "disabled" });
  const verify = appleVerifierFromEnv();
  if (!verify) return NextResponse.json({ skipped: "not_configured" });
  const result = await reprocessParked({ verify, store: supabaseBillingStore(), expectedBundleId: appleBundleId() });
  // Operational escalation of events still unresolved after 30 / 90 days. Only stamps and audits; it never
  // deletes, scrubs or resolves anything. Best-effort: a failure here must not hide the reprocess result.
  const { data: escalation, error } = await supabaseServer().rpc("billing_escalate_unresolved");
  return NextResponse.json({ ...result, escalation: error ? { error: error.code ?? "failed" } : escalation });
}

import { AppStoreServerAPIClient, Environment } from "@apple/app-store-server-library";
import { NextRequest, NextResponse } from "next/server";

import { reconcile } from "../../../../shared/billing/reconcile";
import { fetchAppleStatuses } from "../../../../lib/billing/apple-status";
import { appleBundleId, appleVerifierFromEnv, billingReconcileEnabled } from "../../../../lib/billing/config";
import { supabaseBillingStore } from "../../../../lib/billing/store-supabase";
import { isAuthorizedCronRequest } from "../../../../lib/cron-auth";
import { supabaseServer } from "../../../../lib/supabase-server";
import { reportServerError } from "../../../../lib/errors/server";

// Compares our verified subscriptions with Apple's own records (Get All Subscription Statuses).
// REPORT ONLY: a discrepancy becomes an audit row flagged for review; state is corrected only
// through notifications or the verified client-submission path, never from here.
// DARK: no-op unless BILLING_RECONCILE_ENABLED=true and the App Store Server API credentials exist.
const BATCH = 100;

export async function POST(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!billingReconcileEnabled()) return NextResponse.json({ skipped: "disabled" });
  const { APPLE_IAP_KEY_P8: key, APPLE_IAP_KEY_ID: keyId, APPLE_IAP_ISSUER_ID: issuer } = process.env;
  const verify = appleVerifierFromEnv();
  if (!key || !keyId || !issuer || !verify) return NextResponse.json({ skipped: "not_configured" });

  const db = supabaseServer();
  const { data, error } = await db.from("verified_subscriptions")
    .select("provider,provider_subscription_id,status,product_id,period_end,environment")
    .eq("provider", "apple").in("status", ["trialing", "active", "past_due", "cancelled"])
    .order("updated_at", { ascending: true }).limit(BATCH);
  if (error) {
    await reportServerError(new Error("read_failed"), { where: "cron:billing-reconcile" });
    return NextResponse.json({ error: "read_failed" }, { status: 500 });
  }

  // Each row is checked against the Apple environment it was verified in, never the other one;
  // sandbox rows are skipped entirely unless sandbox is explicitly allowed on this deployment.
  const allowSandbox = process.env.BILLING_APPLE_ALLOW_SANDBOX === "true";
  const clients: Partial<Record<"production" | "sandbox", AppStoreServerAPIClient>> = {};
  const clientFor = (e: "production" | "sandbox") =>
    (clients[e] ??= new AppStoreServerAPIClient(key, keyId, issuer, appleBundleId(), e === "sandbox" ? Environment.SANDBOX : Environment.PRODUCTION));
  const store = supabaseBillingStore();
  let discrepancies = 0, errors = 0;
  for (const row of data ?? []) {
    if (row.environment === "sandbox" && !allowSandbox) continue;
    const client = clientFor(row.environment === "sandbox" ? "sandbox" : "production");
    const local = [{
      provider: "apple" as const, subscriptionRef: row.provider_subscription_id, status: row.status,
      productKey: row.product_id, periodEnd: row.period_end ? new Date(row.period_end).toISOString() : null,
    }];
    try {
      const remote = await fetchAppleStatuses({ client, verify, now: new Date() }, row.provider_subscription_id);
      for (const d of reconcile(local, remote.filter((r) => r.subscriptionRef === row.provider_subscription_id))) {
        discrepancies++;
        await store.audit({ originalTransactionId: d.subscriptionRef, action: `reconcile:${d.kind}`, detail: { local: d.local ?? null, remote: d.remote ?? null, needs_review: true } });
      }
    } catch (e) {
      // The first only: when Apple is down, every row fails the same way.
      if (errors === 0) await reportServerError(e, { where: "cron:billing-reconcile" });
      errors++;
      await store.audit({ originalTransactionId: row.provider_subscription_id, action: "reconcile:api_error",
        detail: { http: (e as { httpStatusCode?: number }).httpStatusCode ?? null, needs_review: false } });
    }
  }
  return NextResponse.json({ checked: data?.length ?? 0, discrepancies, errors });
}

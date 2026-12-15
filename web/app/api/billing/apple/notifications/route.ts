import { NextRequest, NextResponse } from "next/server";

import { mapNotification } from "../../../../../lib/billing/apple";
import { appleConfig, applyAppleEvent, decodeNotification } from "../../../../../lib/billing/apple-server";

// App Store Server Notifications V2 receiver. Set the URL in App Store Connect
// (App Information > App Store Server Notifications; production and sandbox URLs).
//
// Dark by default: 503 until APPLE_IAP_ROOT_CERT_PEM is set AND the database control for
// 'apple' is enabled (the RPC refuses otherwise). Apple retries on any non-2xx, so:
//   - unsigned / forged / wrong-app data   -> 400 (never applied)
//   - provider off or not configured       -> 503 (Apple retries later)
//   - data that can never apply            -> 200 (logged by code only), no retry storm
//   - transient database failure           -> 500 (retry)
// The body, tokens and transaction ids are never logged.
export async function POST(request: NextRequest) {
  const config = appleConfig();
  if (!config) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid_request" }, { status: 400 }); }
  const decoded = decodeNotification((body as { signedPayload?: unknown } | null)?.signedPayload, config);
  if (!decoded.ok) return NextResponse.json({ error: "invalid_signature" }, { status: 400 });

  const mapped = mapNotification(decoded.value.notification, decoded.value.tx, decoded.value.renewal, Date.now());
  if (!mapped.ok) return NextResponse.json({ ok: true, ignored: mapped.reason });
  if (!mapped.event.intentId) {
    console.error("apple notification: purchase carries no appAccountToken; cannot attribute to a Space");
    return NextResponse.json({ ok: true, ignored: "unattributed" });
  }
  const outcome = await applyAppleEvent(mapped.event, mapped.event.intentId, config);
  switch (outcome.kind) {
    case "unavailable": return NextResponse.json({ error: "billing_unavailable" }, { status: 503 });
    case "error": return NextResponse.json({ error: "try_again" }, { status: 500 });
    case "permanent":
      console.error(`apple notification: not applied (${outcome.code})`);
      return NextResponse.json({ ok: true, ignored: outcome.code });
    default: return NextResponse.json({ ok: true, outcome: outcome.kind });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "../../../../lib/cron-auth";
import { supabaseServer } from "../../../../lib/supabase-server";

// Recovery for a missed store notification: expires verified subscriptions whose verified end
// date has passed and returns their Space to Free (expire_verified_subscriptions, service role).
// Only providers whose controls are enabled AND reconciling are touched, so this is a no-op
// while billing is dark. Idempotent; safe at any frequency (hourly is plenty).
// NOT YET SCHEDULED - see supabase/scheduling/README.md; call it manually first:
//   curl -X POST https://www.oneledger.me/api/cron/expire-subscriptions -H "x-report-cron-secret: $REPORT_CRON_SECRET"
export async function POST(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const { data, error } = await supabaseServer().rpc("expire_verified_subscriptions");
    if (error) {
      console.error("expire-subscriptions: rpc failed", error.message);
      return NextResponse.json({ error: "sweep failed" }, { status: 500 });
    }
    return NextResponse.json({ expired: data ?? 0 });
  } catch (err) {
    console.error("expire-subscriptions: tick failed", err);
    return NextResponse.json({ error: "sweep failed" }, { status: 500 });
  }
}

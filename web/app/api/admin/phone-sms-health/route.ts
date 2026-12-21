import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "../../../../lib/cron-auth";
import { supabaseServer } from "../../../../lib/supabase-server";

const noCache = { "cache-control": "no-store" };
export async function GET(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noCache });
  }
  const { data, error } = await supabaseServer().rpc("phone_sms_health");
  if (error || !data) return NextResponse.json({ error: "sms_health_unavailable" }, { status: 503, headers: noCache });
  return NextResponse.json(data, { status: data.severity === "critical" ? 503 : 200, headers: noCache });
}

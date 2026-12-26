import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "../../../../lib/cron-auth";
import { runPeriodSummaryTick } from "../../../../lib/period-summary";
import { reportServerError } from "../../../../lib/errors/server";

export const maxDuration = 300;

// Daily tick for the weekly and monthly summary alerts. Most days nothing is
// due. Repeating it is harmless: each person gets one alert per Space and period.
// Scheduled by hand: supabase/scheduling/activate_period_summaries.sql.
export async function POST(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const tick = await runPeriodSummaryTick();
    return NextResponse.json(tick, { status: tick.failed > 0 && tick.sent === 0 ? 500 : 200 });
  } catch (err) {
    await reportServerError(err, { where: "cron:period-summaries" });
    console.error("period-summaries: tick failed", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "tick failed" }, { status: 500 });
  }
}

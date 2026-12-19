import "server-only";
import { supabaseSession } from "./supabase-session-server";
import { supabaseServer } from "./supabase-server";
import { getActiveWorkspaceId } from "./queries";
import { generateDailyReportForCandidate, type GenerationOutcome } from "./report-generation";
import { isValidReportTimezone } from "./timezones";

export async function generateOwnDailyReport(): Promise<GenerationOutcome> {
  if (process.env.REPORT_GENERATION_ENABLED === "false") return { status: "error", message: "Report generation is temporarily unavailable." };
  const session = await supabaseSession();
  const { data: { user } } = await session.auth.getUser();
  const workspaceId = await getActiveWorkspaceId();
  if (!user || !workspaceId) return { status: "no_access" };
  const { data, error } = await session.from("report_preferences").select("*").eq("workspace_id", workspaceId).eq("user_id", user.id).maybeSingle();
  if (error) return { status: "error", message: "Could not read report preferences." };
  const timezone = data?.timezone && isValidReportTimezone(data.timezone) ? data.timezone : "Africa/Kigali";
  const now = new Date();
  // The current action creates the previous complete day. Other reports can be scheduled or requested on subsequent days.
  return generateDailyReportForCandidate(supabaseServer(), {
    id: data?.id ?? user.id, workspace_id: workspaceId, user_id: user.id, timezone,
    generation_time: data?.generation_time ?? "00:05:00", delivery_email: data?.delivery_email ?? null,
    include_ai_analysis: data?.include_ai_analysis ?? false,
    alert_large_transaction_rwf: data?.alert_large_transaction_rwf ?? null,
    alert_high_daily_spend_rwf: data?.alert_high_daily_spend_rwf ?? null,
    alert_elevated_fees_rwf: data?.alert_elevated_fees_rwf ?? null,
    alert_low_balance_rwf: data?.alert_low_balance_rwf ?? null,
    alert_sustained_negative_cashflow_days: data?.alert_sustained_negative_cashflow_days ?? null,
    alert_uncategorized_percent: data?.alert_uncategorized_percent ?? null,
  }, now);
}

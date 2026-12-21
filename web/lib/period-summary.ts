import "server-only";
import { supabaseServer } from "./supabase-server";
import { completeRows } from "./all-rows";
import { fetchSettledTransactions, toReportTransactionFacts } from "./report-generation";
import { computeFinancialSnapshot } from "./report-math";
import { resolveReportAccess } from "./report-access";
import { dueSummaryPeriods, summaryText } from "./period-summary-math";
import { isValidReportTimezone } from "./timezones";

export type PeriodSummaryTick = { checked: number; sent: number; failed: number };

type MemberRow = {
  id: string;
  user_id: string;
  workspace_id: string;
  workspaces: { name: string; kind: string; timezone: string | null; status: string };
};

/**
 * Tells each active member how last week or month went, using the same rows and
 * totals as the daily report, limited to the accounts that member may see. Safe
 * to repeat: the database keeps one alert per person, Space and period.
 */
export async function runPeriodSummaryTick(now = new Date()): Promise<PeriodSummaryTick> {
  const supabase = supabaseServer();
  const members = await completeRows<MemberRow>((after) =>
    supabase.from("workspace_memberships")
      .select("id, user_id, workspace_id, workspaces!inner(name, kind, timezone, status)")
      .eq("status", "active").eq("workspaces.status", "active")
      .gt("id", after).order("id").limit(1000)
      .overrideTypes<MemberRow[], { merge: false }>()
  );
  const tick: PeriodSummaryTick = { checked: 0, sent: 0, failed: 0 };

  for (const member of members) {
    const { workspace_id, user_id, workspaces: space } = member;
    const timeZone = space.timezone && isValidReportTimezone(space.timezone) ? space.timezone : "Africa/Kigali";
    for (const period of dueSummaryPeriods(now, timeZone)) {
      tick.checked++;
      try {
        const { data: wanted, error: wantedError } = await supabase.rpc("should_notify", {
          p_workspace_id: workspace_id, p_user_id: user_id,
          p_event_key: `report.${period.kind}`, p_channel: "in_app",
        });
        if (wantedError) throw new Error(wantedError.message);
        if (!wanted) continue;
        const access = await resolveReportAccess(supabase, workspace_id, user_id);
        if (access.status !== "allowed") continue;
        const rows = await fetchSettledTransactions(
          supabase, workspace_id, period.startUtc, period.endUtc, access.scope,
        );
        if (rows.length === 0) continue; // Nothing happened, so there is nothing to say.
        const totals = computeFinancialSnapshot(toReportTransactionFacts(rows), null, null);
        const { title, body } = summaryText(period, totals, space.kind === "personal" ? null : space.name);
        const { data, error } = await supabase.rpc("notify_period_summary", {
          p_workspace_id: workspace_id, p_user_id: user_id, p_kind: period.kind,
          p_period_start: period.startKey, p_title: title, p_body: body,
        });
        if (error) throw new Error(error.message);
        if (Number(data) > 0) tick.sent++;
      } catch (err) {
        // One person's failure never stops the rest; the next daily run retries.
        tick.failed++;
        console.error("period-summaries: one summary failed", err instanceof Error ? err.message : "unknown");
      }
    }
  }
  return tick;
}

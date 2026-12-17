import "server-only";
import { isFinancialStatementsEnabled } from "../financial-statements";
import { getActiveWorkspaceId } from "../queries";
import { reconstructStatementPeriod } from "../statement-period";
import { supabaseSession } from "../supabase-session-server";
import { isRecentMonthlyStatement } from "./home-budget";

// "Your monthly report is ready": the newest finished statement in this Space
// that covers about a month. Home never generates one.

export type HomeMonthlyReport = {
  id: string;
  periodLabel: string;
  /** Where this browser remembers that the report was opened. */
  seenKey: string;
};

export async function getHomeMonthlyReport(): Promise<HomeMonthlyReport | null> {
  if (!isFinancialStatementsEnabled()) return null;
  const workspaceId = await getActiveWorkspaceId();
  if (!workspaceId) return null;
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("statements")
    .select("id, status, period_start, period_end, timezone, generated_at")
    .eq("workspace_id", workspaceId)
    .eq("status", "ready")
    .order("generated_at", { ascending: false, nullsFirst: false })
    .limit(20);
  if (error) {
    console.error("getHomeMonthlyReport failed:", error.message);
    return null;
  }

  const now = Date.now();
  const row = (data ?? []).find((r) => isRecentMonthlyStatement(r, now));
  if (!row) return null;
  try {
    return {
      id: row.id,
      periodLabel: reconstructStatementPeriod(
        new Date(row.period_start),
        new Date(row.period_end),
        row.timezone,
      ).label,
      seenKey: `ol.monthly-report.v1.${user.id}.${workspaceId}`,
    };
  } catch {
    return null; // an unrecognised timezone: no banner rather than a wrong period
  }
}

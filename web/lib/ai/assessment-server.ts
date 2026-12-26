import "server-only";

import { supabaseServer } from "../supabase-server";
import { supabaseSession } from "../supabase-session-server";
import { getActiveWorkspace } from "../queries";
import { isValidReportTimezone } from "../timezones";
import { fetchBalanceBefore } from "../household-balance";
import { balanceScopeFor, resolveReportAccess } from "../report-access";
import { fetchSettledTransactions, toReportTransactionFacts } from "../report-generation";
import { runWithCredits } from "../credits/server";
import { requestAiText } from "./report-commentary";
import { allowPaidRequest, requestIp } from "../rate-limit-db";
import { isAiAssessmentEnabled } from "./assessment-flag";
import { ASSESSMENT_TOO_MANY, assessmentAllowed } from "./assessment-limits";
import {
  ASSESSMENT_COLUMNS,
  type AssessmentRecord,
  type AssessmentRequest,
  assessmentOutcome,
  assessmentPeriod,
  buildAssessmentPayload,
  parseAssessmentRow,
  runAssessment,
} from "./assessment";

// Server side of the on-demand AI financial assessment (pure part: ./assessment.ts).
//
// Access, in order, before any service-role read:
//   signed in -> the active Space (getActiveWorkspace only lists Spaces the caller is an active
//   member of) -> not a viewer -> resolveReportAccess re-checks the active membership with the
//   service role and returns the scope.
// Household Spaces are refused for now: their members only see their own and shared sources,
// but ai_assessments rows are readable by every member of the Space, so an assessment built from
// one member's sources would be shown to the others.
// The workspace id used for every read and the insert comes from that check, never the request.

const DEFAULT_TIMEZONE = "Africa/Kigali";
const LIST_LIMIT = 30;

export type CreateAssessmentOutcome =
  | { ok: true; duplicate: boolean; assessment: AssessmentRecord }
  | { ok: false; message: string };

const refuse = (message: string): CreateAssessmentOutcome => ({ ok: false, message });

export async function createAiAssessmentWithCredits(req: AssessmentRequest): Promise<CreateAssessmentOutcome> {
  if (!isAiAssessmentEnabled()) return refuse("AI assessments aren't available right now.");

  const session = await supabaseSession();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return refuse("Please sign in again.");

  const workspace = await getActiveWorkspace();
  if (!workspace) return refuse("Choose a Space first.");
  if (workspace.role === "viewer") return refuse("Viewers can't request an assessment in this Space.");
  if (workspace.kind === "household") return refuse("AI assessments aren't available for shared household Spaces yet.");

  const service = supabaseServer();
  let access;
  try {
    access = await resolveReportAccess(service, workspace.id, user.id);
  } catch {
    return refuse("We couldn't check your access to this Space. Nothing was charged. Please try again.");
  }
  if (access.status !== "allowed") return refuse("You don't have access to this Space.");
  // Belt and braces with the household check above: only a whole-ledger scope is assessed.
  if (access.scope.kind !== "unrestricted") return refuse("AI assessments aren't available for shared household Spaces yet.");
  const scope = access.scope;
  const workspaceId = workspace.id;

  // Shared by the website and the app: both reach the AI provider only through here.
  if (!await assessmentAllowed(allowPaidRequest, user.id, await requestIp())) return refuse(ASSESSMENT_TOO_MANY);

  const { data: profile } = await session.from("profiles").select("timezone").eq("id", user.id).maybeSingle();
  const tz = typeof profile?.timezone === "string" ? profile.timezone : "";
  const timezone = isValidReportTimezone(tz) ? tz : DEFAULT_TIMEZONE;

  const result = await runWithCredits({
    workspaceId,
    service: "ai_assessment",
    requestKey: req.clientToken,
    required: true,
    outcome: assessmentOutcome,
    run: () =>
      runAssessment({
        findExisting: async () => {
          const { data, error } = await service.from("ai_assessments").select(ASSESSMENT_COLUMNS)
            .eq("workspace_id", workspaceId).eq("client_token", req.clientToken).maybeSingle();
          if (error) throw new Error(`ai_assessments lookup failed: ${error.message}`);
          return data ? parseAssessmentRow(data) : null;
        },
        loadPayload: async () => {
          const period = assessmentPeriod(new Date(), timezone);
          const balanceScope = balanceScopeFor(scope);
          const [rows, openingBalanceRwf, closingBalanceRwf] = await Promise.all([
            // Both windows in one read: the period and the 30 days before it, for the comparison.
            fetchSettledTransactions(service, workspaceId, period.priorStartUtc, period.endUtc, scope),
            fetchBalanceBefore(service, workspaceId, period.startUtc, balanceScope),
            fetchBalanceBefore(service, workspaceId, period.endUtc, balanceScope),
          ]);
          return {
            period,
            payload: buildAssessmentPayload({
              period,
              transactions: toReportTransactionFacts(rows),
              openingBalanceRwf,
              closingBalanceRwf,
            }),
          };
        },
        callModel: requestAiText,
        store: async (row) => {
          const { data, error } = await service.from("ai_assessments").insert({
            workspace_id: workspaceId,
            created_by: user.id,
            client_token: req.clientToken,
            period_start: row.periodStart,
            period_end: row.periodEnd,
            assessment: row.assessment,
            provider: row.provider,
            model: row.model,
          }).select(ASSESSMENT_COLUMNS).maybeSingle();
          if (error) {
            if (error.code === "23505") return "conflict";
            console.error(`AI assessment: insert failed: ${error.message}`);
            return null;
          }
          return data ? parseAssessmentRow(data) : null;
        },
      }),
  });

  if ("kind" in result && result.kind === "credits") return refuse(result.message);
  if (!result.ok) return refuse(result.message);
  return { ok: true, duplicate: result.duplicate, assessment: result.assessment };
}

/** The active Space's assessments, newest first, read under the caller's session (RLS). */
export async function listAiAssessments(): Promise<AssessmentRecord[]> {
  if (!isAiAssessmentEnabled()) return [];
  const workspace = await getActiveWorkspace();
  if (!workspace) return [];
  const { data, error } = await (await supabaseSession()).from("ai_assessments").select(ASSESSMENT_COLUMNS)
    .eq("workspace_id", workspace.id).order("created_at", { ascending: false }).limit(LIST_LIMIT);
  if (error) throw new Error("ai_assessments list failed");
  return (data ?? []).map(parseAssessmentRow).filter((r): r is AssessmentRecord => r !== null);
}

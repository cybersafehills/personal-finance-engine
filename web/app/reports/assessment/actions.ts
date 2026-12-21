"use server";

import { revalidatePath } from "next/cache";
import { getCreditQuote } from "../../../lib/credits/server";
import { getActiveWorkspaceId } from "../../../lib/queries";
import { type CreateAssessmentOutcome, createAiAssessmentWithCredits } from "../../../lib/ai/assessment-server";
import { isAiAssessmentEnabled } from "../../../lib/ai/assessment-flag";
import { parseAssessmentRequest } from "../../../lib/ai/assessment";
import type { CreditQuote } from "../../../shared/credits";

// Thin "use server" wrappers. Each re-checks AI_ASSESSMENT_ENABLED; access, the period and the
// charge are all decided in lib/ai/assessment-server.ts, never from what the client sends.

/** What one assessment would cost the caller in the active Space. Null while credits are off. */
export async function assessmentCreditQuoteAction(): Promise<CreditQuote | null> {
  if (!isAiAssessmentEnabled()) return null;
  const workspaceId = await getActiveWorkspaceId();
  if (!workspaceId) return null;
  return getCreditQuote(workspaceId, "ai_assessment");
}

export async function createAssessmentAction(input: unknown): Promise<CreateAssessmentOutcome> {
  if (!isAiAssessmentEnabled()) return { ok: false, message: "AI assessments aren't available right now." };
  const req = parseAssessmentRequest(input);
  if (!req) return { ok: false, message: "Please reload the page and try again." };
  const result = await createAiAssessmentWithCredits(req);
  if (result.ok) revalidatePath("/reports/assessment");
  return result;
}

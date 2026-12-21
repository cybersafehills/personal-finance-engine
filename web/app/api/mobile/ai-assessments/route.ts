import { NextRequest } from "next/server";

import { ASSESSMENT_DISCLAIMER, parseAssessmentRequest } from "../../../../lib/ai/assessment";
import { isAiAssessmentEnabled } from "../../../../lib/ai/assessment-flag";
import { mobileGet, mobilePost, mobilePostOptions, MobileApiError } from "../../../../lib/mobile-request";

// /api/mobile/ai-assessments - the on-demand AI financial assessment for the app.
//   GET  -> the active Space's past assessments, newest first (read under the caller's token, RLS).
//   POST { clientToken: uuid } -> request one; charged only when a validated assessment is stored.
// The Space is the one the app is viewing (X-Workspace-Id, membership-checked) and the period is
// the last 30 days in the person's timezone; nothing else is taken from the body. Dark unless
// AI_ASSESSMENT_ENABLED is "true": both methods answer 404 while it is off.

export const OPTIONS = mobilePostOptions;
export const maxDuration = 60;

function enabled() {
  if (!isAiAssessmentEnabled()) throw new MobileApiError(404, "unavailable", "AI assessments aren't available right now.");
}

export function GET(request: NextRequest) {
  return mobileGet(request, "ai-assessments", async () => {
    enabled();
    const { listAiAssessments } = await import("../../../../lib/ai/assessment-server");
    return { assessments: await listAiAssessments(), disclaimer: ASSESSMENT_DISCLAIMER };
  });
}

export function POST(request: NextRequest) {
  return mobilePost(request, "ai-assessment-create", async (body) => {
    enabled();
    const input = parseAssessmentRequest(body);
    if (!input) throw new MobileApiError(400, "invalid_request", "Please try again.");
    const { createAiAssessmentWithCredits } = await import("../../../../lib/ai/assessment-server");
    return { result: await createAiAssessmentWithCredits(input), disclaimer: ASSESSMENT_DISCLAIMER };
  });
}

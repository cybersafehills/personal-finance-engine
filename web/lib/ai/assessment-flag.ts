// On-demand AI financial assessment (credits service `ai_assessment`, 20 credits). Runtime gate,
// read on the server. OFF unless AI_ASSESSMENT_ENABLED is exactly "true".
//
// While off: /reports/assessment 404s, its server actions refuse, GET and POST
// /api/mobile/ai-assessments answer 404 "unavailable", and the link on /reports is hidden. Even
// when on, nothing runs unless the credit charge succeeds (runWithCredits(..., required: true)).
export function isAiAssessmentEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.AI_ASSESSMENT_ENABLED === "true";
}

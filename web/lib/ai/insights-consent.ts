// Report figures may go to an outside AI company only when the person whose
// report it is has agreed to that company by name. The report preference turns
// AI Insights on; this decides whether anything may leave. Pure, so it is
// unit-testable with deno.

export type AiProviderName = "anthropic" | "openai";

/** In the person's auth user_metadata: which company they agreed to, and when. */
export const AI_INSIGHTS_CONSENT_KEY = "ai_insights_consent";

/** Shown as is by app versions that cannot ask. */
export const AI_INSIGHTS_CONSENT_NEEDED =
  "Update OneLedger to turn on AI Insights. It now asks before sharing your report figures.";

export const AI_INSIGHTS_NOT_INCLUDED = "AI Insights are included with Personal Plus only.";

/** Whether the Space's plan has AI Insights. "household" is the stored name of Personal Plus. */
export const aiInsightsIncluded = (
  state: { plan: string; fourPlanEnabled?: boolean },
): boolean => !state.fourPlanEnabled || state.plan === "household";

declare const granted: unique symbol;
/** Proof that the rule was applied. `generateReportCommentary` cannot be called without one. */
export type AiInsightsAllowed = { readonly [granted]: true };

/** null means the figures must not be sent. A yes to one company is not a yes to another. */
export function allowAiInsights(
  provider: AiProviderName,
  userMetadata: unknown,
): AiInsightsAllowed | null {
  const consent = (userMetadata as Record<string, unknown> | null | undefined)
    ?.[AI_INSIGHTS_CONSENT_KEY] as
      | { provider?: unknown; at?: unknown }
      | null
      | undefined;
  const agreed = consent?.provider === provider &&
    typeof consent.at === "string" && Number.isFinite(Date.parse(consent.at));
  return agreed ? ({} as AiInsightsAllowed) : null;
}

/** The same rule for a report made in the background. A failed lookup counts as no consent. */
export async function aiInsightsAllowedFor(
  provider: AiProviderName,
  metadata: () => Promise<unknown>,
): Promise<AiInsightsAllowed | null> {
  return allowAiInsights(provider, await metadata().catch(() => null));
}

/**
 * What saving the switch means. `agreedTo` is the company named in the notice
 * the person has just accepted; it is recorded only if that is the one in use.
 */
export function aiInsightsSave(
  wanted: boolean,
  agreedTo: unknown,
  provider: AiProviderName,
  userMetadata: unknown,
): "off" | "allowed" | "record" | "refused" {
  if (!wanted) return "off";
  if (agreedTo === provider) return "record";
  return allowAiInsights(provider, userMetadata) ? "allowed" : "refused";
}

// How often AI assessments can be requested. Credits already charge for each one stored; this
// stops one account or address from running up the AI provider's bill. The address limit is
// higher because mobile networks put many customers behind one address.

export const ASSESSMENT_LIMITS = {
  userHour: 5,
  userDay: 20,
  ipHour: 60,
} as const;

export const ASSESSMENT_TOO_MANY =
  "You've asked for several assessments recently. Nothing was charged. Please try again later.";

type Consume = (scope: string, subject: string, limit: number, windowSeconds: number) => Promise<boolean>;

/** True when this request may go ahead. A person over their own limit doesn't use up the address's. */
export async function assessmentAllowed(consume: Consume, userId: string, ip: string): Promise<boolean> {
  return await consume("ai-assessment-user-hour", userId, ASSESSMENT_LIMITS.userHour, 3600) &&
    await consume("ai-assessment-user-day", userId, ASSESSMENT_LIMITS.userDay, 86400) &&
    await consume("ai-assessment-ip-hour", ip, ASSESSMENT_LIMITS.ipHour, 3600);
}

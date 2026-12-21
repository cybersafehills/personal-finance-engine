import { CREDIT_LABELS, PRICING_POLICY, type CreditKind, type CreditStatus, type PublicPlanId } from "../../../../web/shared/pricing-policy";

/** The Space's plan credits plus the person's own bought and reward credits. Older servers leave it out. */
export type CreditBalanceTotals = { plan_total: number; plan_remaining: number; bought: number; remaining: number };
export type SpaceCreditStatus = CreditStatus & { balance?: CreditBalanceTotals };

/** A plan's credits a month, shared by the Space (Free 50, Personal 250, Personal Plus 1,200, Business 2,500). */
export const planMonthlyCredits = (plan: PublicPlanId): number => PRICING_POLICY[plan].planCredits;

/** The uses a plan's credits cover; the others are not listed. */
export const planCreditUses = (plan: PublicPlanId): CreditKind[] =>
  (Object.keys(CREDIT_LABELS) as CreditKind[]).filter(kind => PRICING_POLICY[plan].credits[kind] > 0);

/** Credits the person can use here: the Space's plan credits plus their own. Null when not enforced or unknown. */
export function creditsLeft(status: SpaceCreditStatus | null | undefined): number | null {
  if (!status?.enforced || !status.balance) return null;
  return status.balance.remaining;
}

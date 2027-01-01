import type { Plan } from "../../shared/plans.ts";
import { PRICING_POLICY, type PublicPlanId } from "../../shared/pricing-policy.ts";

// Words for Settings > Billing & Plan. Paid plans are sold only in the iPhone
// and iPad app, and the App Store shows the price, so no price is written on the website.

/** Where a paid plan is bought. The Terms say it without naming a store, because the Android app shows them too. */
export const WHERE_PLANS_ARE_SOLD =
  "Paid plans are sold only in the iPhone and iPad app, through the App Store. They cannot be bought on the website.";

/** Which Space each plan is for (pricing_intent_gate, migration 20270319000000). */
export const PLAN_SPACE: Record<PublicPlanId, string> = {
  free: "For any Space.",
  personal: "For any Space.",
  vip: "For a Personal or Household Space.",
  business: "For an Organization Space.",
};

/** The line under "This Space is on the ... plan". Null when free access already explains itself. */
export function planNextStep(state: { plan: Plan; granted: unknown; lookupFailed?: boolean }): string | null {
  if (state.lookupFailed) return "We couldn’t read this Space’s plan just now. Refresh the page to try again.";
  if (state.granted) return null;
  if (state.plan === "free") return WHERE_PLANS_ARE_SOLD;
  return "If it was bought in the App Store, change or cancel it on your iPhone: open Settings, tap your name, then Subscriptions.";
}

/** How a plan is paid for. The price itself is the App Store's to show. */
export function planTerms(plan: PublicPlanId): string {
  return PRICING_POLICY[plan].monthlyCents === 0
    ? "No payment. Budgets and goals start with Personal."
    : "Paid monthly or yearly. The App Store shows the price before you confirm.";
}

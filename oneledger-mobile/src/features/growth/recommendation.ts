import { intervalFor, type Interval, type PlanId } from "../plan/catalog";
import type { Answers } from "./flow";

// A deterministic plan suggestion. It returns a commercial plan id (personal | vip | business),
// never a workspace entitlement tier (free | personal_plus | household | business), and never
// grants anything. Explicit choices always beat it.

export type Recommendation = { plan: PlanId; reason: string };

// VIP is retired from sale (18 December 2026). Its insights moved to Personal and sharing to Business,
// so a need that used to suggest VIP now suggests the plan that sells it.

export function recommendPlan(answers: Answers): Recommendation {
  if (answers.intent === "business" || answers.goals?.includes("business_organisation")) {
    return { plan: "business", reason: "Business adds cash-flow analysis for your business and up to 3 people, including you." };
  }
  if (answers.intent === "household" || answers.challenges?.includes("shared_finances")) {
    return { plan: "business", reason: "Business includes sharing a Space with up to 3 people, including you, with roles." };
  }
  if (answers.goals?.includes("prepare_future")) return { plan: "personal", reason: "Personal includes cash-flow forecasting to prepare for future expenses." };
  if (answers.intent === "multiple_wallets") return { plan: "personal", reason: "Personal removes the one-wallet limit and adds multi-wallet intelligence." };
  return { plan: "personal", reason: "Personal covers unlimited wallets, monthly budgets and advanced insights." };
}

export type Choice = { plan: PlanId; interval: Interval } | null;

export type Resolved = {
  plan: PlanId;
  interval: Interval;
  /** Who decided, highest priority first. */
  source: "explicit" | "marketing" | "recommended";
  /** What we would suggest instead, shown as a note; null when it matches or none applies. */
  alternative: Recommendation | null;
  reason: string;
};

/**
 * Precedence: an explicit in-app choice, then a validated marketing selection, then the
 * recommendation. An explicit or marketing plan is never silently replaced, so the suggestion
 * is returned alongside as a note. The interval follows the person's choice, falls back to
 * monthly where the plan isn't sold at it (Business is never weekly), and defaults to monthly.
 * An already-active subscription is handled by the caller before this is reached.
 */
export function resolveSelection(input: { explicit: Choice; marketing: Choice; answers: Answers }): Resolved {
  const rec = recommendPlan(input.answers);
  const chosen = input.explicit ?? input.marketing;
  // A VIP choice saved before VIP was retired reads as Personal, which now sells VIP's insights.
  const picked = chosen && chosen.plan === "vip" ? { ...chosen, plan: "personal" as const } : chosen;
  if (!picked) {
    return { plan: rec.plan, interval: "monthly", source: "recommended", alternative: null, reason: rec.reason };
  }
  const interval = intervalFor(picked.plan, picked.interval);
  return {
    plan: picked.plan,
    interval,
    source: input.explicit ? "explicit" : "marketing",
    alternative: rec.plan === picked.plan ? null : rec,
    reason: rec.plan === picked.plan ? rec.reason : `You chose ${picked.plan === "vip" ? "VIP" : picked.plan === "business" ? "Business" : "Personal"}.`,
  };
}

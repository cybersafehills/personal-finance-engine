import { getMessages } from "@/i18n";

import { intervalFor, type Interval, type PlanId } from "../plan/catalog";
import type { Answers } from "./flow";

// A deterministic plan suggestion. It returns a commercial plan id (personal | vip | business),
// never a workspace entitlement tier (free | personal_plus | household | business), and never
// grants anything. Explicit choices always beat it.

export type Recommendation = { plan: PlanId; reason: string };

/** Why a plan, in the person's terms and language. Only needs the catalogue lists for that plan count. */
export function recommendPlan(answers: Answers): Recommendation {
  const why = getMessages().plans.reasons;
  if (answers.intent === "business" || answers.goals?.includes("business_organisation")) {
    return { plan: "business", reason: why.business };
  }
  if (answers.intent === "household" || answers.challenges?.includes("shared_finances")) return { plan: "vip", reason: why.vipShared };
  if (answers.goals?.includes("prepare_future")) return { plan: "vip", reason: why.vipForecast };
  if (answers.intent === "multiple_wallets") return { plan: "vip", reason: why.vipWallets };
  return { plan: "personal", reason: why.personal };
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
  const picked = input.explicit ?? input.marketing;
  if (!picked) {
    return { plan: rec.plan, interval: "monthly", source: "recommended", alternative: null, reason: rec.reason };
  }
  const interval = intervalFor(picked.plan, picked.interval);
  return {
    plan: picked.plan,
    interval,
    source: input.explicit ? "explicit" : "marketing",
    alternative: rec.plan === picked.plan ? null : rec,
    reason: rec.plan === picked.plan ? rec.reason : getMessages().plans.reasons.chose(picked.plan === "vip" ? "Personal Plus" : picked.plan === "business" ? "Business" : "Personal"),
  };
}

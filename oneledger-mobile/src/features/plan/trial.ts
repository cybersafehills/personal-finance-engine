import type { PlanId } from "./catalog";
import type { PlanState } from "./queries";

export const TRIAL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export const TRIAL_PITCH: Record<PlanId, { headline: string; pitch: string }> = {
  personal: { headline: "A little more clarity. Every day.", pitch: "Organise your wallets and build better money habits." },
  vip: { headline: "More room for your financial ambitions.", pitch: "Plan further ahead and manage household money together." },
  business: { headline: "Your business finances, in order.", pitch: "Organise business transactions and manage team access." },
};

/**
 * Only a Space known to be on Free that has never had a trial is offered one.
 * One trial per customer still has to be enforced by the server and the store.
 */
export function trialEligible(state: PlanState | null): boolean {
  return state !== null && state.plan === "free" && state.trialEndsAt === null;
}

/** The dates of a trial starting now: the reminder two days before the first payment. */
export function trialSchedule(now: number) {
  return {
    remindOn: new Date(now + (TRIAL_DAYS - 2) * DAY_MS).toISOString(),
    firstPaymentOn: new Date(now + TRIAL_DAYS * DAY_MS).toISOString(),
  };
}

/** Whole days left, and days used when the end date fits a 7-day trial. */
export function trialProgress(endsAt: string, now: number) {
  const daysLeft = Math.max(0, Math.ceil((Date.parse(endsAt) - now) / DAY_MS));
  return { daysLeft, daysUsed: daysLeft <= TRIAL_DAYS ? TRIAL_DAYS - daysLeft : null };
}

import { getMessages } from "@/i18n/messages";
import type { PlanId } from "./catalog";

export const TRIAL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** English words; screens should read trialPitch(), which follows the chosen language. */
export const TRIAL_PITCH: Record<PlanId, { headline: string; pitch: string }> = {
  personal: { headline: "A little more clarity. Every day.", pitch: "Organise your wallets and build better money habits." },
  vip: { headline: "More room for your financial ambitions.", pitch: "Plan further ahead and manage household money together." },
  business: { headline: "Your business finances, in order.", pitch: "Organise business transactions and manage team access." },
};
/** The pitch for one plan, in the chosen language. */
export const trialPitch = (plan: PlanId): { headline: string; pitch: string } => getMessages().growth.plan.pitch[plan] ?? TRIAL_PITCH[plan];

/** When a trial starting now turns into the first payment. */
export const firstPaymentDate = (now: number, days: number): string => new Date(now + days * DAY_MS).toISOString();

/** Whole days left, and days used when the end date fits a 7-day trial. */
export function trialProgress(endsAt: string, now: number) {
  const daysLeft = Math.max(0, Math.ceil((Date.parse(endsAt) - now) / DAY_MS));
  return { daysLeft, daysUsed: daysLeft <= TRIAL_DAYS ? TRIAL_DAYS - daysLeft : null };
}

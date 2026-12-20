import { getMessages } from "@/i18n/messages";
import type { StoreOffer } from "./billing";
import { INTERVALS, PLANS, type PlanSelection } from "./catalog";

// What App Review guideline 3.1.2 asks to be said before a purchase: what is bought, for how long,
// the store's own price, that it renews by itself, and how to stop it. Facts only, no new terms.

export const SUBSCRIPTIONS_PAGE = "https://apps.apple.com/account/subscriptions";

export function subscriptionDisclosure(selection: PlanSelection, offer: StoreOffer): { headline: string; details: string[] } {
  const plan = PLANS.find(p => p.id === selection.plan)!;
  const all = getMessages();
  const m = all.growth.plan.disclosure;
  const unit = all.plans.units[selection.interval] ?? INTERVALS[selection.interval].unit;
  const label = all.plans.intervals[selection.interval] ?? INTERVALS[selection.interval].label;
  const price = m.price(offer.price, unit);
  return {
    headline: offer.trialDays ? m.trialHeadline(offer.trialDays, price) : m.headline(price),
    details: [m.what(plan.name, label), m.charged, m.renews(unit), m.manage],
  };
}

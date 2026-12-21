import type { StoreOffer } from "./billing";
import { getMessages } from "@/i18n";

import { PLANS, type PlanSelection } from "./catalog";
import { everyInterval, intervalLabel, intervalUnit } from "./words";

// What App Review guideline 3.1.2 asks to be said before a purchase: what is bought, for how long,
// the store's own price, that it renews by itself, and how to stop it. Facts only, no new terms.

export const SUBSCRIPTIONS_PAGE = "https://apps.apple.com/account/subscriptions";

export function subscriptionDisclosure(selection: PlanSelection, offer: StoreOffer): { headline: string; details: string[] } {
  const plan = PLANS.find(p => p.id === selection.plan)!;
  const w = getMessages().paid;
  const price = w.paywall.per(offer.price, intervalUnit(selection.interval));
  return {
    headline: offer.trialDays ? w.disclosure.headlineTrial(offer.trialDays, price) : w.disclosure.headline(price),
    details: [
      w.disclosure.what(plan.name, intervalLabel(selection.interval).toLowerCase()),
      w.disclosure.charged,
      w.disclosure.renews(everyInterval(selection.interval)),
      w.disclosure.manage,
    ],
  };
}

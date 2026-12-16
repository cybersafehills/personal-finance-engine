import type { StoreOffer } from "./billing";
import { INTERVALS, PLANS, type PlanSelection } from "./catalog";

// What App Review guideline 3.1.2 asks to be said before a purchase: what is bought, for how long,
// the store's own price, that it renews by itself, and how to stop it. Facts only, no new terms.

export const SUBSCRIPTIONS_PAGE = "https://apps.apple.com/account/subscriptions";

export function subscriptionDisclosure(selection: PlanSelection, offer: StoreOffer): { headline: string; details: string[] } {
  const plan = PLANS.find(p => p.id === selection.plan)!;
  const { unit, label } = INTERVALS[selection.interval];
  const price = `${offer.price} per ${unit}`;
  return {
    headline: offer.trialDays ? `${offer.trialDays} days free, then ${price}. Renews until you cancel.` : `${price}. Renews until you cancel.`,
    details: [
      `OneLedger ${plan.name}, ${label.toLowerCase()} subscription for this Space.`,
      "Payment is charged to your Apple Account when you confirm.",
      `It renews by itself every ${unit} unless you cancel at least 24 hours before the current period ends.`,
      "Manage or cancel any time in Settings > your name > Subscriptions.",
    ],
  };
}

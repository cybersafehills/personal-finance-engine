import type { PlanSelection } from "./catalog";
import { formatRwf, INTERVALS, PLANS, priceRwf } from "./catalog";

// Apple Guideline 3.1.2 and the App Store subscription terms: before a purchase the screen must
// show what is bought, for how long, the price, that it renews automatically, how to cancel, and
// links to the Terms of Use and Privacy Policy. This builds the wording; it never invents terms.

/** Apple's standard licence is used unless the owner publishes their own Terms (EXPO_PUBLIC_TERMS_URL). */
export const APPLE_STANDARD_EULA = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";
export const termsUrl = (): string => process.env.EXPO_PUBLIC_TERMS_URL || APPLE_STANDARD_EULA;

export function subscriptionDisclosure(selection: PlanSelection, opts: { storePrice: string | null; trialDays: number | null; store: "apple" | "google" }): string[] {
  const plan = PLANS.find(p => p.id === selection.plan)!;
  const { unit, label } = INTERVALS[selection.interval];
  // The store charges its own localized price; the catalogue's RWF is only a fallback label.
  const price = opts.storePrice ?? formatRwf(priceRwf(selection.plan, selection.interval)!);
  const account = opts.store === "apple" ? "Apple ID" : "Google Play account";
  const where = opts.store === "apple" ? "Settings > Apple ID > Subscriptions" : "Google Play > Payments & subscriptions > Subscriptions";
  return [
    `OneLedger ${plan.name} · ${label} subscription`,
    opts.trialDays ? `${opts.trialDays} days free, then ${price} per ${unit}.` : `${price} per ${unit}.`,
    `Payment is charged to your ${account} at confirmation of purchase.`,
    `The subscription renews automatically every ${unit} at the same price unless you cancel at least 24 hours before the end of the current period.`,
    `Manage or cancel any time in ${where}.`,
  ];
}

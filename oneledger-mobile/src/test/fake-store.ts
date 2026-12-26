import { connectBillingProvider, type BillingProvider, type PurchaseResult } from "@/features/plan/billing";
import type { PlanSelection } from "@/features/plan/catalog";

/** A connected store for screen tests. Prices are the store's, so they are deliberately not RWF. */
export const FAKE_PRICES: Record<string, string> = {
  personal_monthly: "$2.69", personal_yearly: "$26.99",
  vip_monthly: "$3.99", vip_yearly: "$39.99",
  business_monthly: "$9.99", business_yearly: "$99.99",
};

export function connectFakeStore(o: { trialDays?: number | null; missing?: string[]; held?: PlanSelection | null } = {}) {
  const trialDays = o.trialDays ?? null;
  const store = {
    ready: jest.fn(() => true),
    offer: jest.fn(({ plan, interval }: { plan: string; interval: string }) => {
      const key = `${plan}_${interval}`;
      return FAKE_PRICES[key] && !o.missing?.includes(key) ? { price: FAKE_PRICES[key], trialDays } : null;
    }),
    purchase: jest.fn<Promise<PurchaseResult>, [unknown, string]>(async () => ({ status: "confirmed", trialEndsAt: null })),
    restore: jest.fn(async () => ({ restored: false, message: "We found no active subscription for this Apple Account." })),
    held: jest.fn(async () => o.held ?? null),
    manage: jest.fn(async () => {}),
  };
  connectBillingProvider(store as unknown as BillingProvider);
  return store;
}

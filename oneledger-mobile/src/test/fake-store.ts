import { connectBillingProvider, type BillingProvider, type PurchaseResult } from "@/features/plan/billing";
import { appleProductPurchasable, productByKey } from "../../../web/shared/billing/products";
import { planHasTrial } from "../../../web/shared/billing/trials";

/**
 * A connected store for screen tests. Prices are the store's, so they are deliberately not RWF.
 * Like the real App Store connection, it returns nothing for a retired product (VIP, or any
 * weekly product) and a trial only on a plan that offers one.
 */
export const FAKE_PRICES: Record<string, string> = {
  personal_weekly: "$0.69", personal_monthly: "$2.69", personal_yearly: "$26.99",
  vip_weekly: "$0.99", vip_monthly: "$3.99", vip_yearly: "$39.99",
  business_monthly: "$9.99", business_yearly: "$99.99",
};

export function connectFakeStore(o: { trialDays?: number | null; missing?: string[] } = {}) {
  const trialDays = o.trialDays ?? null;
  const store = {
    ready: jest.fn(() => true),
    offer: jest.fn(({ plan, interval }: { plan: string; interval: string }) => {
      const key = `${plan}_${interval}`;
      const product = productByKey(key);
      const sold = product !== undefined && appleProductPurchasable(product);
      return sold && FAKE_PRICES[key] && !o.missing?.includes(key) ? { price: FAKE_PRICES[key], trialDays: planHasTrial(plan as "personal") ? trialDays : null } : null;
    }),
    purchase: jest.fn<Promise<PurchaseResult>, [unknown, string]>(async () => ({ status: "confirmed", trialEndsAt: null })),
    restore: jest.fn(async () => ({ restored: false, message: "We found no active subscription for this Apple Account." })),
    manage: jest.fn(async () => {}),
  };
  connectBillingProvider(store as unknown as BillingProvider);
  return store;
}

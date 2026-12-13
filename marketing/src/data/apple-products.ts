// Apple in-app purchase product identifiers for the eight paid subscriptions.
// This is a registry of names only. It does not sell, price or unlock anything,
// and no module reads it to enable payment.
//
// Status "proposed" = chosen but not yet created in App Store Connect. An id is
// only ever added here once the owner has named it; the weekly and monthly ids
// are NOT listed because they have not been confirmed.
import type { ProductId } from "./plans";

export type AppleProductStatus = "proposed" | "created";

export const APPLE_PRODUCT_IDS: Partial<Record<ProductId, { id: string; status: AppleProductStatus }>> = {
  personal_yearly: { id: "me.oneledger.personal.yearly", status: "proposed" },
  vip_yearly: { id: "me.oneledger.vip.yearly", status: "proposed" },
  business_yearly: { id: "me.oneledger.business.yearly", status: "proposed" },
};

/**
 * PROPOSED annual prices in RWF, pending owner approval: ten months of the monthly price
 * (two months free). NOT the live price: plans.ts still sells yearly at twelve months.
 * Approval means appending these to PRICE_HISTORY_RWF and a published price version, and
 * updating the "no discount" invariant test and the pricing copy.
 */
export const PROPOSED_YEARLY_RWF = { personal: 40000, vip: 60000, business: 150000 } as const;

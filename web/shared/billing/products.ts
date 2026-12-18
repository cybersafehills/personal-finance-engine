// The authoritative registry of OneLedger's eight paid subscription products.
// Pure and framework-free: web, mobile (Metro watches web/shared), edge
// functions and tests all read this one file. It never grants access, prices
// anything or enables payment.
//
// Prices are NOT here: RWF list prices live in marketing/src/data/plans.ts and
// Apple storefront prices must come from StoreKit at runtime (never hard-coded).

export type BillingPlan = "personal" | "vip" | "business";
export type BillingInterval = "weekly" | "monthly" | "yearly";
export type ProductKey = Exclude<`${BillingPlan}_${BillingInterval}`, "business_weekly">;

/**
 * "unregistered" = the id is the approved name but the product has not been
 * confirmed in App Store Connect. The app must treat it as unavailable.
 * Only the owner moves a product to "registered", after checking App Store Connect.
 */
export type StoreRegistration = "unregistered" | "registered";

/**
 * Whether new customers are offered the product. Retired products stay in this registry forever
 * (Apple ids are permanent, and a legacy subscriber's renewals must still be recognised) but are
 * never sold again. Mirrors subscription_product_sale (migration 20270325000000).
 */
export type SaleStatus = "for_sale" | "retired";

export type BillingProduct = {
  key: ProductKey;
  plan: BillingPlan;
  interval: BillingInterval;
  appleProductId: string;
  appleRegistration: StoreRegistration;
  saleStatus: SaleStatus;
  /** Google Play Billing is a future provider; no id is assumed. */
  googleProductId: null;
};

/** One Apple subscription group holds every product. */
export const APPLE_SUBSCRIPTION_GROUP = "OneLedger Membership";

/**
 * Apple service levels inside the group: 1 is the highest. An upgrade is a move
 * to a lower number. All three plans are mutually exclusive for one Apple ID -
 * see docs/billing/subscription-group.md for the workspace consequence.
 */
export const APPLE_GROUP_LEVEL: Record<BillingPlan, 1 | 2 | 3> = { business: 1, vip: 2, personal: 3 };

export const SEVEN_DAY_TRIAL_DAYS = 7;

const FOR_SALE: ReadonlySet<string> = new Set(["personal_monthly", "personal_yearly", "business_monthly", "business_yearly"]);

const make = (plan: BillingPlan, interval: BillingInterval): BillingProduct => ({
  key: `${plan}_${interval}` as ProductKey,
  plan,
  interval,
  appleProductId: `me.oneledger.${plan}.${interval}`,
  // All eight checked in App Store Connect and approved by the owner on 16 December 2026.
  appleRegistration: "registered",
  // 2027 catalogue (owner, 18 December 2026): Personal and Business, monthly and yearly. VIP and
  // weekly are retired from sale and must not be submitted to App Review.
  saleStatus: FOR_SALE.has(`${plan}_${interval}`) ? "for_sale" : "retired",
  googleProductId: null,
});

export const PRODUCTS: readonly BillingProduct[] = [
  make("personal", "weekly"), make("personal", "monthly"), make("personal", "yearly"),
  make("vip", "weekly"), make("vip", "monthly"), make("vip", "yearly"),
  make("business", "monthly"), make("business", "yearly"),
];

const byKey = new Map(PRODUCTS.map((p) => [p.key, p]));
const byApple = new Map(PRODUCTS.map((p) => [p.appleProductId, p]));

export const productByKey = (key: string): BillingProduct | undefined => byKey.get(key as ProductKey);
export const productByAppleId = (id: string): BillingProduct | undefined => byApple.get(id);
export const isProductKey = (v: unknown): v is ProductKey => typeof v === "string" && byKey.has(v as ProductKey);

/** Length of one billing period, used only to sanity-check provider dates. */
export const INTERVAL_DAYS: Record<BillingInterval, [number, number]> = {
  weekly: [7, 7], monthly: [28, 31], yearly: [365, 366],
};

/** True only for a product that is on sale and that the owner has confirmed in App Store Connect. */
export const appleProductPurchasable = (p: BillingProduct): boolean =>
  p.saleStatus === "for_sale" && p.appleRegistration === "registered";

/** The products offered to new customers. */
export const productsForSale = (): BillingProduct[] => PRODUCTS.filter((p) => p.saleStatus === "for_sale");

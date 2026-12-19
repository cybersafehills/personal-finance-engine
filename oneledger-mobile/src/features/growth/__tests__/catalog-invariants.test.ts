import { FOR_SALE_PLANS, INTERVAL_ORDER, PRICE_HISTORY_RWF, PRICE_USD_MONTHLY, PRICE_USD_YEARLY, intervalFor, isPlanForSale, offeredIntervals, priceRwf, type PlanId } from "../../../../../marketing/src/data/plans";

// The approved commercial catalogue: weekly and monthly from 8 December 2026, yearly from 15 December 2026. A change here needs sign-off.
const APPROVED: Record<string, number> = {
  personal_weekly: 1500, personal_monthly: 4000, personal_yearly: 40000,
  vip_weekly: 3000, vip_monthly: 6000, vip_yearly: 60000,
  business_monthly: 15000, business_yearly: 150000,
};

it("keeps the price record of all eight products, retired ones included", () => {
  expect(Object.keys(PRICE_HISTORY_RWF).sort()).toEqual(Object.keys(APPROVED).sort());
  for (const [id, price] of Object.entries(APPROVED)) {
    const [plan, interval] = id.split("_") as [PlanId, (typeof INTERVAL_ORDER)[number]];
    expect(priceRwf(plan, interval)).toBe(price);
  }
});

it("never offers Business weekly and kept yearly at ten monthly payments on record", () => {
  expect(priceRwf("business", "weekly")).toBeNull();
  for (const plan of ["personal", "vip", "business"] as const) expect(priceRwf(plan, "yearly")).toBe(10 * priceRwf(plan, "monthly")!);
});

// 2027 catalogue (owner, 18 December 2026): Free, Personal and Business, monthly or yearly. VIP and weekly are retired.
it("sells only Personal and Business, monthly or yearly, at the approved USD prices", () => {
  expect(FOR_SALE_PLANS).toEqual(["personal", "business"]);
  expect(isPlanForSale("vip")).toBe(false);
  expect(offeredIntervals("personal")).toEqual(["monthly", "yearly"]);
  expect(offeredIntervals("business")).toEqual(["monthly", "yearly"]);
  expect(offeredIntervals("vip")).toEqual([]);
  expect(PRICE_USD_MONTHLY).toEqual({ personal: 0.99, vip: null, business: 5.99 });
  expect(PRICE_USD_YEARLY).toEqual({ personal: 11.99, vip: null, business: 70 });
});

it("keeps a yearly choice on Personal and Business, and moves weekly (or anything on retired VIP) to monthly", () => {
  for (const plan of ["personal", "business"] as const) {
    expect(intervalFor(plan, "weekly")).toBe("monthly");
    expect(intervalFor(plan, "yearly")).toBe("yearly");
    expect(intervalFor(plan, "monthly")).toBe("monthly");
  }
  for (const interval of ["weekly", "monthly", "yearly"] as const) expect(intervalFor("vip", interval)).toBe("monthly");
});

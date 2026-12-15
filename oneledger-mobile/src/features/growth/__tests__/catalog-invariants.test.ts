import { INTERVAL_ORDER, PRICE_HISTORY_RWF, offeredIntervals, priceRwf, type PlanId } from "../../../../../marketing/src/data/plans";

// The approved commercial catalogue: weekly and monthly from 8 December 2026, yearly from 15 December 2026. A change here needs sign-off.
const APPROVED: Record<string, number> = {
  personal_weekly: 1000, personal_monthly: 4000, personal_yearly: 40000,
  vip_weekly: 1500, vip_monthly: 6000, vip_yearly: 60000,
  business_monthly: 15000, business_yearly: 150000,
};

it("sells exactly the eight approved products at the approved prices", () => {
  expect(Object.keys(PRICE_HISTORY_RWF).sort()).toEqual(Object.keys(APPROVED).sort());
  for (const [id, price] of Object.entries(APPROVED)) {
    const [plan, interval] = id.split("_") as [PlanId, (typeof INTERVAL_ORDER)[number]];
    expect(priceRwf(plan, interval)).toBe(price);
  }
});

it("never offers Business weekly and prices yearly at ten monthly payments", () => {
  expect(priceRwf("business", "weekly")).toBeNull();
  expect(offeredIntervals("business")).toEqual(["monthly", "yearly"]);
  for (const plan of ["personal", "vip", "business"] as const) expect(priceRwf(plan, "yearly")).toBe(10 * priceRwf(plan, "monthly")!);
});

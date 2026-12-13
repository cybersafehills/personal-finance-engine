import { APPLE_PRODUCT_IDS, PROPOSED_YEARLY_RWF } from "../../../../../marketing/src/data/apple-products";
import { PRICE_HISTORY_RWF, priceRwf, type PlanId } from "../../../../../marketing/src/data/plans";

it("names each yearly Apple product after its plan and interval, with no duplicates", () => {
  const ids = Object.values(APPLE_PRODUCT_IDS).map((p) => p!.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.sort()).toEqual(["me.oneledger.business.yearly", "me.oneledger.personal.yearly", "me.oneledger.vip.yearly"]);
  for (const [product, entry] of Object.entries(APPLE_PRODUCT_IDS)) {
    const [plan, interval] = product.split("_");
    expect(entry!.id).toBe(`me.oneledger.${plan}.${interval}`);
    expect(product in PRICE_HISTORY_RWF).toBe(true);
  }
});

it("keeps every registered id proposed until it exists in App Store Connect", () => {
  for (const entry of Object.values(APPLE_PRODUCT_IDS)) expect(entry!.status).toBe("proposed");
});

it("proposes ten months of the monthly price, without changing the live yearly price", () => {
  for (const plan of Object.keys(PROPOSED_YEARLY_RWF) as PlanId[]) {
    expect(PROPOSED_YEARLY_RWF[plan]).toBe(10 * priceRwf(plan, "monthly")!);
    expect(priceRwf(plan, "yearly")).toBe(12 * priceRwf(plan, "monthly")!);
  }
});

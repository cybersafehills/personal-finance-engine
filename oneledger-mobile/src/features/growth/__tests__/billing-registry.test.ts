import { PRICE_HISTORY_RWF, priceRwf } from "../../../../../marketing/src/data/plans";
import { PREPARED_2027_ANNUAL, isPublishable } from "../../../../../web/shared/billing/pricing";
import { PRODUCTS } from "../../../../../web/shared/billing/products";

it("registers exactly the eight catalogue products, each with its approved Apple id, none confirmed", () => {
  expect(PRODUCTS.map((p) => p.key).sort()).toEqual(Object.keys(PRICE_HISTORY_RWF).sort());
  for (const p of PRODUCTS) {
    expect(p.appleProductId).toBe(`me.oneledger.${p.plan}.${p.interval}`);
    expect(p.appleRegistration).toBe("unregistered");
  }
});

it("the approved annual version is publishable, and yearly is ten monthly payments", () => {
  expect(isPublishable(PREPARED_2027_ANNUAL)).toBe(true);
  for (const plan of ["personal", "vip", "business"] as const) expect(priceRwf(plan, "yearly")).toBe(10 * priceRwf(plan, "monthly")!);
});

it("the live catalogue matches the approved version exactly", () => {
  for (const [key, rwf] of Object.entries(PREPARED_2027_ANNUAL.pricesRwf)) {
    const history = PRICE_HISTORY_RWF[key as keyof typeof PRICE_HISTORY_RWF];
    expect(history[history.length - 1]).toBe(rwf);
  }
});

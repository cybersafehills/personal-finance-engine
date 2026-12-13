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

it("keeps live prices unchanged until the owner approves the prepared version", () => {
  expect(isPublishable(PREPARED_2027_ANNUAL)).toBe(false);
  for (const [key, rwf] of Object.entries(PREPARED_2027_ANNUAL.pricesRwf)) {
    const [plan, interval] = key.split("_") as ["personal" | "vip" | "business", "weekly" | "monthly" | "yearly"];
    // Weekly and monthly never change; yearly differs only while the version is unapproved.
    if (interval === "yearly") expect(priceRwf(plan, interval)).toBe(12 * priceRwf(plan, "monthly")!);
    else expect(priceRwf(plan, interval)).toBe(rwf);
  }
});

it("once a version is approved, the live catalogue must match it exactly", () => {
  if (!isPublishable(PREPARED_2027_ANNUAL)) return;
  for (const [key, rwf] of Object.entries(PREPARED_2027_ANNUAL.pricesRwf)) {
    const history = PRICE_HISTORY_RWF[key as keyof typeof PRICE_HISTORY_RWF];
    expect(history[history.length - 1]).toBe(rwf);
  }
});

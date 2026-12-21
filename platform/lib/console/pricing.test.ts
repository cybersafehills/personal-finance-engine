import assert from "node:assert/strict";
import test from "node:test";
import { currentVersion, formatRwf, previousVersion, productName, type PriceState, type Product } from "./pricing.ts";

const version = (n: number, state: PriceState, day: string) => ({
  version: n,
  amount_rwf: n * 1000,
  effective_from: `${day}T00:00:00+02:00`,
  recorded_at: `${day}T00:00:00+02:00`,
  note: null,
  state,
});
const product: Product = {
  id: "vip_monthly",
  plan_code: "vip",
  billing_interval: "monthly",
  versions: [
    version(4, "draft", "2027-03-01"),
    version(3, "current", "2026-12-08"),
    version(2, "superseded", "2026-12-01"),
    version(1, "superseded", "2026-11-30"),
  ],
};

test("current and previous prices ignore drafts", () => {
  assert.equal(currentVersion(product)?.version, 3);
  assert.equal(previousVersion(product)?.version, 2);
});

test("a product sold at one price has no previous price", () => {
  assert.equal(previousVersion({ ...product, versions: [version(1, "current", "2026-12-08")] }), undefined);
});

test("labels and amounts", () => {
  assert.equal(productName(product), "Personal Plus · Monthly");
  assert.equal(formatRwf(180000), "RWF 180,000");
});

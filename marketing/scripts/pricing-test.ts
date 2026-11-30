import assert from "node:assert/strict";
import { MONTHLY_RWF, priceRwf, formatRwf, PLANS, CATEGORIES } from "../src/data/plans.ts";
assert.deepEqual(MONTHLY_RWF, { personal: 2500, vip: 5000, business: 10000 });
for (const p of PLANS) {
  assert.equal(priceRwf(p.id, "yearly"), priceRwf(p.id, "monthly") * 12, "no annual discount");
  assert.ok(Number.isInteger(priceRwf(p.id, "yearly")));
}
assert.equal(priceRwf("personal", "yearly"), 30000);
assert.equal(priceRwf("vip", "yearly"), 60000);
assert.equal(priceRwf("business", "yearly"), 120000);
assert.equal(formatRwf(120000), "RWF 120,000");
assert.ok(CATEGORIES.every((c) => c.rows.length));
console.log("pricing tests passed");

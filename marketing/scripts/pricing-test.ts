import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PRICING_POLICY, PUBLIC_PLAN_IDS, priceUsdCents } from "../../web/shared/pricing-policy.ts";
import { PRICE_HISTORY_RWF, INTERVAL_ORDER, priceRwf, offeredIntervals, intervalFor, formatRwf, planUrl, PLANS, CATEGORIES } from "../src/data/plans.ts";

const current = Object.fromEntries(
  PLANS.flatMap((p) => offeredIntervals(p.id).map((i) => [`${p.id}_${i}`, priceRwf(p.id, i)])),
);
assert.deepEqual(current, {
  personal_monthly: 4000, personal_yearly: 40000,
  vip_monthly: 6000, vip_yearly: 60000,
  business_monthly: 15000, business_yearly: 150000,
});
assert.equal(Object.keys(PRICE_HISTORY_RWF).length, 8);
assert.ok(Object.values(PRICE_HISTORY_RWF).flat().every(Number.isInteger));

// Business is not sold weekly.
assert.equal(priceRwf("business", "weekly"), null);
assert.deepEqual(offeredIntervals("business"), ["monthly", "yearly"]);
assert.equal(intervalFor("business", "weekly"), "monthly");
assert.equal(intervalFor("business", "yearly"), "yearly");
assert.equal(intervalFor("vip", "weekly"), "monthly");
assert.deepEqual([...INTERVAL_ORDER], ["weekly", "monthly", "yearly"]);

// Annual is ten monthly payments (two months saved), approved 15 December 2026.
for (const p of PLANS) assert.equal(priceRwf(p.id, "yearly"), priceRwf(p.id, "monthly")! * 10);
// Earlier yearly prices stay on record.
assert.deepEqual(PRICE_HISTORY_RWF.personal_yearly, [30000, 48000, 40000]);
assert.deepEqual(PRICE_HISTORY_RWF.vip_yearly, [60000, 72000, 60000]);
assert.deepEqual(PRICE_HISTORY_RWF.business_yearly, [120000, 180000, 150000]);

// Earlier prices stay on record.
assert.deepEqual(PRICE_HISTORY_RWF.personal_weekly, [1000, 1500]);
assert.deepEqual(PRICE_HISTORY_RWF.vip_weekly, [1500, 3000]);
assert.deepEqual(PRICE_HISTORY_RWF.personal_monthly, [2500, 4000]);
assert.deepEqual(PRICE_HISTORY_RWF.vip_monthly, [5000, 6000]);
assert.deepEqual(PRICE_HISTORY_RWF.business_monthly, [10000, 15000]);

assert.equal(planUrl("https://app.example", "vip", "weekly"), "https://app.example/signup?plan=vip&interval=weekly");
assert.equal(formatRwf(180000), "RWF 180,000");
assert.ok(CATEGORIES.every((c) => c.rows.length));

assert.deepEqual(PUBLIC_PLAN_IDS.map(p => priceUsdCents(p, "monthly")), [0,99,249,599]);
assert.deepEqual(PUBLIC_PLAN_IDS.map(p => priceUsdCents(p, "yearly")), [0,999,2499,5999]);
assert.deepEqual([PRICING_POLICY.free.counts.wallets,PRICING_POLICY.free.counts.budgets,PRICING_POLICY.free.counts.goals], [1,0,0]);
assert.deepEqual(PUBLIC_PLAN_IDS.map(p => PRICING_POLICY[p].credits.ai), [0,0,12,0]);
assert.deepEqual(PUBLIC_PLAN_IDS.map(p => PRICING_POLICY[p].credits.extractions), [0,0,10,20]);

// SQL is the authority for enforcement. Keep every amount and allowance in the UI policy aligned.
const sql = readFileSync(new URL("../../supabase/migrations/20270319000000_four_plan_pricing.sql", import.meta.url), "utf-8");
const planMapping = { free:"free", personal:"personal_plus", vip:"household", business:"business" } as const;
for (const plan of PUBLIC_PLAN_IDS) {
  const row = sql.match(new RegExp(`\\('${planMapping[plan]}',(\\d+),(\\d+),'([^']+)',\\s*'([^']+)'`));
  assert.ok(row, `Missing SQL policy for ${plan}`);
  const [, monthly, yearly, counts, credits] = row;
  assert.equal(Number(monthly), PRICING_POLICY[plan].monthlyCents);
  assert.equal(Number(yearly), PRICING_POLICY[plan].yearlyCents);
  assert.deepEqual(JSON.parse(counts), PRICING_POLICY[plan].counts);
  assert.deepEqual(JSON.parse(credits), PRICING_POLICY[plan].credits);
}

console.log("pricing tests passed");

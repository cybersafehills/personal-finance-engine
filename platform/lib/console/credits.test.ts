import assert from "node:assert/strict";
import test from "node:test";
import { friendlyError } from "./errors.ts";
import { readAdjustment, sum, wholeNumber } from "./credits.ts";

const NOW = new Date("2026-12-18T10:00:00Z");
const ok = { user: "dddddddd-1325-4000-8000-000000000003", amount: "50", reason: "Goodwill for an outage", expires: "", key: "req-adj-0001" };

test("an adjustment needs a real user, a non-zero amount and a reason the customer can read", () => {
  assert.equal(readAdjustment(ok, NOW).ok, true);
  for (const bad of [{ user: "abc" }, { amount: "0" }, { amount: "1.5" }, { amount: "20000" }, { reason: "short" }, { key: "x" }]) {
    assert.equal(readAdjustment({ ...ok, ...bad }, NOW).ok, false, JSON.stringify(bad));
  }
});

test("an expiry applies only to added credits and must be in the future", () => {
  assert.equal(readAdjustment({ ...ok, expires: "2027-01-31" }, NOW).ok, true);
  assert.equal(readAdjustment({ ...ok, expires: "2026-12-01" }, NOW).ok, false);
  assert.equal(readAdjustment({ ...ok, amount: "-5", expires: "2027-01-31" }, NOW).ok, false);
  assert.equal(readAdjustment({ ...ok, amount: "-5" }, NOW).ok, true);
});

test("blank prices stay unset rather than becoming zero", () => {
  assert.deepEqual(wholeNumber("", 1, 10), { ok: true, value: null });
  assert.deepEqual(wholeNumber("0", 1, 10), { ok: false });
  assert.equal(sum({ a: 2, b: 3 }), 5);
});

test("credit refusals reach staff as plain words, never raw database text", () => {
  for (const code of ["price_required", "credits_disabled", "cannot_adjust_own_credits", "reason_required", "insufficient_credits", "reservation_not_committed", "credits_needed_to_enable"]) {
    assert.doesNotMatch(friendlyError(`ERROR: ${code}`), /Something went wrong/, code);
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { accessEnd, chargeWarning, grantPlanLabel, type AccessSpace } from "./access-grants.ts";

const now = new Date("2026-12-16T16:00:00Z");

test("month choices end at the close of the day in Kigali", () => {
  assert.deepEqual(accessEnd("1", "", now), { expiresAt: "2027-01-16T21:59:59.000Z", noExpiry: false });
  assert.equal(accessEnd("6", "", now)?.expiresAt, "2027-06-16T21:59:59.000Z");
  assert.equal(accessEnd("12", "", now)?.expiresAt, "2027-12-16T21:59:59.000Z");
});

test("a short month ends on its last day", () => {
  assert.equal(accessEnd("1", "", new Date("2027-01-31T10:00:00Z"))?.expiresAt, "2027-02-28T21:59:59.000Z");
});

test("late evening UTC already counts as the next day in Kigali", () => {
  assert.equal(accessEnd("1", "", new Date("2026-12-16T22:30:00Z"))?.expiresAt, "2027-01-17T21:59:59.000Z");
});

test("a chosen date must be real and not past", () => {
  assert.equal(accessEnd("custom", "2027-03-05", now)?.expiresAt, "2027-03-05T21:59:59.000Z");
  assert.equal(accessEnd("custom", "2026-12-16", now)?.expiresAt, "2026-12-16T21:59:59.000Z");
  for (const bad of ["", "2026-12-15", "2027-02-30", "05/03/2027"]) assert.equal(accessEnd("custom", bad, now), null);
});

test("only an explicit choice has no end", () => {
  assert.deepEqual(accessEnd("none", "", now), { expiresAt: null, noExpiry: true });
  for (const bad of ["", "0", "7", "forever"]) assert.equal(accessEnd(bad, "", now), null);
});

test("an existing store subscription is called out", () => {
  const space: AccessSpace = { id: "1", ref: "1", name: "Home", kind: "personal", stored_plan: "free", effective_plan: "free", subscription: null };
  assert.equal(chargeWarning(space), null);
  assert.match(chargeWarning({ ...space, subscription: { provider: "apple", status: "past_due", period_end: null } })!, /subscription through Apple \(past due\)/);
  assert.equal(grantPlanLabel("household"), "Personal Plus");
});

import assert from "node:assert/strict";
import test from "node:test";
import { daysToLaunch, waitlistCsv } from "./waitlist.ts";

const row = { email: "a@example.com", heard_from: "friend", main_goal: "fees", phone: "android", campaign: null, created_at: "2026-12-09T10:00:00+00:00" };

test("CSV carries readable answers", () => {
  const lines = waitlistCsv([row]).trim().split("\r\n");
  assert.equal(lines[1], '"a@example.com","A friend","Pay less in fees","Android","","2026-12-09T10:00:00.000Z"');
});

test("CSV neutralises spreadsheet formulas and escapes quotes", () => {
  assert.ok(waitlistCsv([{ ...row, email: "=1+1@example.com", campaign: 'a"b' }]).includes('"\'=1+1@example.com"'));
  assert.ok(waitlistCsv([{ ...row, campaign: 'a"b' }]).includes('"a""b"'));
});

test("days to launch counts down and stops at zero", () => {
  assert.equal(daysToLaunch(new Date("2026-12-08T00:00:00+02:00")), 24);
  assert.equal(daysToLaunch(new Date("2026-12-08T02:00:00+02:00")), 23); // 23 days 22 hours
  assert.equal(daysToLaunch(new Date("2027-01-01T00:00:00Z")), 0);
});

import { assert, assertFalse } from "jsr:@std/assert@1";
import { isBasicInsightPeriod } from "./basic-period.ts";
import { localMidnightUtc } from "../report-period.ts";
const tz = "Africa/Kigali";
const now = new Date("2026-12-19T12:00:00Z");
const day = (key: string) => localMidnightUtc(key,tz).toISOString();
Deno.test("basic Insights permits fixed mobile home and comparison windows", () => {
  assert(isBasicInsightPeriod({from:day("2026-12-01"),to:now.toISOString()},tz,now));
  assert(isBasicInsightPeriod({from:day("2026-12-19"),to:now.toISOString()},tz,now));
  assert(isBasicInsightPeriod({from:day("2026-07-01"),to:now.toISOString()},tz,now));
  assert(isBasicInsightPeriod({from:day("2026-11-01"),to:"2026-11-19T11:59:00Z"},tz,now));
  assert(isBasicInsightPeriod({from:day("2026-11-01"),to:day("2026-12-01")},tz,now));
});
Deno.test("arbitrary date analysis is not a preset even without a custom marker", () => {
  assertFalse(isBasicInsightPeriod({from:day("2026-08-16"),to:day("2026-09-12")},tz,now));
  assertFalse(isBasicInsightPeriod({from:day("2026-12-01"),to:day("2026-12-15")},tz,now));
});

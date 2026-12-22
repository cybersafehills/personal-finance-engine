import { assertEquals } from "jsr:@std/assert@1";
import { parseTransactionPeriod, periodStartIso } from "./transaction-period.ts";

Deno.test("only the three periods parse", () => {
  assertEquals(parseTransactionPeriod("7d"), "7d");
  assertEquals(parseTransactionPeriod("month"), "month");
  assertEquals(parseTransactionPeriod("year"), undefined);
  assertEquals(parseTransactionPeriod(undefined), undefined);
});

Deno.test("rolling periods count back from now", () => {
  const now = new Date("2026-12-22T10:00:00Z");
  assertEquals(periodStartIso("7d", now), "2026-12-15T10:00:00.000Z");
  assertEquals(periodStartIso("30d", now), "2026-11-22T10:00:00.000Z");
});

Deno.test("this month starts at midnight in Kigali", () => {
  assertEquals(periodStartIso("month", new Date("2026-12-22T10:00:00Z")), "2026-11-30T22:00:00.000Z");
  // 23:30 UTC on 30 November is already 1 December in Kigali.
  assertEquals(periodStartIso("month", new Date("2026-11-30T23:30:00Z")), "2026-11-30T22:00:00.000Z");
});

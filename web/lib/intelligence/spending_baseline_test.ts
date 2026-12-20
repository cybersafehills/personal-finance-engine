import { assertEquals } from "jsr:@std/assert@1";
import { spendingBaseline } from "./spending-baseline.ts";

const completeMonths = ["2026-08", "2026-09", "2026-10", "2026-11"];
const at = { completeMonths, todayKey: "2026-12-17" };
const out = (date: string, amountMinor: number, direction = "out") => ({
  direction,
  counterpartyName: "Supplier",
  amountMinor,
  occurredAt: `${date}T10:00:00Z`,
});

Deno.test("months before records began are unknown, not zero", () => {
  const result = spendingBaseline(
    [out("2026-10-02", 1_000), out("2026-11-05", 1_200), out("2026-12-04", 900)],
    at,
  )!;
  assertEquals(result.monthsCompared, 2);
  assertEquals(result.baselineToSameDayRwf, 1_100);
  assertEquals([result.changePercent, result.direction], [-18, "below"]);
  assertEquals(result.basis[1], "Compared with the same first 17 days of your last 2 complete months.");
});

Deno.test("a month joined part-way through is not compared", () => {
  const txns = [out("2026-10-08", 100), out("2026-11-05", 1_000), out("2026-12-04", 1_000)];
  assertEquals(spendingBaseline(txns, at), null);
});

Deno.test("a first record of any kind shows that recording had begun", () => {
  const result = spendingBaseline(
    [out("2026-08-01", 5_000, "in"), out("2026-09-03", 1_000), out("2026-10-03", 1_000), out("2026-11-03", 1_000), out("2026-12-03", 1_500)],
    at,
  )!;
  // August was recorded and nothing was spent, so it really is zero.
  assertEquals([result.monthsCompared, result.baselineToSameDayRwf, result.changePercent], [4, 750, 100]);
});

Deno.test("only the same days of each month are compared", () => {
  const result = spendingBaseline(
    [out("2026-10-01", 1_000), out("2026-10-25", 9_000), out("2026-11-01", 1_000), out("2026-11-18", 9_000), out("2026-12-01", 1_050)],
    at,
  )!;
  assertEquals([result.baselineToSameDayRwf, result.changePercent, result.direction], [1_000, 5, "in_line"]);
});

Deno.test("nothing recorded, or only this month, gives no comparison", () => {
  assertEquals(spendingBaseline([], at), null);
  assertEquals(spendingBaseline([out("2026-12-02", 500)], at), null);
});

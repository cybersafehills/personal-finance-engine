import { assertEquals } from "jsr:@std/assert@1";
import { printable } from "./pdf-text.ts";
import { formatSignedRwf } from "./format.ts";
import { historyStartKey, summarizeReportHistory } from "./report-history.ts";
import type { ReportTransactionFact } from "./report-math.ts";

const timezone = "Africa/Kigali";
let n = 0;
function tx(occurredAt: string, principal: number, fee = 0): ReportTransactionFact {
  return {
    id: `t${n++}`, direction: principal > 0 ? "in" : "out", principalEffectRwf: principal, feeEffectRwf: fee,
    category: null, counterpartyName: null, occurredAt,
  };
}
const december = [
  tx("2026-12-21T18:00:00Z", -1200, -80),
  tx("2026-12-22T08:00:00Z", -900, -30),
  tx("2026-12-22T12:00:00Z", 30000),
  tx("2026-12-28T10:00:00Z", -700),
];
const history = (transactions: ReportTransactionFact[], dateKey: string, firstActivityKey: string | null) =>
  summarizeReportHistory({ transactions, dateKey, timezone, firstActivityKey });

Deno.test("the month so far counts days that had no report", () => {
  assertEquals(history(december, "2026-12-28", "2026-12-21").monthToDateSpentRwf, 2910);
});

Deno.test("the 7-day average is per calendar day, quiet days included", () => {
  const { averages } = history(december, "2026-12-28", "2026-12-21");
  assertEquals(averages, {
    spentRwf: 2210 / 7, receivedRwf: 30000 / 7, feesRwf: 110 / 7, transactionCount: 3 / 7,
  });
});

Deno.test("days before the first transaction are not counted as quiet days", () => {
  assertEquals(history(december.slice(0, 1), "2026-12-23", "2026-12-21").averages?.spentRwf, 640);
  assertEquals(history(december.slice(0, 1), "2026-12-21", "2026-12-21").averages, null);
  assertEquals(history([], "2026-12-21", null).averages, null);
});

Deno.test("last month's spending stays out of this month", () => {
  const rows = [tx("2026-12-31T21:59:59Z", -500), tx("2026-12-31T22:00:00Z", -7)];
  assertEquals(history(rows, "2027-01-01", "2026-12-31").monthToDateSpentRwf, 7);
});

Deno.test("a run of lower days stops at a quiet or better day, and is bounded", () => {
  const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T10:00:00Z`;
  assertEquals(history([tx(at(28), -1), tx(at(27), -1), tx(at(25), -1)], "2026-12-28", "2026-12-25").consecutiveNegativeDays, 2);
  assertEquals(history([tx(at(28), 5), tx(at(27), -1)], "2026-12-28", "2026-12-27").consecutiveNegativeDays, 0);
  const long = Array.from({ length: 28 }, (_, i) => tx(at(i + 1), -1));
  assertEquals(history(long, "2026-12-28", "2026-12-01").consecutiveNegativeDays, 15);
});

Deno.test("the rows needed reach back to the month's start and at least 14 days", () => {
  assertEquals(historyStartKey("2026-12-28"), "2026-12-01");
  assertEquals(historyStartKey("2027-01-03"), "2026-12-20");
});

Deno.test("a loss keeps its sign in the PDF", () => {
  assertEquals(printable(formatSignedRwf(-1000)), "-1,000 RWF");
  assertEquals(printable(formatSignedRwf(1000)), "+1,000 RWF");
});

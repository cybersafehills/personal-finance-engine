import { assertEquals } from "jsr:@std/assert@1";
import { dueSummaryPeriods, summaryText } from "./period-summary-math.ts";

const due = (iso: string, tz = "Africa/Kigali") =>
  dueSummaryPeriods(new Date(iso), tz).map((p) => [p.kind, p.startKey, p.startUtc.toISOString(), p.endUtc.toISOString()]);

Deno.test("a Monday covers the Monday-to-Sunday week that just ended, in local time", () => {
  assertEquals(due("2026-12-21T06:15:00Z"), [
    ["weekly", "2026-12-14", "2026-12-13T22:00:00.000Z", "2026-12-20T22:00:00.000Z"],
  ]);
  // Late Sunday in UTC is already Monday in Kigali.
  assertEquals(due("2026-12-20T22:30:00Z").length, 1);
});

Deno.test("a missed run catches up on Tuesday and Wednesday with the same period, then stops", () => {
  for (const day of ["22", "23"]) assertEquals(due(`2026-12-${day}T06:15:00Z`)[0][1], "2026-12-14");
  for (const day of ["24", "25", "26", "27"]) assertEquals(due(`2026-12-${day}T06:15:00Z`), []);
});

Deno.test("the start of a month covers the whole month before, across a year end", () => {
  assertEquals(due("2027-01-01T06:15:00Z"), [
    ["monthly", "2026-12-01", "2026-11-30T22:00:00.000Z", "2026-12-31T22:00:00.000Z"],
  ]);
  assertEquals(due("2027-03-01T06:15:00Z").map((p) => p.slice(0, 2)), [["weekly", "2027-02-22"], ["monthly", "2027-02-01"]]);
});

Deno.test("the words name the period, and the Space only when it is shared", () => {
  const totals = { moneyReceivedRwf: 1250000, moneySpentRwf: 90500 };
  assertEquals(summaryText({ kind: "weekly", startKey: "2026-12-14" }, totals, null), {
    title: "Your week in money",
    body: "RWF 1,250,000 came in and RWF 90,500 went out, fees included.",
  });
  assertEquals(summaryText({ kind: "monthly", startKey: "2026-11-01" }, totals, "Home").title, "Your November in money: Home");
});

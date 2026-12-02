import { assertEquals } from "jsr:@std/assert@1";
import {
  budgetRingState,
  daysLeftLabel,
  isRecentMonthlyStatement,
  pickHomeBudget,
  totalProjected,
} from "./home/home-budget.ts";

const budget = (id: string, status: string, start: string, end: string) => ({
  id,
  status,
  period_start: start,
  period_end: end,
});

Deno.test("Home picks the active budget covering today over a later one", () => {
  const rows = [
    budget("next", "active", "2027-01-01", "2027-01-31"),
    budget("now", "active", "2026-12-01", "2026-12-31"),
    budget("draft", "draft", "2026-12-01", "2026-12-31"),
  ];
  assertEquals(pickHomeBudget(rows, "2026-12-31")?.id, "now");
});

Deno.test("with none covering today, the first active budget is kept", () => {
  const rows = [budget("old", "active", "2026-10-01", "2026-10-31")];
  assertEquals(pickHomeBudget(rows, "2026-12-01")?.id, "old");
  assertEquals(pickHomeBudget([], "2026-12-01"), undefined);
});

Deno.test("the projection needs every allocation to have one", () => {
  assertEquals(totalProjected([{ projectedMinor: 5 }, { projectedMinor: 7 }]), 12);
  assertEquals(totalProjected([{ projectedMinor: 5 }, { projectedMinor: null }]), null);
  assertEquals(totalProjected([]), null);
});

Deno.test("days left wording", () => {
  assertEquals(daysLeftLabel(null), null);
  assertEquals(daysLeftLabel(0), "Last day");
  assertEquals(daysLeftLabel(1), "1 day left");
  assertEquals(daysLeftLabel(12), "12 days left");
});

Deno.test("the ring fills to the percent used and caps at a full circle", () => {
  assertEquals(budgetRingState(24.6, "healthy", false), {
    percent: "25%",
    fraction: 0.25,
    tone: "ok",
  });
  assertEquals(budgetRingState(82, "at_risk", false).tone, "watch");
  assertEquals(budgetRingState(140, "healthy", false), {
    percent: "140%",
    fraction: 1,
    tone: "over",
  });
  assertEquals(budgetRingState(60, "exceeded", false).tone, "over");
  assertEquals(budgetRingState(4000, "exceeded", false).percent, "999+%");
});

Deno.test("a hidden or unmeasurable budget shows no percent and no arc", () => {
  const empty = { percent: null, fraction: 0, tone: "ok" as const };
  assertEquals(budgetRingState(55, "exceeded", true), empty);
  assertEquals(budgetRingState(null, "insufficient_data", false), empty);
});

Deno.test("only a recently generated one-month statement is a monthly report", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const row = (start: string, end: string, generated: string | null) => ({
    period_start: start,
    period_end: end,
    generated_at: generated,
  });
  const november = ["2026-10-31T22:00:00Z", "2026-11-30T22:00:00Z"] as const;
  assertEquals(isRecentMonthlyStatement(row(...november, "2026-11-30T23:00:00Z"), now), true);
  // February is the shortest month.
  assertEquals(
    isRecentMonthlyStatement(row("2026-02-01T00:00:00Z", "2026-03-01T00:00:00Z", "2026-11-30T00:00:00Z"), now),
    true,
  );
  assertEquals(
    isRecentMonthlyStatement(row("2026-11-23T00:00:00Z", "2026-11-30T00:00:00Z", "2026-11-30T00:00:00Z"), now),
    false,
  );
  assertEquals(
    isRecentMonthlyStatement(row("2026-09-01T00:00:00Z", "2026-12-01T00:00:00Z", "2026-11-30T00:00:00Z"), now),
    false,
  );
  assertEquals(isRecentMonthlyStatement(row(...november, null), now), false);
  assertEquals(isRecentMonthlyStatement(row(...november, "2026-10-01T00:00:00Z"), now), false);
});

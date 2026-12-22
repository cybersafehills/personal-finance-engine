import { assertEquals } from "jsr:@std/assert@1";
import {
  computeLenderFigures,
  type LenderFact,
  normaliseDescription,
  parseLenderFigures,
  regularIncomeThreshold,
  resolveLenderPeriod,
  totalBalance,
} from "./lender-summary-math.ts";

const TZ = "Africa/Kigali"; // UTC+2, no DST
const NOW = new Date("2026-12-18T10:00:00Z");

let seq = 0;
function fact(p: Partial<LenderFact> & { occurredAt: string }): LenderFact {
  seq += 1;
  return {
    id: `t${seq}`,
    direction: "in",
    principalEffectMinor: 0,
    feeEffectMinor: 0,
    currency: "RWF",
    counterpartyId: null,
    counterpartyName: null,
    ...p,
  };
}
const income = (at: string, amount: number, who: Partial<LenderFact> = {}) =>
  fact({ occurredAt: at, direction: "in", principalEffectMinor: amount, ...who });
const spend = (at: string, amount: number, fee = 0, extra: Partial<LenderFact> = {}) =>
  fact({ occurredAt: at, direction: "out", principalEffectMinor: -amount, feeEffectMinor: -fee, ...extra });

function figures(facts: LenderFact[], months: 3 | 6 | 12 = 3, excluded: string[] = []) {
  return computeLenderFigures({
    facts,
    period: resolveLenderPeriod(months, TZ, NOW),
    currency: "RWF",
    spaceName: "Personal",
    excludedIds: new Set(excluded),
    openingBalanceMinor: null,
    closingBalanceMinor: null,
    generatedAt: NOW,
  });
}

Deno.test("period: whole months ending with the last complete month", () => {
  const p = resolveLenderPeriod(3, TZ, NOW);
  assertEquals(p.startDateKey, "2026-09-01");
  assertEquals(p.endDateKey, "2026-11-30");
  assertEquals(p.monthKeys, ["2026-09", "2026-10", "2026-11"]);
  assertEquals(p.periodStartUtc.toISOString(), "2026-08-31T22:00:00.000Z");
  assertEquals(p.periodEndUtc.toISOString(), "2026-11-30T22:00:00.000Z");
  const y = resolveLenderPeriod(12, TZ, NOW);
  assertEquals(y.startDateKey, "2025-12-01");
  assertEquals(y.monthKeys.length, 12);
  assertEquals(y.monthKeys[11], "2026-11");
  // On the 1st of a month the previous month is complete.
  const jan = resolveLenderPeriod(6, TZ, new Date("2027-01-01T00:30:00+02:00"));
  assertEquals([jan.startDateKey, jan.endDateKey], ["2026-07-01", "2026-12-31"]);
});

Deno.test("months are bucketed in the person's timezone", () => {
  // 30 Sep 23:30 UTC is 1 Oct 01:30 in Kigali.
  const f = figures([income("2026-09-30T23:30:00Z", 1000)]);
  assertEquals(f.monthly.map((m) => m.incomeMinor), [0, 1000, 0]);
});

Deno.test("averages divide by every month; empty months count as zero", () => {
  const f = figures([
    income("2026-09-10T10:00:00Z", 300_000),
    spend("2026-09-12T10:00:00Z", 100_000, 500),
    income("2026-11-10T10:00:00Z", 300_000),
  ]);
  assertEquals(f.monthly.map((m) => [m.incomeMinor, m.spendingMinor, m.netMinor]), [
    [300_000, 100_500, 199_500],
    [0, 0, 0],
    [300_000, 0, 300_000],
  ]);
  assertEquals(f.totals, { incomeMinor: 600_000, spendingMinor: 100_500, netMinor: 499_500 });
  assertEquals(f.averages, { incomeMinor: 200_000, spendingMinor: 33_500, netMinor: 166_500 });
  assertEquals(f.transactionCount, 3);
});

Deno.test("an all-empty period is all zeros", () => {
  const f = figures([], 6);
  assertEquals(f.monthly.length, 6);
  assertEquals(f.averages, { incomeMinor: 0, spendingMinor: 0, netMinor: 0 });
  assertEquals(f.regularIncome, []);
});

Deno.test("transfers between own wallets are neither income nor spending", () => {
  const out = spend("2026-10-01T10:00:00Z", 50_000, 0, { id: "leg-out" });
  const inn = income("2026-10-01T10:05:00Z", 50_000, { id: "leg-in" });
  const f = figures([out, inn, income("2026-10-05T10:00:00Z", 10_000)], 3, ["leg-out", "leg-in"]);
  assertEquals(f.totals, { incomeMinor: 10_000, spendingMinor: 0, netMinor: 10_000 });
  assertEquals(f.excludedTransferCount, 2);
  assertEquals(f.transactionCount, 1);
});

Deno.test("OL-IOS-028: the fee paid on a transfer between own wallets is spending", () => {
  const out = spend("2026-10-01T10:00:00Z", 50_000, 250, { id: "leg-out" });
  const inn = income("2026-10-01T10:05:00Z", 50_000, { id: "leg-in" });
  const f = figures([out, inn], 3, ["leg-out", "leg-in"]);
  assertEquals(f.totals, { incomeMinor: 0, spendingMinor: 250, netMinor: -250 });
});

Deno.test("other currencies are left out of every total and listed", () => {
  const f = figures([
    income("2026-10-01T10:00:00Z", 10_000),
    income("2026-10-02T10:00:00Z", 999, { currency: "USD", counterpartyId: "c1" }),
    income("2026-11-02T10:00:00Z", 999, { currency: "USD", counterpartyId: "c1" }),
    spend("2026-11-03T10:00:00Z", 5, 0, { currency: "EUR" }),
  ]);
  assertEquals(f.totals.incomeMinor, 10_000);
  assertEquals(f.totals.spendingMinor, 0);
  assertEquals(f.excludedCurrencies, [
    { currency: "EUR", transactionCount: 1 },
    { currency: "USD", transactionCount: 2 },
  ]);
  assertEquals(f.regularIncome, []);
});

Deno.test("regular income: thresholds are two thirds, rounded up", () => {
  assertEquals([3, 6, 12].map(regularIncomeThreshold), [2, 4, 8]);
});

Deno.test("regular income: exactly 2 of 3 months qualifies; 1 of 3 does not", () => {
  const employer = { counterpartyId: "emp", counterpartyName: "Acme Ltd" };
  const once = { counterpartyId: "gift", counterpartyName: "Aunt" };
  const f = figures([
    income("2026-09-25T10:00:00Z", 400_000, employer),
    income("2026-11-25T10:00:00Z", 400_000, employer),
    income("2026-10-03T10:00:00Z", 50_000, once),
  ]);
  assertEquals(f.regularIncome, [
    { name: "Acme Ltd", monthsPresent: 2, totalMinor: 800_000, averageMonthlyMinor: 266_667 },
  ]);
});

Deno.test("regular income: two payments in the same month count as one month", () => {
  const who = { counterpartyId: "x", counterpartyName: "Side job" };
  const f = figures([
    income("2026-09-01T10:00:00Z", 1_000, who),
    income("2026-09-20T10:00:00Z", 1_000, who),
  ]);
  assertEquals(f.regularIncome, []);
});

Deno.test("regular income: without a counterparty, the normalised description groups", () => {
  const f = figures([
    income("2026-09-28T10:00:00Z", 100, { counterpartyName: "SALARY - ACME." }),
    income("2026-10-28T10:00:00Z", 100, { counterpartyName: "salary acme" }),
    income("2026-11-28T10:00:00Z", 100, { counterpartyName: "Salary  Acme" }),
    // A transaction with neither is income but forms no source.
    income("2026-10-01T10:00:00Z", 7, {}),
  ]);
  assertEquals(f.regularIncome.length, 1);
  assertEquals(f.regularIncome[0].monthsPresent, 3);
  assertEquals(f.regularIncome[0].name, "Salary  Acme");
  assertEquals(f.totals.incomeMinor, 307);
});

Deno.test("regular income: an id and an equal name never merge", () => {
  const f = figures([
    income("2026-09-28T10:00:00Z", 100, { counterpartyId: "acme", counterpartyName: "Acme" }),
    income("2026-10-28T10:00:00Z", 100, { counterpartyName: "acme" }),
  ]);
  assertEquals(f.regularIncome, []);
});

Deno.test("normaliseDescription", () => {
  assertEquals(normaliseDescription("  M-Pesa   Salary. "), "m pesa salary");
});

Deno.test("totalBalance: a total only when every account is known", () => {
  assertEquals(totalBalance([100, 250]), 350);
  assertEquals(totalBalance([100, null]), null);
  assertEquals(totalBalance([]), null);
});

Deno.test("stored figures round-trip; anything else is rejected", () => {
  const f = figures([income("2026-10-01T10:00:00Z", 10)]);
  assertEquals(parseLenderFigures(JSON.parse(JSON.stringify(f))), f);
  assertEquals(parseLenderFigures({ ...f, version: 2 }), null);
  assertEquals(parseLenderFigures({ ...f, totals: { incomeMinor: "1" } }), null);
  assertEquals(parseLenderFigures(null), null);
});

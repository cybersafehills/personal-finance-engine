import { assertEquals } from "jsr:@std/assert@1";
import { buildWalletForecast, type ForecastTxn } from "./wallet-forecast.ts";

const NOW = Date.parse("2026-11-17T12:00:00Z");
const ago = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const tx = (
  id: string,
  direction: "in" | "out",
  amountMinor: number,
  daysAgo: number,
  who = "Shop",
): ForecastTxn => ({
  id,
  direction,
  settled: true,
  counterpartyName: `${who}${id}`,
  category: null,
  amountMinor,
  occurredAt: ago(daysAgo),
});
const base = { currency: "RWF", dueBills: [], nowMs: NOW, truncated: false };

// 30 outs of 1,000 and 6 ins of 5,000 across ~85 days.
const busy: ForecastTxn[] = [
  ...Array.from({ length: 30 }, (_, i) => tx(`o${i}`, "out", 1_000, 2 + i * 3)),
  ...Array.from({ length: 6 }, (_, i) => tx(`i${i}`, "in", 5_000, 4 + i * 14)),
];

Deno.test("each wallet's forecast uses only its own transactions", () => {
  const a = buildWalletForecast({ ...base, balanceMinor: 50_000, txns: busy });
  const b = buildWalletForecast({ ...base, balanceMinor: 7_000, txns: [] });
  assertEquals(a.forecast!.openingBalanceMinor, 50_000);
  assertEquals(b.forecast!.openingBalanceMinor, 7_000);
  // No history for B: no spending and no income estimate, so it stays flat.
  assertEquals(b.forecast!.projectedEnd.estimatedBalanceMinor, 7_000);
  assertEquals(b.rates.dailyOutMinor, 0);
});

Deno.test("with history, the estimate sits at or above the no-income end", () => {
  const a = buildWalletForecast({ ...base, balanceMinor: 50_000, txns: busy });
  const f = a.forecast!;
  assertEquals(
    f.projectedEnd.noIncomeBalanceMinor <= f.projectedEnd.estimatedBalanceMinor,
    true,
  );
  assertEquals(
    f.projectedEnd.noIncomeBalanceMinor < f.openingBalanceMinor,
    true,
  );
});

Deno.test("no trusted balance: recurring is still detected but no forecast is built", () => {
  const r = buildWalletForecast({ ...base, balanceMinor: null, txns: busy });
  assertEquals(r.forecast, null);
});

Deno.test("a windfall is reported in the basis", () => {
  const txns = [...busy, tx("big", "in", 900_000, 20)];
  const r = buildWalletForecast({ ...base, balanceMinor: 50_000, txns });
  assertEquals(r.rates.windfallCount, 1);
  assertEquals(r.forecast!.basis.some((l) => l.includes("left out")), true);
});

// Rent of 100,000 on about the 20th of the last three months. Today is 17 November.
const rent = (id: string, day: string): ForecastTxn => ({
  id, direction: "out", settled: true, counterpartyName: "Landlord", category: "Rent",
  amountMinor: 100_000, occurredAt: `2026-${day}T09:00:00Z`,
});
const pastRent = [rent("a", "08-20"), rent("b", "09-20"), rent("c", "10-20")];

Deno.test("a repeating payment still to come this month is taken out once", () => {
  const { forecast } = buildWalletForecast({ ...base, balanceMinor: 300_000, txns: pastRent });
  assertEquals(forecast!.projectedEnd.knownBalanceMinor, 200_000);
  assertEquals(forecast!.points[1].dayOffset, 3);
});

Deno.test("a repeating payment already made early this month is not taken out again", () => {
  const txns = [...pastRent, rent("d", "11-15")];
  const { forecast } = buildWalletForecast({ ...base, balanceMinor: 300_000, txns });
  // Next due 20 December, 33 days away: outside the 30-day horizon.
  assertEquals(forecast!.projectedEnd.knownBalanceMinor, 300_000);
});

// --- Declared recurring payments (Recurring payments) ----------------------
const declaredRent = {
  name: "Rent", direction: "out" as const, amountMinor: 100_000, cadence: "monthly" as const,
  intervalCount: 1, anchorDate: "2026-09-20", nextDueDate: "2026-11-20", endsOn: null,
  payeeNames: ["Landlord"],
};

Deno.test("a declared payment replaces the guessed one for the same payee, and is taken out once", () => {
  const { forecast, recurring } = buildWalletForecast({
    ...base, balanceMinor: 300_000, txns: pastRent, declared: [declaredRent],
  });
  assertEquals(recurring.length, 0);
  assertEquals(forecast!.projectedEnd.knownBalanceMinor, 200_000);
  assertEquals(forecast!.points[1].dayOffset, 3);
});

Deno.test("each due date of a declared payment in the horizon counts", () => {
  const weekly = { ...declaredRent, name: "Helper", cadence: "weekly" as const, amountMinor: 5_000,
    anchorDate: "2026-11-18", nextDueDate: "2026-11-18", payeeNames: [] };
  const { forecast } = buildWalletForecast({ ...base, balanceMinor: 100_000, txns: [], declared: [weekly] });
  // 18, 25 Nov, 2, 9, 16 Dec: five in the 30 days to 17 Dec.
  assertEquals(forecast!.projectedEnd.knownBalanceMinor, 75_000);
});

Deno.test("declared income comes in, and its payer's history leaves the money-in rate", () => {
  // A pay of 6,000: near the other receipts, so it is not set aside as a windfall.
  const salary = { ...declaredRent, name: "Salary", direction: "in" as const, amountMinor: 6_000,
    nextDueDate: "2026-11-25", payeeNames: ["Employer"] };
  const pay = (id: string, d: number): ForecastTxn => ({ ...tx(id, "in", 6_000, d), counterpartyName: "Employer" });
  const txns = [...busy, pay("s1", 23), pay("s2", 53), pay("s3", 83)];
  const without = buildWalletForecast({ ...base, balanceMinor: 100_000, txns });
  const withSalary = buildWalletForecast({ ...base, balanceMinor: 100_000, txns, declared: [salary] });
  assertEquals(withSalary.forecast!.scheduledInMinor, 6_000);
  // The salary is no longer also spread over every day as "typical money in".
  assertEquals(withSalary.rates.dailyInMinor < without.rates.dailyInMinor, true);
});

Deno.test("an overdue declared payment still counts, today; one that has ended does not", () => {
  const late = { ...declaredRent, anchorDate: "2026-09-10", nextDueDate: "2026-11-10" };
  const { forecast } = buildWalletForecast({ ...base, balanceMinor: 300_000, txns: [], declared: [late] });
  // 10 Nov (late, so counted today) and 10 Dec.
  assertEquals(forecast!.scheduledOutMinor, -200_000);
  assertEquals(forecast!.projectedLow.dayOffset <= 23, true);
  const ended = { ...declaredRent, endsOn: "2026-11-01", nextDueDate: "2026-11-20" };
  const after = buildWalletForecast({ ...base, balanceMinor: 300_000, txns: [], declared: [ended] });
  assertEquals(after.forecast!.projectedEnd.knownBalanceMinor, 300_000);
});

Deno.test("only the declared payment's own history leaves the rates, not everything from that payee", () => {
  // Rent to the landlord is declared; a one-off 3,000 repair paid to the same landlord is everyday spending.
  const repairs: ForecastTxn[] = Array.from({ length: 12 }, (_, n) => ({
    ...tx(`r${n}`, "out", 3_000, 3 + n * 6), counterpartyName: "Landlord",
  }));
  const txns = [...busy, ...repairs];
  const kept = buildWalletForecast({ ...base, balanceMinor: 100_000, txns, declared: [declaredRent] });
  const none = buildWalletForecast({ ...base, balanceMinor: 100_000, txns });
  assertEquals(kept.rates.dailyOutMinor, none.rates.dailyOutMinor);
});

Deno.test("the name on the transaction it was made from also identifies the payee", () => {
  const typed = { ...declaredRent, payeeNames: ["My rent", "Landlord"] };
  const { recurring } = buildWalletForecast({ ...base, balanceMinor: 300_000, txns: pastRent, declared: [typed] });
  assertEquals(recurring.length, 0);
});

Deno.test("rent typed by hand (no payee) replaces the guessed rent on the same day, so it is taken out once", () => {
  const typed = { ...declaredRent, payeeNames: [] };
  const { forecast, recurring } = buildWalletForecast({ ...base, balanceMinor: 300_000, txns: pastRent, declared: [typed] });
  assertEquals(recurring.length, 0);
  assertEquals(forecast!.projectedEnd.knownBalanceMinor, 200_000);
});

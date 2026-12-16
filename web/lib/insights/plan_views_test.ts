import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import type { WalletForecastEntry } from "../intelligence/forecast-api.ts";
import { buildBusinessCashFlow, businessCashFlowCsv, cashLeft, plainAmount } from "./business-cash-flow.ts";
import { computeOverview, type InsightFact } from "./insights-math.ts";
import { combineForecasts, combineWallets, totalBalance, type WalletBalanceInput } from "./wallets-overview.ts";

const PREV = { from: "2026-07-01T00:00:00.000Z", to: "2026-08-01T00:00:00.000Z" };
const NOW = { from: "2026-08-01T00:00:00.000Z", to: "2026-09-01T00:00:00.000Z" };
const NONE = new Set<string>();

const fact = (id: string, effect: number, day: string, over: Partial<InsightFact> = {}): InsightFact => ({
  id, direction: effect > 0 ? "in" : "out", principalEffectRwf: effect, feeEffectRwf: 0,
  category: effect > 0 ? "Sales" : "Stock", transactionType: effect > 0 ? "received" : "sent",
  counterpartyId: null, counterpartyName: null, accountId: "a", currency: "RWF", settlement: "settled",
  occurredAt: `2026-${day}T09:00:00.000Z`, ...over,
});
const wallet = (id: string, amount: bigint | null, over: Partial<WalletBalanceInput> = {}): WalletBalanceInput => ({
  id, name: id.toUpperCase(), currency: "RWF",
  balance: { status: amount === null ? "unavailable" : "confirmed", amountMinor: amount, asOf: null }, ...over,
});
const facts = [
  fact("p1", 50_000, "07-10"),
  fact("p2", -20_000, "07-12"),
  fact("n1", 100_000, "08-02"),
  fact("n2", -31_000, "08-05"),
  fact("n3", -10_000, "08-06", { accountId: "b", category: "Rent" }),
  fact("t1", -5_000, "08-07"),
  fact("t2", 5_000, "08-07", { accountId: "b" }),
  fact("old", -4_000, "08-08", { accountId: "archived" }),
  fact("usd", 900, "08-09", { currency: "USD", accountId: "u" }),
];
const linked = new Set(["t1", "t2"]);
const current = computeOverview(facts, NOW, linked), previous = computeOverview(facts, PREV, linked);
const wallets = [wallet("a", 80_000n), wallet("b", null), wallet("u", 900n, { currency: "USD" })];

Deno.test("wallets: rows plus other activity equal the totals, and own transfers count nowhere", () => {
  const rwf = combineWallets(wallets, current, previous).find((c) => c.currency === "RWF")!;
  assertEquals([rwf.moneyInMinor, rwf.moneyOutMinor, rwf.netMinor], [100_000n, 45_000n, 55_000n]);
  assertEquals(rwf.other, { moneyInMinor: 0n, moneyOutMinor: 4_000n });
  const out = rwf.wallets.reduce((n, w) => n + w.moneyOutMinor, 0n) + rwf.other!.moneyOutMinor;
  assertEquals(out, rwf.moneyOutMinor);
  assertEquals(rwf.ownTransfers.count, 2);
  assertEquals(rwf.compare.moneyIn.previousMinor, 50_000n);
});

Deno.test("wallets: currencies are never added together", () => {
  const all = combineWallets(wallets, current, previous);
  assertEquals(all.map((c) => [c.currency, c.balance.totalMinor]), [["RWF", 80_000n], ["USD", 900n]]);
  assertEquals(all[1].compare.moneyIn.previousMinor, null);
});

Deno.test("wallets: an unknown balance is named, never counted as zero", () => {
  assertEquals(totalBalance([wallet("a", 5n), wallet("b", null)]), { totalMinor: 5n, walletsCounted: 1, unknown: ["B"], outOfDate: [] });
  assertEquals(totalBalance([wallet("b", null)]).totalMinor, null);
});

const entry = (walletId: string, opening: number, points: [number, number][], net: number, over: Record<string, unknown> = {}) => ({
  walletId, name: walletId, balanceAsOf: null,
  forecast: {
    currency: "RWF", horizonDays: 30, openingBalanceMinor: opening,
    points: points.map(([dayOffset, knownBalanceMinor]) => ({ dayOffset, knownBalanceMinor, label: "" })),
    projectedEnd: {
      knownBalanceMinor: points.at(-1)![1],
      estimatedBalanceMinor: points.at(-1)![1] + net * 30,
      noIncomeBalanceMinor: points.at(-1)![1] + net * 30,
    },
    ...over,
  },
}) as unknown as WalletForecastEntry;

Deno.test("forecast: the total is the sum, and a short wallet is named even when the total lasts", () => {
  const f = combineForecasts([
    entry("main", 900_000, [[0, 900_000], [5, 800_000], [30, 800_000]], -1_000),
    entry("small", 10_000, [[0, 10_000], [30, 10_000]], -1_000),
  ])!;
  assertEquals([f.openingMinor, f.scheduledEndMinor, f.estimatedEndMinor], [910_000, 810_000, 750_000]);
  assertEquals(f.runsOutInDays, null);
  assertEquals(f.shortWallets.map((w) => w.walletId), ["small"]);
  assertEquals(combineForecasts([]), null);
});

Deno.test("forecast: different currencies or horizons are refused, not mixed", () => {
  const a = entry("a", 1, [[0, 1], [30, 1]], 0);
  assertThrows(() => combineForecasts([a, entry("b", 1, [[0, 1], [30, 1]], 0, { currency: "USD" })]));
  assertThrows(() => combineForecasts([a, entry("b", 1, [[0, 1], [30, 1]], 0, { horizonDays: 7 })]));
});

const business = (over = {}) =>
  buildBusinessCashFlow({
    facts, linked, current, previous, wallets,
    boundaries: [{ walletId: "a", openingMinor: 20_000n, closingMinor: 80_000n }], ...over,
  });

Deno.test("business: categories add up to money in and money out", () => {
  const b = business()[0];
  const sum = (rows: { amountMinor: bigint }[]) => rows.reduce((n, r) => n + r.amountMinor, 0n);
  assertEquals(sum(b.inByCategory), b.moneyInMinor);
  assertEquals(sum(b.outByCategory), b.moneyOutMinor);
  assertEquals(b.outByCategory.map((c) => c.category), ["Stock", "Rent"]);
  assertEquals(b.outByCategory[0].comparison.previousMinor, 20_000n);
});

Deno.test("business: start and end balances cover only wallets that have both, and name the rest", () => {
  assertEquals(business()[0].balances, { openingMinor: 20_000n, closingMinor: 80_000n, walletsCounted: 1, leftOut: ["B"] });
  assertEquals(business({ boundaries: [] })[0].balances, null);
});

Deno.test("business: cash left uses the period's own pace", () => {
  const b = business()[0];
  assertEquals(b.pace!.days, 31);
  assertEquals(b.cashLeft.days, 55); // 80,000 / (45,000 / 31)
});

Deno.test("business: no pace from a short history, and no invented days", () => {
  const young = [fact("x", -1_000, "08-28")];
  const b = buildBusinessCashFlow({
    facts: young, linked: NONE, wallets, boundaries: [],
    current: computeOverview(young, NOW, NONE), previous: computeOverview(young, PREV, NONE),
  })[0];
  assertEquals([b.pace, b.cashLeft.days], [null, null]);
});

Deno.test("business: an empty wallet covers no days; a very long runway says more than a year", () => {
  const b = business()[0];
  const o = current.currencies.find((c) => c.currency === "RWF")!;
  assertEquals(cashLeft(totalBalance([wallet("a", 0n)]), o, b.pace).days, 0);
  assertEquals(cashLeft(totalBalance([wallet("a", 10n ** 12n)]), o, b.pace).moreThanAYear, true);
});

Deno.test("business: nothing recorded gives no blocks", () => {
  const empty = computeOverview([], NOW, NONE);
  assertEquals(buildBusinessCashFlow({ facts: [], linked: NONE, current: empty, previous: empty, wallets, boundaries: [] }), []);
});

Deno.test("csv: names cannot run as formulas, and amounts stay numbers", () => {
  const odd = [fact("x", -2_500, "08-03", { category: "=HYPERLINK(1)" })];
  const csv = businessCashFlowCsv(
    buildBusinessCashFlow({
      facts: odd, linked: NONE, wallets: [], boundaries: [],
      current: computeOverview(odd, NOW, NONE), previous: computeOverview(odd, PREV, NONE),
    }),
    { from: "2026-08-01", to: "2026-08-31" },
  );
  assertEquals(csv.includes(`"'=HYPERLINK(1)","RWF",2500,`), true);
  assertEquals(csv.includes(`"Net","RWF",-2500,`), true);
  assertEquals([plainAmount(-2505n, "USD"), plainAmount(null, "RWF")], ["-25.05", ""]);
});

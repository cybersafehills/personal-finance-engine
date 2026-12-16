// Business cash flow: an organisation Space's money in and out for a period. PURE (no I/O).
// The totals come from the Insights core, so they always agree with the Insights page.

import { csvRow } from "../integrations/export/csv-safe.ts";
import { minorUnitsPerMajor, isSupportedCurrency } from "../money.ts";
import {
  applyDrilldown,
  compare,
  type Comparison,
  type CurrencyOverview,
  type InsightFact,
  type InsightsOverview,
  UNCATEGORIZED,
} from "./insights-math.ts";
import { serializeComparison } from "./insights-api.ts";
import {
  type BalanceTotal,
  compareFlows,
  type FlowComparison,
  serializeBalanceTotal,
  serializeFlowComparison,
  serializeOther,
  serializeWalletActivity,
  totalBalance,
  walletActivity,
  type WalletActivity,
  type WalletBalanceInput,
  type WalletsCurrency,
} from "./wallets-overview.ts";

const DAY_MS = 86_400_000;
/** Fewer days than this and a weekly average would mislead. */
export const MIN_PACE_DAYS = 14;
/** Beyond this, "more than a year" is all that is honest. */
export const MAX_CASH_DAYS = 365;

export type CashFlowCategory = {
  category: string;
  amountMinor: bigint;
  shareBps: number;
  comparison: Comparison;
};
/** Recorded balances at the two ends of the period. `known` is every wallet that has both. */
export type PeriodBalances = { openingMinor: bigint; closingMinor: bigint; walletsCounted: number; leftOut: string[] };
export type WeeklyPace = { days: number; inMinor: bigint; outMinor: bigint; netMinor: bigint };
export type CashLeft = {
  balance: BalanceTotal;
  /** Days the known cash covers at the recent rate of money out, if nothing came in. Null = cannot say. */
  days: number | null;
  moreThanAYear: boolean;
};
export type BusinessCashFlow = {
  currency: string;
  moneyInMinor: bigint;
  moneyOutMinor: bigint;
  netMinor: bigint;
  compare: FlowComparison;
  inByCategory: CashFlowCategory[];
  outByCategory: CashFlowCategory[];
  wallets: WalletActivity[];
  other: WalletsCurrency["other"];
  balances: PeriodBalances | null;
  pace: WeeklyPace | null;
  cashLeft: CashLeft;
};
export type BoundaryBalance = { walletId: string; openingMinor: bigint | null; closingMinor: bigint | null };

export type BusinessInput = {
  facts: readonly InsightFact[];
  linked: ReadonlySet<string>;
  current: InsightsOverview;
  previous: InsightsOverview;
  wallets: readonly WalletBalanceInput[];
  boundaries: readonly BoundaryBalance[];
};

function incomeByCategory(facts: readonly InsightFact[], o: CurrencyOverview | undefined, linked: ReadonlySet<string>) {
  const totals = new Map<string, bigint>();
  if (!o) return totals;
  for (const f of applyDrilldown(facts, o.drilldowns.money_in, linked)) {
    const key = f.category?.trim() || UNCATEGORIZED;
    totals.set(key, (totals.get(key) ?? 0n) + BigInt(f.principalEffectRwf));
  }
  return totals;
}
const spendingByCategory = (o: CurrencyOverview | undefined) =>
  new Map((o?.byCategory ?? []).map((c) => [c.category, c.amountMinor]));

function categories(now: Map<string, bigint>, before: Map<string, bigint> | null, total: bigint): CashFlowCategory[] {
  return [...new Set([...now.keys(), ...(before?.keys() ?? [])])]
    .map((category) => {
      const amountMinor = now.get(category) ?? 0n;
      return {
        category,
        amountMinor,
        shareBps: total > 0n && amountMinor > 0n ? Number((amountMinor * 10000n) / total) : 0,
        comparison: compare(amountMinor, before ? before.get(category) ?? 0n : null),
      };
    })
    .filter((c) => c.amountMinor !== 0n || c.comparison.previousMinor !== 0n)
    .sort((a, b) =>
      a.amountMinor === b.amountMinor ? a.category.localeCompare(b.category) : a.amountMinor > b.amountMinor ? -1 : 1
    );
}

/**
 * Average per week over the part of the period the ledger covers: from the period's start when
 * there is older activity, otherwise from the first transaction. A business that started three
 * weeks ago is not averaged over a whole quarter.
 */
export function weeklyPace(o: CurrencyOverview, facts: readonly InsightFact[], from: string, to: string): WeeklyPace | null {
  let first: string | null = null;
  for (const f of facts) {
    if (f.currency === o.currency && f.settlement === "settled" && (!first || f.occurredAt < first)) first = f.occurredAt;
  }
  if (!first) return null;
  const start = first > from ? first : from;
  const days = Math.ceil((Date.parse(to) - Date.parse(start)) / DAY_MS);
  if (days < MIN_PACE_DAYS) return null;
  const weekly = (v: bigint) => (v * 7n) / BigInt(days);
  const inMinor = weekly(o.moneyInMinor), outMinor = weekly(o.moneyOutMinor);
  return { days, inMinor, outMinor, netMinor: inMinor - outMinor };
}

export function cashLeft(balance: BalanceTotal, o: CurrencyOverview | undefined, pace: WeeklyPace | null): CashLeft {
  if (balance.totalMinor === null || !o || !pace || o.moneyOutMinor <= 0n) return { balance, days: null, moreThanAYear: false };
  if (balance.totalMinor <= 0n) return { balance, days: 0, moreThanAYear: false };
  const days = (balance.totalMinor * BigInt(pace.days)) / o.moneyOutMinor;
  return days > BigInt(MAX_CASH_DAYS)
    ? { balance, days: MAX_CASH_DAYS, moreThanAYear: true }
    : { balance, days: Number(days), moreThanAYear: false };
}

function periodBalances(wallets: readonly WalletBalanceInput[], boundaries: readonly BoundaryBalance[]): PeriodBalances | null {
  const byId = new Map(boundaries.map((b) => [b.walletId, b]));
  let openingMinor = 0n, closingMinor = 0n, walletsCounted = 0;
  const leftOut: string[] = [];
  for (const w of wallets) {
    const b = byId.get(w.id);
    if (!b || b.openingMinor === null || b.closingMinor === null) {
      leftOut.push(w.name);
      continue;
    }
    openingMinor += b.openingMinor;
    closingMinor += b.closingMinor;
    walletsCounted++;
  }
  return walletsCounted ? { openingMinor, closingMinor, walletsCounted, leftOut } : null;
}

/** One block per currency with activity in either period. Empty = nothing recorded. */
export function buildBusinessCashFlow(i: BusinessInput): BusinessCashFlow[] {
  const { from, to } = i.current.scope;
  const currencies = [...new Set([...i.current.currencies, ...i.previous.currencies].map((c) => c.currency))].sort();
  return currencies.map((currency) => {
    const now = i.current.currencies.find((c) => c.currency === currency);
    const before = i.previous.currencies.find((c) => c.currency === currency);
    const own = i.wallets.filter((w) => w.currency === currency);
    const pace = now ? weeklyPace(now, i.facts, from, to) : null;
    return {
      currency,
      moneyInMinor: now?.moneyInMinor ?? 0n,
      moneyOutMinor: now?.moneyOutMinor ?? 0n,
      netMinor: now?.netMinor ?? 0n,
      compare: compareFlows(now, before),
      inByCategory: categories(
        incomeByCategory(i.facts, now, i.linked),
        before ? incomeByCategory(i.facts, before, i.linked) : null,
        now?.moneyInMinor ?? 0n,
      ),
      outByCategory: categories(spendingByCategory(now), before ? spendingByCategory(before) : null, now?.moneyOutMinor ?? 0n),
      ...walletActivity(own, now),
      balances: periodBalances(own, i.boundaries),
      pace,
      cashLeft: cashLeft(totalBalance(own), now, pace),
    };
  });
}

// ------------------------------ serialisation ------------------------------

const s = (v: bigint) => v.toString();
const serializeCategory = (c: CashFlowCategory) => ({
  category: c.category,
  amount_minor: s(c.amountMinor),
  share_bps: c.shareBps,
  comparison: serializeComparison(c.comparison),
});

export function serializeBusinessCashFlow(b: BusinessCashFlow) {
  return {
    currency: b.currency,
    money_in_minor: s(b.moneyInMinor),
    money_out_minor: s(b.moneyOutMinor),
    net_minor: s(b.netMinor),
    compare: serializeFlowComparison(b.compare),
    in_by_category: b.inByCategory.map(serializeCategory),
    out_by_category: b.outByCategory.map(serializeCategory),
    wallets: b.wallets.map(serializeWalletActivity),
    other: serializeOther(b.other),
    balances: b.balances && {
      opening_minor: s(b.balances.openingMinor),
      closing_minor: s(b.balances.closingMinor),
      wallets_counted: b.balances.walletsCounted,
      left_out: b.balances.leftOut,
    },
    weekly: b.pace && {
      days: b.pace.days,
      money_in_minor: s(b.pace.inMinor),
      money_out_minor: s(b.pace.outMinor),
      net_minor: s(b.pace.netMinor),
    },
    cash_left: {
      balance: serializeBalanceTotal(b.cashLeft.balance),
      days: b.cashLeft.days,
      more_than_a_year: b.cashLeft.moreThanAYear,
    },
  };
}

/** A plain decimal for spreadsheets ("12345", "-25.00"), by digit arithmetic only. */
export function plainAmount(v: bigint | null, currency: string): string {
  if (v === null) return "";
  const per = isSupportedCurrency(currency) ? BigInt(minorUnitsPerMajor(currency)) : 1n;
  const a = v < 0n ? -v : v;
  const places = per.toString().length - 1;
  return `${v < 0n ? "-" : ""}${a / per}${places ? `.${(a % per).toString().padStart(places, "0")}` : ""}`;
}

export function businessCashFlowCsv(blocks: readonly BusinessCashFlow[], period: { from: string; to: string }): string {
  const rows: string[] = [
    csvRow(["Period", `${period.from} to ${period.to}`]),
    csvRow(["Section", "Item", "Currency", "This period", "Previous period"]),
  ];
  for (const b of blocks) {
    // Numbers are written bare: the formula guard would turn "-25" into text.
    const line = (section: string, item: string, now: bigint | null, before: bigint | null) =>
      rows.push(`${csvRow([section, item, b.currency])},${plainAmount(now, b.currency)},${plainAmount(before, b.currency)}`);
    line("Summary", "Money in", b.moneyInMinor, b.compare.moneyIn.previousMinor);
    line("Summary", "Money out", b.moneyOutMinor, b.compare.moneyOut.previousMinor);
    line("Summary", "Net", b.netMinor, b.compare.net.previousMinor);
    if (b.balances) {
      line("Summary", "Opening balance", b.balances.openingMinor, null);
      line("Summary", "Closing balance", b.balances.closingMinor, null);
    }
    for (const c of b.inByCategory) line("Money in by category", c.category, c.amountMinor, c.comparison.previousMinor);
    for (const c of b.outByCategory) line("Money out by category", c.category, c.amountMinor, c.comparison.previousMinor);
    for (const w of b.wallets) {
      line("Money in by wallet", w.name, w.moneyInMinor, null);
      line("Money out by wallet", w.name, w.moneyOutMinor, null);
    }
    if (b.other) {
      line("Money in by wallet", "Other activity", b.other.moneyInMinor, null);
      line("Money out by wallet", "Other activity", b.other.moneyOutMinor, null);
    }
  }
  return rows.join("\r\n") + "\r\n";
}

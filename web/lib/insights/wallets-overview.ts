// Multi-wallet intelligence: every wallet in the Space read together. PURE (no I/O).
//
// It adds nothing to the accounting: money in, out and net come from the Insights core
// (computeOverview), where transfers between your own wallets are already excluded, and the
// look-ahead is the sum of the per-wallet forecasts. Currencies are never added together, and a
// wallet with no known balance is named, never counted as zero.

import type { WalletForecastEntry } from "../intelligence/forecast-api.ts";
import { runOutInDays } from "../intelligence/run-out.ts";
import { serializeComparison } from "./insights-api.ts";
import { compare, type Comparison, type CurrencyOverview, type InsightsOverview } from "./insights-math.ts";

export type WalletBalanceInput = {
  id: string;
  name: string;
  currency: string;
  balance: {
    status: "confirmed" | "estimated" | "stale" | "unavailable";
    amountMinor: bigint | null;
    asOf: string | null;
  };
};

export type WalletActivity = {
  walletId: string;
  name: string;
  balanceMinor: bigint | null;
  balanceStatus: WalletBalanceInput["balance"]["status"];
  balanceAsOf: string | null;
  moneyInMinor: bigint;
  moneyOutMinor: bigint;
  netMinor: bigint;
  /** Share of all money out, in basis points. */
  outShareBps: number;
};

export type BalanceTotal = {
  /** Null when no wallet in this currency has a known balance. */
  totalMinor: bigint | null;
  walletsCounted: number;
  /** Wallets left out of the total because their balance is not known. */
  unknown: string[];
  /** Wallets counted at their last known balance, which may be out of date. */
  outOfDate: string[];
};

export type FlowComparison = { moneyIn: Comparison; moneyOut: Comparison; net: Comparison };

export type WalletsCurrency = {
  currency: string;
  balance: BalanceTotal;
  moneyInMinor: bigint;
  moneyOutMinor: bigint;
  netMinor: bigint;
  compare: FlowComparison;
  /** Moved between your own wallets: not money in or out. */
  ownTransfers: { amountMinor: bigint; count: number };
  wallets: WalletActivity[];
  /** Activity on archived wallets or with no wallet recorded, so the rows add up to the totals. */
  other: { moneyInMinor: bigint; moneyOutMinor: bigint } | null;
};

export function totalBalance(wallets: readonly WalletBalanceInput[]): BalanceTotal {
  const known = wallets.filter((w) => w.balance.amountMinor !== null);
  return {
    totalMinor: known.length ? known.reduce((sum, w) => sum + w.balance.amountMinor!, 0n) : null,
    walletsCounted: known.length,
    unknown: wallets.filter((w) => w.balance.amountMinor === null).map((w) => w.name),
    outOfDate: known.filter((w) => w.balance.status === "stale").map((w) => w.name),
  };
}

export function compareFlows(
  now: CurrencyOverview | undefined,
  before: CurrencyOverview | undefined,
): FlowComparison {
  return {
    moneyIn: compare(now?.moneyInMinor ?? 0n, before ? before.moneyInMinor : null),
    moneyOut: compare(now?.moneyOutMinor ?? 0n, before ? before.moneyOutMinor : null),
    net: compare(now?.netMinor ?? 0n, before ? before.netMinor : null),
  };
}

/** One row per wallet, the busiest first, plus whatever belongs to no listed wallet. */
export function walletActivity(
  wallets: readonly WalletBalanceInput[],
  o: CurrencyOverview | undefined,
): { wallets: WalletActivity[]; other: WalletsCurrency["other"] } {
  const byId = new Map((o?.byAccount ?? []).map((a) => [a.accountId, a]));
  const totalOut = o?.moneyOutMinor ?? 0n;
  let restIn = o?.moneyInMinor ?? 0n, restOut = totalOut;
  const rows = wallets.map((w): WalletActivity => {
    const a = byId.get(w.id);
    const moneyInMinor = a?.moneyInMinor ?? 0n, moneyOutMinor = a?.moneyOutMinor ?? 0n;
    restIn -= moneyInMinor;
    restOut -= moneyOutMinor;
    return {
      walletId: w.id,
      name: w.name,
      balanceMinor: w.balance.amountMinor,
      balanceStatus: w.balance.status,
      balanceAsOf: w.balance.asOf,
      moneyInMinor,
      moneyOutMinor,
      netMinor: moneyInMinor - moneyOutMinor,
      outShareBps: totalOut > 0n && moneyOutMinor > 0n ? Number((moneyOutMinor * 10000n) / totalOut) : 0,
    };
  });
  const moved = (w: WalletActivity) => w.moneyInMinor + w.moneyOutMinor;
  rows.sort((a, b) => moved(a) === moved(b) ? a.name.localeCompare(b.name) : moved(a) > moved(b) ? -1 : 1);
  return { wallets: rows, other: restIn !== 0n || restOut !== 0n ? { moneyInMinor: restIn, moneyOutMinor: restOut } : null };
}

export function combineWallets(
  wallets: readonly WalletBalanceInput[],
  current: InsightsOverview,
  previous: InsightsOverview,
): WalletsCurrency[] {
  const currencies = [...new Set([...wallets.map((w) => w.currency), ...current.currencies.map((c) => c.currency)])].sort();
  return currencies.map((currency) => {
    const own = wallets.filter((w) => w.currency === currency);
    const now = current.currencies.find((c) => c.currency === currency);
    const before = previous.currencies.find((c) => c.currency === currency);
    return {
      currency,
      balance: totalBalance(own),
      moneyInMinor: now?.moneyInMinor ?? 0n,
      moneyOutMinor: now?.moneyOutMinor ?? 0n,
      netMinor: now?.netMinor ?? 0n,
      compare: compareFlows(now, before),
      ownTransfers: now?.transfersExcluded ?? { amountMinor: 0n, count: 0 },
      ...walletActivity(own, now),
    };
  });
}

export type CombinedForecast = {
  currency: string;
  horizonDays: number;
  walletsCounted: number;
  openingMinor: number;
  /** Repeating payments and bills only. */
  scheduledEndMinor: number;
  /** Also the usual spending and income. */
  estimatedEndMinor: number;
  /** Usual spending, but nothing new coming in. */
  noIncomeEndMinor: number;
  /** When the money across all wallets would run out, or null if it lasts. */
  runsOutInDays: number | null;
  /** Wallets that run out on their own, soonest first, even if the total lasts. */
  shortWallets: { walletId: string; name: string; inDays: number }[];
};

/** Adds the per-wallet forecasts of one currency and one horizon. Null when there are none. */
export function combineForecasts(entries: readonly WalletForecastEntry[]): CombinedForecast | null {
  const first = entries[0]?.forecast;
  if (!first) return null;
  if (entries.some((e) => e.forecast.currency !== first.currency || e.forecast.horizonDays !== first.horizonDays)) {
    throw new RangeError("forecast_scope_mismatch");
  }
  const sum = (pick: (f: WalletForecastEntry["forecast"]) => number) => {
    const total = entries.reduce((n, e) => n + pick(e.forecast), 0);
    if (!Number.isSafeInteger(total)) throw new RangeError("forecast_amount_unavailable");
    return total;
  };
  const scheduledEndMinor = sum((f) => f.projectedEnd.knownBalanceMinor);
  const estimatedEndMinor = sum((f) => f.projectedEnd.estimatedBalanceMinor);
  // Each wallet's scheduled balance only changes on its own checkpoints, so on any day it is the
  // value at the latest checkpoint reached.
  const days = [...new Set(entries.flatMap((e) => e.forecast.points.map((p) => p.dayOffset)))].sort((a, b) => a - b);
  const points = days.map((dayOffset) => ({
    dayOffset,
    knownBalanceMinor: sum((f) => f.points.filter((p) => p.dayOffset <= dayOffset).at(-1)!.knownBalanceMinor),
  }));
  return {
    currency: first.currency,
    horizonDays: first.horizonDays,
    walletsCounted: entries.length,
    openingMinor: sum((f) => f.openingBalanceMinor),
    scheduledEndMinor,
    estimatedEndMinor,
    noIncomeEndMinor: sum((f) => f.projectedEnd.noIncomeBalanceMinor),
    runsOutInDays: runOutInDays({
      horizonDays: first.horizonDays,
      points,
      projectedEnd: { knownBalanceMinor: scheduledEndMinor, estimatedBalanceMinor: estimatedEndMinor },
    }),
    shortWallets: entries
      .map((e) => ({ walletId: e.walletId, name: e.name, inDays: runOutInDays(e.forecast) }))
      .filter((w): w is { walletId: string; name: string; inDays: number } => w.inDays !== null)
      .sort((a, b) => a.inDays - b.inDays || a.name.localeCompare(b.name)),
  };
}

// ------------------------------ serialisation ------------------------------

const s = (v: bigint | number | null) => v === null ? null : v.toString();

export const serializeFlowComparison = (c: FlowComparison) => ({
  money_in: serializeComparison(c.moneyIn),
  money_out: serializeComparison(c.moneyOut),
  net: serializeComparison(c.net),
});
export const serializeBalanceTotal = (b: BalanceTotal) => ({
  total_minor: s(b.totalMinor),
  wallets_counted: b.walletsCounted,
  unknown: b.unknown,
  out_of_date: b.outOfDate,
});
export const serializeWalletActivity = (w: WalletActivity) => ({
  wallet_id: w.walletId,
  name: w.name,
  balance_minor: s(w.balanceMinor),
  balance_status: w.balanceStatus,
  balance_as_of: w.balanceAsOf,
  money_in_minor: s(w.moneyInMinor),
  money_out_minor: s(w.moneyOutMinor),
  net_minor: s(w.netMinor),
  out_share_bps: w.outShareBps,
});
export const serializeOther = (o: WalletsCurrency["other"]) =>
  o && { money_in_minor: s(o.moneyInMinor), money_out_minor: s(o.moneyOutMinor) };

export function serializeWalletsCurrency(c: WalletsCurrency) {
  return {
    currency: c.currency,
    balance: serializeBalanceTotal(c.balance),
    money_in_minor: s(c.moneyInMinor),
    money_out_minor: s(c.moneyOutMinor),
    net_minor: s(c.netMinor),
    compare: serializeFlowComparison(c.compare),
    own_transfers: { amount_minor: s(c.ownTransfers.amountMinor), count: c.ownTransfers.count },
    wallets: c.wallets.map(serializeWalletActivity),
    other: serializeOther(c.other),
  };
}
export function serializeCombinedForecast(f: CombinedForecast) {
  return {
    currency: f.currency,
    horizon_days: f.horizonDays,
    wallets_counted: f.walletsCounted,
    opening_minor: s(f.openingMinor),
    scheduled_end_minor: s(f.scheduledEndMinor),
    estimated_end_minor: s(f.estimatedEndMinor),
    no_income_end_minor: s(f.noIncomeEndMinor),
    runs_out_in_days: f.runsOutInDays,
    short_wallets: f.shortWallets.map((w) => ({ wallet_id: w.walletId, name: w.name, in_days: w.inDays })),
  };
}

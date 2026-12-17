import "server-only";
import { cache } from "react";
import { fetchInsightFacts } from "../insights/insights-data";
import { computeOverview, computeTrend } from "../insights/insights-math";
import { drilldownHref, insightsQueryString, type InsightsQuery } from "../insights/insights-params";
import { kigaliDateKey } from "../kigali-time";
import { formatMoney } from "../insights/insights-facts";
import { isOneLedger3FlagEnabled } from "../oneledger3-flags";
import { getActiveWorkspaceId } from "../queries";
import {
  bucketLabel,
  fillTrendWindow,
  monthStartIso,
  monthsWindow,
  retainedPercent,
  spendingSlices,
  type TrendMonths,
  type TrendWindow,
} from "./home-math";

// Home's spending breakdown, cash-flow trend and the Cash flow page. Every
// figure comes from the shared Insights core (the same one the mobile app reads
// through /api/mobile/insights/overview), behind the same flag. Amounts leave
// here already formatted, plus bar sizes as whole percentages.

const TIME_ZONE = "Africa/Kigali";

export type SpendingBlock = {
  currency: string;
  totalText: string;
  negative: boolean;
  /** `href` opens the rows behind the figure, for this month only. */
  rows: { label: string; amountText: string; share: number; href: string }[];
};

export type TrendBlock = {
  currency: string;
  incomeText: string;
  spentText: string;
  netText: string;
  retained: number | null;
  points: { key: string; label: string; inText: string; outText: string; inHeight: number; outHeight: number }[];
};

export type CashFlowResult =
  | { state: "off" }
  | { state: "error"; message: string }
  | { state: "ok"; blocks: TrendBlock[] };

export async function isHomeCashFlowEnabled(): Promise<boolean> {
  return (await enabledWorkspace()) !== null;
}

async function enabledWorkspace(): Promise<string | null> {
  const workspaceId = await getActiveWorkspaceId();
  return workspaceId && isOneLedger3FlagEnabled(process.env, "INSIGHTS_CENTER", workspaceId)
    ? workspaceId
    : null;
}

const loadFacts = cache(async (workspaceId: string, from: string, to: string) => {
  const result = await fetchInsightFacts(workspaceId, from, to);
  // A capped read would silently undercount, so it is an error, not a total.
  if (result.truncated) throw new Error("range_too_large");
  return result;
});

function trendBlocks(
  data: Awaited<ReturnType<typeof loadFacts>>,
  window: TrendWindow,
): TrendBlock[] {
  const scope = { from: window.from, to: window.to };
  return computeOverview(data.facts, scope, data.linked).currencies.map((c) => {
    const buckets = fillTrendWindow(
      computeTrend(data.facts, scope, c.currency, data.linked, window.granularity, TIME_ZONE),
      window,
    );
    const peak = buckets.reduce((max, b) => {
      const high = b.moneyInMinor > b.moneyOutMinor ? b.moneyInMinor : b.moneyOutMinor;
      return high > max ? high : max;
    }, 0n);
    const height = (v: bigint) => (peak > 0n && v > 0n ? Math.max(2, Number((v * 100n) / peak)) : 0);
    return {
      currency: c.currency,
      incomeText: formatMoney(c.moneyInMinor, c.currency),
      spentText: formatMoney(c.moneyOutMinor, c.currency),
      netText: formatMoney(c.netMinor, c.currency, { signed: true }),
      retained: retainedPercent(c.moneyInMinor, c.moneyOutMinor),
      points: buckets.map((b) => ({
        key: b.bucketStart,
        label: bucketLabel(b.bucketStart, window.granularity),
        inText: formatMoney(b.moneyInMinor, c.currency),
        outText: formatMoney(b.moneyOutMinor, c.currency),
        inHeight: height(b.moneyInMinor),
        outHeight: height(b.moneyOutMinor),
      })),
    };
  });
}

/** null = the Insights flag is off for this Space, so Home shows neither section. */
export async function getHomeCashFlow(
  trendMonths: TrendMonths = 6,
  now = new Date(),
): Promise<
  | null
  | { state: "error" }
  | { state: "ok"; spending: SpendingBlock[]; trend: TrendBlock[] }
> {
  const workspaceId = await enabledWorkspace();
  if (!workspaceId) return null;
  try {
    const window = monthsWindow(trendMonths, now);
    const data = await loadFacts(workspaceId, window.from, window.to);
    const month = computeOverview(
      data.facts,
      { from: monthStartIso(now), to: window.to },
      data.linked,
    );
    // Drill-downs go to Insights, which lists a figure's rows with the same
    // classification (including its "Fees" and "Cash out" groups, which are
    // not categories in the Transactions list).
    const monthQuery: InsightsQuery = {
      preset: "custom",
      fromKey: kigaliDateKey(monthStartIso(now)),
      toKey: kigaliDateKey(now.toISOString()),
      sourceIds: [],
    };
    return {
      state: "ok",
      spending: month.currencies.map((c) => {
        const { negative, slices } = spendingSlices(c.byCategory);
        return {
          currency: c.currency,
          totalText: formatMoney(c.moneyOutMinor, c.currency),
          negative,
          rows: slices.map((s) => ({
            label: s.label,
            amountText: formatMoney(s.amountMinor, c.currency),
            share: s.share,
            href: (() => {
              const found = c.byCategory.find((r) => r.category === s.category);
              return found
                ? drilldownHref(monthQuery, found.drilldown)
                : `/insights?${insightsQueryString(monthQuery)}`;
            })(),
          })),
        };
      }).filter((b) => b.rows.length > 0),
      trend: trendBlocks(data, window),
    };
  } catch (e) {
    console.error("getHomeCashFlow failed:", e instanceof Error ? e.message : "unknown");
    return { state: "error" };
  }
}

/**
 * One wallet's money in and out this month (settled, own transfers excluded).
 * null = the Insights flag is off for this Space.
 */
export async function getWalletMonth(
  accountId: string,
  currency: string,
  now = new Date(),
): Promise<null | { state: "error" } | { state: "ok"; inText: string; outText: string }> {
  const workspaceId = await enabledWorkspace();
  if (!workspaceId) return null;
  try {
    const scope = { from: monthStartIso(now), to: now.toISOString(), accountIds: [accountId] };
    const data = await loadFacts(workspaceId, scope.from, scope.to);
    const block = computeOverview(data.facts, scope, data.linked).currencies
      .find((c) => c.currency === currency);
    return {
      state: "ok",
      inText: formatMoney(block?.moneyInMinor ?? 0n, currency),
      outText: formatMoney(block?.moneyOutMinor ?? 0n, currency),
    };
  } catch (e) {
    console.error("getWalletMonth failed:", e instanceof Error ? e.message : "unknown");
    return { state: "error" };
  }
}

export async function getCashFlow(window: TrendWindow): Promise<CashFlowResult> {
  const workspaceId = await enabledWorkspace();
  if (!workspaceId) return { state: "off" };
  try {
    return { state: "ok", blocks: trendBlocks(await loadFacts(workspaceId, window.from, window.to), window) };
  } catch (e) {
    const tooLarge = e instanceof Error && e.message === "range_too_large";
    console.error("getCashFlow failed:", e instanceof Error ? e.message : "unknown");
    return {
      state: "error",
      message: tooLarge
        ? "That range has too many transactions to total. Choose a shorter one."
        : "We couldn't load your cash flow. Try again.",
    };
  }
}

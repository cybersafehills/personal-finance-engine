import "server-only";

import { workspaceHasFeature } from "../entitlements/gate";
import type { ForecastHorizon } from "../intelligence/forecast-api";
import { loadCashFlowForecast } from "../intelligence/forecast-data";
import { isIntelligenceEnabled } from "../intelligence/insights";
import { supabaseSession } from "../supabase-session-server";
import { loadWallets, type WalletRow } from "../wallets/wallets-data";
import { type BoundaryBalance, buildBusinessCashFlow, type BusinessCashFlow } from "./business-cash-flow";
import { previousScope } from "./insights-api";
import { fetchInsightFacts } from "./insights-data";
import { computeOverview, type InsightScope } from "./insights-math";
import { combineForecasts, type CombinedForecast, combineWallets, type WalletsCurrency } from "./wallets-overview";

// Loads the two paid views (all wallets together, Business cash flow) for the web pages and the
// app's routes alike. Everything is read as the signed-in person, so RLS decides what counts: a
// wallet someone has not shared is neither shown nor summed. Callers check the flag and the plan.

type Session = Awaited<ReturnType<typeof supabaseSession>>;
export type Period = { from: string; to: string };

/** Stops at now, so "this month so far" is compared with an equally long stretch before it. */
function untilNow({ from, to }: Period, now: Date): InsightScope {
  const end = now.toISOString();
  return { from, to: to > end && from < end ? end : to };
}

async function loadActivity(workspaceId: string, period: Period, now: Date) {
  const scope = untilNow(period, now);
  const before = previousScope(scope);
  const client = await supabaseSession();
  const [{ facts, linked, truncated }, wallets] = await Promise.all([
    fetchInsightFacts(workspaceId, before.from, scope.to),
    loadWallets(client, workspaceId, now),
  ]);
  if (truncated) return null;
  return {
    client,
    facts,
    linked,
    wallets,
    scope,
    current: computeOverview(facts, scope, linked),
    previous: computeOverview(facts, before, linked),
  };
}

export type WalletsView = {
  period: Period;
  currencies: WalletsCurrency[];
  forecast: CombinedForecast | null;
  computedAt: string;
};

/** Null when the period has too many transactions to total reliably. */
export async function loadWalletsView(
  workspaceId: string,
  period: Period,
  days: ForecastHorizon = 30,
): Promise<WalletsView | null> {
  const now = new Date();
  const [activity, forecast] = await Promise.all([
    loadActivity(workspaceId, period, now),
    loadCombinedForecast(workspaceId, days, now),
  ]);
  if (!activity) return null;
  return {
    period: { from: activity.scope.from, to: activity.scope.to },
    currencies: combineWallets(activity.wallets, activity.current, activity.previous),
    forecast,
    computedAt: now.toISOString(),
  };
}

async function loadCombinedForecast(workspaceId: string, days: ForecastHorizon, now: Date) {
  if (!isIntelligenceEnabled(workspaceId) || !await workspaceHasFeature(workspaceId, "cash_flow_forecast")) return null;
  try {
    return combineForecasts(await loadCashFlowForecast(workspaceId, { days, now }));
  } catch (error) {
    // The look-ahead is an extra: the recorded figures still stand without it.
    console.error("Combined forecast unavailable:", error instanceof Error ? error.message : "unknown");
    return null;
  }
}

/** The last balance the provider reported for a wallet before an instant (as in statements). */
async function recordedBalanceBefore(client: Session, workspaceId: string, walletId: string, instant: string) {
  const { data, error } = await client.from("transactions").select("balance_after_rwf")
    .eq("workspace_id", workspaceId).eq("account_id", walletId)
    .eq("settlement_state", "settled").neq("dedupe_state", "merged")
    .not("balance_after_rwf", "is", null).lt("occurred_at", instant)
    .order("occurred_at", { ascending: false }).order("created_at", { ascending: false })
    .limit(1).maybeSingle();
  if (error) throw new Error("Recorded balances are unavailable.");
  return data ? BigInt(data.balance_after_rwf as number | string) : null;
}

async function loadBoundaries(client: Session, workspaceId: string, wallets: WalletRow[], scope: InsightScope): Promise<BoundaryBalance[]> {
  // A wallet whose balance the viewer may not see has none here either, so it is never read.
  const readable = wallets.filter((w) => w.currency === "RWF" && w.balance.amountMinor !== null);
  return Promise.all(readable.map(async (w) => {
    const [openingMinor, closingMinor] = await Promise.all([
      recordedBalanceBefore(client, workspaceId, w.id, scope.from),
      recordedBalanceBefore(client, workspaceId, w.id, scope.to),
    ]);
    return { walletId: w.id, openingMinor, closingMinor };
  }));
}

export type BusinessView = { period: Period; blocks: BusinessCashFlow[]; computedAt: string };

/** Null when the period has too many transactions to total reliably. */
export async function loadBusinessView(workspaceId: string, period: Period): Promise<BusinessView | null> {
  const now = new Date();
  const activity = await loadActivity(workspaceId, period, now);
  if (!activity) return null;
  const { client, scope, ...rest } = activity;
  const boundaries = await loadBoundaries(client, workspaceId, rest.wallets, scope);
  return {
    period: { from: scope.from, to: scope.to },
    blocks: buildBusinessCashFlow({ ...rest, boundaries }),
    computedAt: now.toISOString(),
  };
}

/** Business cash flow belongs to an organisation's Space; personal and household Spaces have none. */
export async function isOrganisationSpace(workspaceId: string): Promise<boolean> {
  const client = await supabaseSession();
  const { data, error } = await client.from("workspaces").select("kind").eq("id", workspaceId).maybeSingle();
  if (error) throw new Error("Space is unavailable.");
  return data?.kind === "organization";
}

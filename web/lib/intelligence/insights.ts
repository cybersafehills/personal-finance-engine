import "server-only";

import { cache } from "react";
import { getActiveWorkspaceId } from "../queries";
import { workspaceHasFeature } from "../entitlements/gate";
import { buildWalletForecast } from "./wallet-forecast";
import { loadCashFlowForecast, loadDeclaredRecurring, loadForecastHistory, FORECAST_HISTORY_MONTHS } from "./forecast-data";
import type { WalletForecastEntry } from "./forecast-api";
import { supabaseSession } from "../supabase-session-server";
import { kigaliDateKey } from "../kigali-time";
import { lastNCompleteMonthKeys } from "../budget-math";
import type { RecurringPattern } from "../recurring-payments";
import type { CashFlowForecast } from "./cash-flow-forecast";
import { spendingBaseline, type SpendingBaseline } from "./spending-baseline";
import {
  type AmountAnomaly,
  DEFAULT_ANOMALY_OPTIONS,
  detectAmountAnomalies,
} from "./anomaly";

// Release 6 (Intelligence) - the deterministic-first insight assembler
// (ADR 0014). Everything here is computed from the user's own RLS-scoped
// ledger; nothing is invented. Each insight carries a `basis` for
// "Why am I seeing this?".
//
//   INTELLIGENCE_ENABLED    - master switch for the Home dashboard's
//                             cash-flow forecast + spending-baseline
//                             surface.
//   INTELLIGENCE_ALLOWLIST  - optional comma-separated workspace-id
//                             allowlist for a staged rollout; when unset
//                             the master switch enables it everywhere.
//
// Mirrors isBusinessSurfacesEnabled() in lib/experience-mode/gate.ts.
// This only decides what is shown - it is never an authorization check.

export function isIntelligenceEnabled(
  workspaceId?: string | null,
): boolean {
  if (process.env.INTELLIGENCE_ENABLED !== "true") return false;
  const raw = process.env.INTELLIGENCE_ALLOWLIST?.trim();
  if (!raw) return true;
  if (!workspaceId) return false;
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(workspaceId);
}

export type IntelligenceInsights = {
  enabled: boolean;
  /** The default wallet's forecast (what Home and the glimpse use). */
  forecast: CashFlowForecast | null;
  /** One per usable wallet, default first. */
  walletForecasts: WalletForecastEntry[];
  recurring: RecurringPattern[];
  baseline: SpendingBaseline | null;
  anomalies: AmountAnomaly[];
};

const ANOMALY_RECENCY_DAYS = 30;

/**
 * React `cache()`-wrapped so app/layout.tsx (for the glimpse banner) and
 * app/page.tsx (for the Home card) share one computation per request.
 */
export const getIntelligenceInsights: () => Promise<IntelligenceInsights> =
  cache(
    _getIntelligenceInsights,
  );

async function _getIntelligenceInsights(): Promise<IntelligenceInsights> {
  const workspaceId = await getActiveWorkspaceId();

  const enabled = !!workspaceId && isIntelligenceEnabled(workspaceId);
  const empty = { enabled, forecast: null, walletForecasts: [], recurring: [], baseline: null, anomalies: [] };
  if (!enabled || !workspaceId) return empty;

  const now = new Date();
  const nowIso = now.toISOString();
  const todayKey = kigaliDateKey(nowIso);
  const completeMonths = lastNCompleteMonthKeys(todayKey.slice(0, 7), FORECAST_HISTORY_MONTHS);
  const session = supabaseSession();
  const history = session.then((client) => loadForecastHistory(client, workspaceId, now));
  // Declared recurring payments are not listed again as guessed ones (best-effort).
  const declared = session.then((client) => loadDeclaredRecurring(client, workspaceId)).catch(() => []);
  const [transactions, walletForecasts, declaredRows] = await Promise.all([
    history,
    loadCashFlowForecast(workspaceId, { now, history }),
    declared,
  ]).catch((error: unknown) => {
    console.error("Cash-flow insights unavailable:", error instanceof Error ? error.message : "unknown");
    return [null, [], []] as const;
  });
  if (!transactions) return empty;

  const settledOut = transactions.filter((t) => t.direction === "out" && t.counterpartyName !== null);
  const recurring = buildWalletForecast({
    balanceMinor: null, currency: "RWF", txns: transactions, dueBills: [], declared: declaredRows,
    nowMs: now.getTime(), truncated: false, historyMonths: FORECAST_HISTORY_MONTHS,
  }).recurring;
  const forecast = (walletForecasts.find((f) => f.isDefault) ?? walletForecasts[0])?.forecast ?? null;

  const baseline = spendingBaseline(transactions, { completeMonths, todayKey });

  // --- high-confidence amount anomalies -------------------------------
  const anomalies = detectAmountAnomalies(
    settledOut.map((t) => ({
      counterpartyKey: t.counterpartyName!.trim().toLowerCase(),
      category: t.category,
      amountMinor: t.amountMinor,
      occurredAt: t.occurredAt,
    })),
    {
      ...DEFAULT_ANOMALY_OPTIONS,
      since: new Date(
        now.getTime() - ANOMALY_RECENCY_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString(),
    },
  );

  // Plan-gated parts (FEATURE_GATING_ENABLED; a no-op until that switch is on). Only what is
  // SHOWN is withheld - the ledger underneath is untouched.
  const [canForecast, canTrends] = await Promise.all([
    workspaceHasFeature(workspaceId, "cash_flow_forecast"),
    workspaceHasFeature(workspaceId, "trend_insights"),
  ]);

  return {
    enabled,
    forecast: canForecast ? forecast : null,
    walletForecasts: canForecast ? walletForecasts : [],
    recurring,
    baseline: canTrends ? baseline : null,
    anomalies: canTrends ? anomalies : [],
  };
}

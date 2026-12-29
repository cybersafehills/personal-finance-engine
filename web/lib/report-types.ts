// Shared, JSON-safe report data shapes - deliberately factored out of
// report-generation.ts (which needs "server-only" + @supabase/supabase-js
// and is therefore not resolvable by `deno test`'s own type-checker) so
// pure consumers of these shapes - the Reports UI, the email renderer,
// and their deno-testable helper modules (report-alert-messages.ts) -
// can reference them without pulling service-role/database code into
// their own type-check/test graph. Only type-level imports from
// budget-math.ts/report-math.ts, both already zero-import themselves, so
// this file stays fully deno-testable-graph-safe even though nothing here
// needs its own tests (no runtime logic, types only).
//
// report-generation.ts is still the ONLY place values of these types are
// ever constructed (bigint -> number conversion happens there, see its
// own comment) - this file only declares the shape.

import type { AllocationStatus, AllocationType } from "./budget-math.ts";
import type {
  CategoryTotal,
  FinancialSnapshot,
  Forecast,
  ReportAlert,
  TrendComparison,
} from "./report-math.ts";

export type AllocationActualJson = {
  allocationType: AllocationType;
  targetMinor: number;
  actualMinor: number;
  remainingMinor: number;
  percentConsumed: number | null;
  projectedMinor: number | null;
  status: AllocationStatus;
};

export type BudgetAlertJson =
  | {
    id: string;
    kind: "allocation_watch" | "allocation_at_risk";
    severity: "info" | "warning";
    allocationType: AllocationType;
    percentConsumed: number;
    paceOnly?: boolean;
  }
  | {
    id: string;
    kind: "allocation_exceeded";
    severity: "critical";
    allocationType: AllocationType;
    actualMinor: number;
    targetMinor: number;
  }
  | {
    id: string;
    kind: "unmapped_spending" | "uncategorized_spending";
    severity: "warning";
    count: number;
    totalMinor: number;
  }
  | {
    id: string;
    kind: "income_below_budget";
    severity: "warning";
    budgetedMinor: number;
    actualMinor: number;
    shortfallPercent: number;
  };

export type BudgetSection = {
  budgetId: string;
  periodStart: string;
  periodEnd: string;
  overallStatus: AllocationStatus;
  allocations: AllocationActualJson[];
  alerts: BudgetAlertJson[];
} | { overallStatus: "no_active_budget" };

// AI enrichment (Phase I) is deliberately NOT a field on ReportPayload -
// it is persisted in its own report_runs.ai_payload column, separate
// from report_payload, so an AI failure/timeout/invalid response can
// never block or mutate the deterministic snapshot (master prompt §21).
// See AiCommentaryPayload below and lib/ai/*.
export type AiCommentaryPayload = {
  summary: string;
  observations: string[];
  provider: "anthropic" | "openai";
  model: string;
  generatedAt: string;
};

export type ReportPayload = {
  schemaVersion: number;
  dateKey: string;
  timezone: string;
  financialSnapshot: FinancialSnapshot;
  /** Recorded activity was added to the last balance known; absent on older reports. */
  closingBalanceEstimated?: boolean;
  categoryTotals: CategoryTotal[];
  trends: TrendComparison[];
  alerts: ReportAlert[];
  budget: BudgetSection;
  forecast: Forecast | null;
  /** Set only on household reports: what they were built from (report-access.ts). */
  sourceScope?: { transactionSourceIds: string[]; balanceSourceIds: string[] };
};

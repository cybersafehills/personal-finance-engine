// On-demand AI financial assessment (credits service `ai_assessment`): the pure part.
//
// Built on the daily-report commentary pipeline: the same sanitized facts
// (buildSanitizedReportFacts), the same prompt rules (buildCommentaryPrompt) and the same response
// validation (parseAndValidateCommentaryResponse), which rejects any amount the facts don't
// contain. What differs is the period: the last 30 days ending today in the person's timezone,
// compared with the 30 days before, instead of one day.
//
// No Next, Supabase or server-only imports, so `deno test` covers it. The server side
// (assessment-server.ts) checks access, reads the ledger, calls the model and charges credits.

import type { ReportPayload } from "../report-types.ts";
import {
  computeCategoryTotals,
  computeFinancialSnapshot,
  computeTrends,
  type ReportTransactionFact,
  type TrendComparison,
} from "../report-math.ts";
import { localMidnightUtc, shiftDateKey, zonedDateKey } from "../report-period.ts";
import { buildCommentaryPrompt, buildSanitizedReportFacts, type SanitizedReportFacts } from "./facts.ts";
import { parseAndValidateCommentaryResponse } from "./validate.ts";

export const ASSESSMENT_DAYS = 30;

/** Shown wherever an assessment is offered or displayed. */
export const ASSESSMENT_DISCLAIMER =
  "Written by AI from the transactions recorded in this Space. It only repeats figures from your records and is not financial advice.";

// ---------------------------------------------------------------------------
// Request
// ---------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AssessmentRequest = { clientToken: string };

/** The only input a caller gives: a fresh UUID per attempt. The Space, user and period come from the server. */
export function parseAssessmentRequest(v: unknown): AssessmentRequest | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const token = (v as Record<string, unknown>).clientToken;
  if (typeof token !== "string" || !UUID.test(token)) return null;
  return { clientToken: token.toLowerCase() };
}

// ---------------------------------------------------------------------------
// Period
// ---------------------------------------------------------------------------

export type AssessmentPeriod = {
  timezone: string;
  /** First and last local calendar day covered (inclusive). */
  startKey: string;
  endKey: string;
  startUtc: Date;
  /** Exclusive: local midnight after endKey. */
  endUtc: Date;
  /** The 30 days before startKey, for the comparison. */
  priorStartUtc: Date;
};

/** The last 30 days ending today (today included) in `timezone`. */
export function assessmentPeriod(now: Date, timezone: string): AssessmentPeriod {
  const endKey = zonedDateKey(now, timezone);
  const startKey = shiftDateKey(endKey, -(ASSESSMENT_DAYS - 1));
  return {
    timezone,
    startKey,
    endKey,
    startUtc: localMidnightUtc(startKey, timezone),
    endUtc: localMidnightUtc(shiftDateKey(endKey, 1), timezone),
    priorStartUtc: localMidnightUtc(shiftDateKey(startKey, -ASSESSMENT_DAYS), timezone),
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** e.g. "19 Nov 2026 to 18 Dec 2026". */
export function periodLabel(startKey: string, endKey: string): string {
  return `${dayLabel(startKey)} to ${dayLabel(endKey)}`;
}

// ---------------------------------------------------------------------------
// Payload shaping
// ---------------------------------------------------------------------------

const TREND_LABEL: Record<TrendComparison["metric"], string> = {
  spend: "Spending vs. the previous 30 days",
  income: "Income vs. the previous 30 days",
  fees: "Fees vs. the previous 30 days",
  transaction_count: "Transaction count vs. the previous 30 days",
};

/**
 * The report payload the commentary facts are built from, for the 30-day window. Daily-only parts
 * are left out rather than misused: alerts (their thresholds are per day), the budget section (its
 * actuals assume a single day) and the month-end forecast.
 * `transactions` may span both windows; they are split on `period.startUtc`.
 */
export function buildAssessmentPayload(input: {
  period: AssessmentPeriod;
  transactions: ReportTransactionFact[];
  openingBalanceRwf: number | null;
  closingBalanceRwf: number | null;
}): ReportPayload {
  const { period } = input;
  const start = period.startUtc.getTime();
  const end = period.endUtc.getTime();
  const priorStart = period.priorStartUtc.getTime();
  const current: ReportTransactionFact[] = [];
  const prior: ReportTransactionFact[] = [];
  for (const t of input.transactions) {
    const at = Date.parse(t.occurredAt);
    if (at >= start && at < end) current.push(t);
    else if (at >= priorStart && at < start) prior.push(t);
  }

  const snapshot = computeFinancialSnapshot(current, input.openingBalanceRwf, input.closingBalanceRwf);
  // With no earlier activity there is nothing to compare with: no percentage, rather than "+100%".
  const before = prior.length > 0 ? computeFinancialSnapshot(prior, null, null) : null;
  const trends = computeTrends({
    todaySpentRwf: snapshot.moneySpentRwf,
    rolling7DayAvgSpentRwf: before?.moneySpentRwf ?? null,
    todayReceivedRwf: snapshot.moneyReceivedRwf,
    rolling7DayAvgReceivedRwf: before?.moneyReceivedRwf ?? null,
    todayFeesRwf: snapshot.feesRwf,
    rolling7DayAvgFeesRwf: before?.feesRwf ?? null,
    todayTransactionCount: snapshot.transactionCount,
    rolling7DayAvgTransactionCount: before?.transactionCount ?? null,
  }).map((t) => ({
    ...t,
    label: TREND_LABEL[t.metric],
    // Whole percents: a model that rounds "112.4" to "112" must not fail validation over it.
    changePercent: t.changePercent === null ? null : Math.round(t.changePercent),
  }));

  return {
    schemaVersion: 1,
    dateKey: period.endKey,
    timezone: period.timezone,
    financialSnapshot: snapshot,
    categoryTotals: computeCategoryTotals(current),
    trends,
    alerts: [],
    budget: { overallStatus: "no_active_budget" },
    forecast: null,
  };
}

export function assessmentFacts(payload: ReportPayload, period: AssessmentPeriod): SanitizedReportFacts {
  return buildSanitizedReportFacts(payload, periodLabel(period.startKey, period.endKey), []);
}

/** The commentary prompt with its rules unchanged, plus what period the data covers. */
export function assessmentPrompt(facts: SanitizedReportFacts): { system: string; user: string } {
  const base = buildCommentaryPrompt(facts);
  return {
    system: `${base.system}

This is an on-demand assessment of the last ${ASSESSMENT_DAYS} days ("dateLabel" in the DATA), not a single day. Each trend compares this period with the ${ASSESSMENT_DAYS} days before it. Describe what the figures show; do not tell the reader what to do with their money.`,
    user: base.user,
  };
}

// ---------------------------------------------------------------------------
// Stored shape
// ---------------------------------------------------------------------------

/** What ai_assessments.assessment holds: the validated text only, never raw model output. */
export type StoredAssessment = { headline: string; observations: string[] };

export type AssessmentRecord = {
  id: string;
  createdAt: string;
  periodStart: string;
  periodEnd: string;
  headline: string;
  observations: string[];
  provider: "anthropic" | "openai";
  model: string;
};

/** A stored row, read defensively. Null for anything malformed (never shown half-parsed). */
export function parseAssessmentRow(row: unknown): AssessmentRecord | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const a = r.assessment as Record<string, unknown> | null;
  if (
    typeof r.id !== "string" || typeof r.created_at !== "string" || typeof r.period_start !== "string" ||
    typeof r.period_end !== "string" || (r.provider !== "anthropic" && r.provider !== "openai") ||
    typeof r.model !== "string" || !a || typeof a !== "object" || typeof a.headline !== "string" ||
    !Array.isArray(a.observations) || !a.observations.every((o) => typeof o === "string")
  ) {
    return null;
  }
  return {
    id: r.id,
    createdAt: r.created_at,
    periodStart: r.period_start,
    periodEnd: r.period_end,
    headline: a.headline,
    observations: a.observations as string[],
    provider: r.provider,
    model: r.model,
  };
}

export const ASSESSMENT_COLUMNS = "id, created_at, period_start, period_end, assessment, provider, model";

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

export type AssessmentFailure =
  | "no_data"
  | "model_unavailable"
  | "invalid_response"
  | "store_failed"
  | "error";

export type AssessmentResult =
  | { ok: true; duplicate: boolean; assessment: AssessmentRecord }
  | { ok: false; reason: AssessmentFailure; message: string };

const FAILURE_MESSAGE: Record<AssessmentFailure, string> = {
  no_data: `There are no recorded transactions in the last ${ASSESSMENT_DAYS} days to assess. Nothing was charged.`,
  model_unavailable: "The assessment couldn't be written right now. Nothing was charged. Please try again later.",
  invalid_response: "The assessment didn't pass our checks, so it wasn't kept. Nothing was charged. Please try again.",
  store_failed: "The assessment couldn't be saved. Nothing was charged. Please try again.",
  error: "Something went wrong. Nothing was charged. Please try again.",
};

const fail = (reason: AssessmentFailure): AssessmentResult => ({ ok: false, reason, message: FAILURE_MESSAGE[reason] });

export type AssessmentInsert = {
  periodStart: string;
  periodEnd: string;
  assessment: StoredAssessment;
  provider: "anthropic" | "openai";
  model: string;
};

export type AssessmentDeps = {
  /** The row already stored for this (Space, client token), if any. */
  findExisting: () => Promise<AssessmentRecord | null>;
  /** Reads the ledger for the period. Only called when there is no stored row. */
  loadPayload: () => Promise<{ payload: ReportPayload; period: AssessmentPeriod }>;
  callModel: (prompt: { system: string; user: string }) => Promise<
    { rawText: string | null; provider: "anthropic" | "openai"; model: string }
  >;
  /** Inserts the validated row. "conflict" when the same client token was stored meanwhile. */
  store: (row: AssessmentInsert) => Promise<AssessmentRecord | "conflict" | null>;
  log?: (message: string) => void;
};

/**
 * One assessment request, never throwing (a throw would leave the caller to settle the credit
 * hold; every failure here is reported as a result instead):
 *   stored row for this token -> return it, no model call ("duplicate")
 *   no transactions in the period -> no model call, failed
 *   model -> same validation as the daily commentary -> store -> delivered
 * A missing key, a provider error, an empty or invalid answer, or a failed insert is a failure.
 */
export async function runAssessment(deps: AssessmentDeps): Promise<AssessmentResult> {
  const log = deps.log ?? ((m: string) => console.error(m));
  try {
    const existing = await deps.findExisting();
    if (existing) return { ok: true, duplicate: true, assessment: existing };

    const { payload, period } = await deps.loadPayload();
    if (payload.financialSnapshot.transactionCount === 0) return fail("no_data");

    const facts = assessmentFacts(payload, period);
    let response;
    try {
      response = await deps.callModel(assessmentPrompt(facts));
    } catch (e) {
      log(`AI assessment: provider request failed: ${e instanceof Error ? e.message : "unknown error"}`);
      return fail("model_unavailable");
    }
    if (!response.rawText) return fail("model_unavailable");

    const validated = parseAndValidateCommentaryResponse(response.rawText, JSON.stringify(facts));
    if (!validated) {
      log(`AI assessment: ${response.provider} response failed validation, discarding`);
      return fail("invalid_response");
    }

    const stored = await deps.store({
      periodStart: period.startKey,
      periodEnd: period.endKey,
      assessment: { headline: validated.summary, observations: validated.observations },
      provider: response.provider,
      model: response.model,
    });
    if (stored === "conflict") {
      const winner = await deps.findExisting();
      return winner ? { ok: true, duplicate: true, assessment: winner } : fail("store_failed");
    }
    if (!stored) return fail("store_failed");
    return { ok: true, duplicate: false, assessment: stored };
  } catch (e) {
    log(`AI assessment failed: ${e instanceof Error ? e.message : "unknown error"}`);
    return fail("error");
  }
}

/** For runWithCredits: only a newly validated and stored assessment is charged. */
export function assessmentOutcome(result: AssessmentResult): "delivered" | "duplicate" | "failed" {
  if (!result.ok) return "failed";
  return result.duplicate ? "duplicate" : "delivered";
}

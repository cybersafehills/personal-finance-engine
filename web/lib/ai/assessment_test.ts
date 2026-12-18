import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  type AssessmentDeps,
  type AssessmentRecord,
  assessmentOutcome,
  assessmentPeriod,
  buildAssessmentPayload,
  parseAssessmentRequest,
  parseAssessmentRow,
  periodLabel,
  runAssessment,
} from "./assessment.ts";
import { isAiAssessmentEnabled } from "./assessment-flag.ts";
import { chargeFor, type Rpc } from "../credits/run.ts";
import type { CreditQuote } from "../../shared/credits.ts";
import type { ReportTransactionFact } from "../report-math.ts";

const TZ = "Africa/Kigali";
const NOW = new Date("2026-12-18T10:00:00Z");
const PERIOD = assessmentPeriod(NOW, TZ);

function tx(id: string, at: string, direction: "in" | "out", amount: number, category: string | null = "Food"): ReportTransactionFact {
  return {
    id,
    direction,
    principalEffectRwf: direction === "in" ? amount : -amount,
    feeEffectRwf: 0,
    category,
    counterpartyName: "Shop",
    occurredAt: at,
  };
}

const TRANSACTIONS = [
  tx("a", "2026-12-10T08:00:00Z", "in", 250000, null),
  tx("b", "2026-12-11T08:00:00Z", "out", 45000),
  tx("c", "2026-11-01T08:00:00Z", "out", 30000), // previous 30 days
];

const RECORD: AssessmentRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  createdAt: "2026-12-18T10:00:00Z",
  periodStart: PERIOD.startKey,
  periodEnd: PERIOD.endKey,
  headline: "Stored headline",
  observations: [],
  provider: "anthropic",
  model: "m",
};

function deps(overrides: Partial<AssessmentDeps> & { rawText?: string | null } = {}) {
  const calls = { model: 0, load: 0, store: 0 };
  const stored: unknown[] = [];
  const d: AssessmentDeps = {
    findExisting: async () => null,
    loadPayload: async () => {
      calls.load++;
      return {
        period: PERIOD,
        payload: buildAssessmentPayload({ period: PERIOD, transactions: TRANSACTIONS, openingBalanceRwf: null, closingBalanceRwf: 500000 }),
      };
    },
    callModel: async () => {
      calls.model++;
      return { rawText: overrides.rawText === undefined ? VALID : overrides.rawText, provider: "anthropic", model: "test-model" };
    },
    store: async (row) => {
      calls.store++;
      stored.push(row);
      return { ...RECORD, id: "22222222-2222-4222-8222-222222222222", headline: row.assessment.headline, observations: row.assessment.observations };
    },
    log: () => {},
    ...overrides,
  };
  return { d, calls, stored };
}

const VALID = JSON.stringify({
  summary: "You received 250,000 RWF and spent 45,000 RWF over the period.",
  observations: ["Food was your largest spending category at 45,000 RWF."],
});

Deno.test("flag is on only for exactly 'true'", () => {
  assertEquals(isAiAssessmentEnabled({}), false);
  assertEquals(isAiAssessmentEnabled({ AI_ASSESSMENT_ENABLED: "TRUE" }), false);
  assertEquals(isAiAssessmentEnabled({ AI_ASSESSMENT_ENABLED: "true" }), true);
});

Deno.test("request needs a UUID client token and nothing else is taken", () => {
  assertEquals(parseAssessmentRequest({ clientToken: "nope" }), null);
  assertEquals(parseAssessmentRequest(null), null);
  assertEquals(parseAssessmentRequest([]), null);
  assertEquals(
    parseAssessmentRequest({ clientToken: "AAAAAAAA-1111-4111-8111-111111111111", workspaceId: "x" }),
    { clientToken: "aaaaaaaa-1111-4111-8111-111111111111" },
  );
});

Deno.test("period is the last 30 days ending today in the person's timezone", () => {
  assertEquals(PERIOD.endKey, "2026-12-18");
  assertEquals(PERIOD.startKey, "2026-11-19");
  assertEquals(PERIOD.startUtc.toISOString(), "2026-11-18T22:00:00.000Z");
  assertEquals(PERIOD.endUtc.toISOString(), "2026-12-18T22:00:00.000Z");
  assertEquals(PERIOD.priorStartUtc.toISOString(), "2026-10-19T22:00:00.000Z");
  assertEquals(periodLabel(PERIOD.startKey, PERIOD.endKey), "19 Nov 2026 to 18 Dec 2026");
});

Deno.test("payload counts only the period and compares with the previous 30 days", () => {
  const p = buildAssessmentPayload({ period: PERIOD, transactions: TRANSACTIONS, openingBalanceRwf: null, closingBalanceRwf: null });
  assertEquals(p.financialSnapshot.transactionCount, 2);
  assertEquals(p.financialSnapshot.moneySpentRwf, 45000);
  assertEquals(p.financialSnapshot.moneyReceivedRwf, 250000);
  const spend = p.trends.find((t) => t.metric === "spend")!;
  assertEquals(spend.label, "Spending vs. the previous 30 days");
  assertEquals(spend.comparisonValue, 30000);
  assertEquals(spend.changePercent, 50);
  assertEquals(p.alerts, []);
  assertEquals(p.budget, { overallStatus: "no_active_budget" });
  assertEquals(p.forecast, null);

  const alone = buildAssessmentPayload({ period: PERIOD, transactions: TRANSACTIONS.slice(0, 2), openingBalanceRwf: null, closingBalanceRwf: null });
  assert(alone.trends.every((t) => t.comparisonValue === null && t.changePercent === null));
});

Deno.test("duplicate: a stored row is returned without reading the ledger or calling the model", async () => {
  const { d, calls } = deps({ findExisting: async () => RECORD });
  const r = await runAssessment(d);
  assertEquals(r, { ok: true, duplicate: true, assessment: RECORD });
  assertEquals(calls, { model: 0, load: 0, store: 0 });
  assertEquals(assessmentOutcome(r), "duplicate");
});

Deno.test("valid model output is stored (validated text only) and delivered", async () => {
  const { d, calls, stored } = deps();
  const r = await runAssessment(d);
  assert(r.ok && !r.duplicate);
  assertEquals(r.assessment.headline, "You received 250,000 RWF and spent 45,000 RWF over the period.");
  assertEquals(calls.model, 1);
  assertEquals(stored, [{
    periodStart: "2026-11-19",
    periodEnd: "2026-12-18",
    assessment: {
      headline: "You received 250,000 RWF and spent 45,000 RWF over the period.",
      observations: ["Food was your largest spending category at 45,000 RWF."],
    },
    provider: "anthropic",
    model: "test-model",
  }]);
  assertEquals(assessmentOutcome(r), "delivered");
});

Deno.test("invented amount fails validation: failed, nothing stored", async () => {
  const { d, calls } = deps({ rawText: JSON.stringify({ summary: "You spent 999,999 RWF.", observations: [] }) });
  const r = await runAssessment(d);
  assertEquals(r.ok, false);
  assert(!r.ok && r.reason === "invalid_response");
  assertEquals(calls.store, 0);
  assertEquals(assessmentOutcome(r), "failed");
});

Deno.test("malformed, empty, missing-key and throwing providers all fail", async () => {
  for (const rawText of ["not json", "", null]) {
    const r = await runAssessment(deps({ rawText }).d);
    assertEquals(assessmentOutcome(r), "failed");
  }
  const thrown = await runAssessment(deps({ callModel: () => Promise.reject(new Error("timeout")) }).d);
  assert(!thrown.ok && thrown.reason === "model_unavailable");
});

Deno.test("no transactions in the period: failed without calling the model", async () => {
  const { d, calls } = deps({
    loadPayload: async () => ({
      period: PERIOD,
      payload: buildAssessmentPayload({ period: PERIOD, transactions: [TRANSACTIONS[2]], openingBalanceRwf: null, closingBalanceRwf: null }),
    }),
  });
  const r = await runAssessment(d);
  assert(!r.ok && r.reason === "no_data");
  assertEquals(calls.model, 0);
});

Deno.test("insert failure fails; a concurrent insert of the same token is a duplicate", async () => {
  assertEquals(assessmentOutcome(await runAssessment(deps({ store: async () => null }).d)), "failed");
  let lookups = 0;
  const r = await runAssessment(deps({
    findExisting: async () => (lookups++ === 0 ? null : RECORD),
    store: async () => "conflict",
  }).d);
  assertEquals(r, { ok: true, duplicate: true, assessment: RECORD });
});

Deno.test("a ledger read that throws is reported as a failure, never thrown", async () => {
  const r = await runAssessment(deps({ loadPayload: () => Promise.reject(new Error("db down")) }).d);
  assert(!r.ok && r.reason === "error");
});

Deno.test("stored rows are parsed defensively", () => {
  const row = {
    id: "x", created_at: "t", period_start: "2026-11-19", period_end: "2026-12-18",
    assessment: { headline: "h", observations: ["o"] }, provider: "openai", model: "m",
  };
  assertEquals(parseAssessmentRow(row)?.headline, "h");
  assertEquals(parseAssessmentRow({ ...row, provider: "other" }), null);
  assertEquals(parseAssessmentRow({ ...row, assessment: { headline: "h", observations: [1] } }), null);
});

// With chargeFor (lib/credits/run.ts): what the credit ledger sees for each outcome.
const QUOTE: CreditQuote = {
  service: "ai_assessment", label: "AI assessment", enabled: true, plan: "free", funding: "credits",
  creditCost: 20, balance: 100, allowanceIncluded: null, allowanceUsed: 0, periodResetsAt: "",
};

function fakeRpc(hold: Record<string, unknown> = { reservation_id: "r1", status: "reserved" }) {
  const calls: string[] = [];
  const rpc: Rpc = async (fn) => {
    calls.push(fn);
    return { data: fn === "credit_reserve" ? hold : null, error: null };
  };
  return { rpc, calls };
}

function charge(rpc: Rpc, d: AssessmentDeps) {
  return chargeFor(rpc, QUOTE, {
    workspaceId: "w", service: "ai_assessment", requestKey: "k", required: true,
    run: () => runAssessment(d), outcome: assessmentOutcome, log: () => {},
  });
}

Deno.test("credits: valid assessment is committed, invalid one is released", async () => {
  const ok = fakeRpc();
  await charge(ok.rpc, deps().d);
  assertEquals(ok.calls, ["credit_reserve", "credit_commit"]);

  const bad = fakeRpc();
  await charge(bad.rpc, deps({ rawText: "nonsense" }).d);
  assertEquals(bad.calls, ["credit_reserve", "credit_release"]);
});

Deno.test("credits: a repeat of a charged request is neither charged again nor regenerated", async () => {
  const { rpc, calls } = fakeRpc({ reservation_id: "r1", status: "committed", replayed: true });
  const { d, calls: work } = deps({ findExisting: async () => RECORD });
  const r = await charge(rpc, d);
  assertEquals(calls, ["credit_reserve"]);
  assertEquals(work.model, 0);
  assert("ok" in r && r.ok);
});

Deno.test("credits: off means refused, never run free", async () => {
  const { d, calls } = deps();
  const r = await chargeFor(fakeRpc().rpc, null, {
    workspaceId: "w", service: "ai_assessment", requestKey: "k", required: true,
    run: () => runAssessment(d), outcome: assessmentOutcome,
  });
  assertEquals(r, { ok: false, kind: "credits", message: "This isn't available yet." });
  assertEquals(calls.model, 0);
});

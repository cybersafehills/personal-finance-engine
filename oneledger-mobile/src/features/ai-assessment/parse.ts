import { failureForStatus, type BearerFailure } from "@/api/bearer";

// Response shapes of web/app/api/mobile/ai-assessments/route.ts:
//   GET  -> {ok, assessments: AssessmentRecord[], disclaimer}
//   POST {clientToken} -> {ok, result: {ok:true, duplicate, assessment} | {ok:false, message}, disclaimer}
// 404 "unavailable" while AI_ASSESSMENT_ENABLED is off. A household Space is refused inside
// `result` with a message, like any other finished refusal.

/** Used only until the server's own wording has arrived (it is the same sentence). */
export const FALLBACK_DISCLAIMER =
  "Written by AI from the transactions recorded in this Space. It only repeats figures from your records and is not financial advice.";

export type Assessment = {
  id: string;
  createdAt: string;
  periodStart: string;
  periodEnd: string;
  headline: string;
  observations: string[];
};

export type AssessmentsResult =
  | { ok: true; assessments: Assessment[]; disclaimer: string }
  | ({ ok: false } & BearerFailure);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string" && v.length > 0;

export function parseAssessment(raw: unknown): Assessment | null {
  if (!isRecord(raw) || !str(raw.id) || !str(raw.createdAt) || !str(raw.periodStart) || !str(raw.periodEnd)) return null;
  if (!str(raw.headline) || !Array.isArray(raw.observations) || !raw.observations.every((o) => typeof o === "string")) return null;
  return {
    id: raw.id,
    createdAt: raw.createdAt,
    periodStart: raw.periodStart,
    periodEnd: raw.periodEnd,
    headline: raw.headline,
    observations: (raw.observations as string[]).filter((o) => o.trim().length > 0),
  };
}

const disclaimerOf = (body: Record<string, unknown>) => (str(body.disclaimer) ? body.disclaimer : FALLBACK_DISCLAIMER);

export function parseAssessmentsResponse(status: number, body: unknown): AssessmentsResult {
  if (status === 200 && isRecord(body) && body.ok === true && Array.isArray(body.assessments)) {
    return {
      ok: true,
      assessments: body.assessments.map(parseAssessment).filter((a): a is Assessment => a !== null),
      disclaimer: disclaimerOf(body),
    };
  }
  if (status === 200) return { ok: false, reason: "error", message: "The assessments response wasn't understood." };
  return { ok: false, ...failureForStatus(status, "The AI assessment") };
}

/** Reads the `result` of a successful POST envelope. */
export function parseAssessmentCreateResult(body: Record<string, unknown>):
  | { ok: true; value: { assessment: Assessment; duplicate: boolean; disclaimer: string } }
  | { ok: false; message: string } {
  const r = body.result;
  if (isRecord(r) && r.ok === true) {
    const assessment = parseAssessment(r.assessment);
    if (assessment) return { ok: true, value: { assessment, duplicate: r.duplicate === true, disclaimer: disclaimerOf(body) } };
  }
  if (isRecord(r) && r.ok === false && str(r.message)) return { ok: false, message: r.message };
  return { ok: false, message: "The assessment couldn't be shown. Please try again." };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayMonth = (key: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  return m ? { y: m[1], text: `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]}` } : null;
};

/** "18 Nov – 17 Dec 2026" from the stored date keys; the raw keys when they aren't dates. */
export function assessmentPeriodLabel(a: Pick<Assessment, "periodStart" | "periodEnd">): string {
  const s = dayMonth(a.periodStart);
  const e = dayMonth(a.periodEnd);
  if (!s || !e) return `${a.periodStart} – ${a.periodEnd}`;
  return s.y === e.y ? `${s.text} – ${e.text} ${e.y}` : `${s.text} ${s.y} – ${e.text} ${e.y}`;
}

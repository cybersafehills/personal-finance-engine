import { failureForStatus, type BearerFailure } from "@/api/bearer";
import { getMessages } from "@/i18n";

import { shortMonth } from "../credits/words";

// Response shapes of web/app/api/mobile/ai-assessments/route.ts:
//   GET  -> {ok, assessments: AssessmentRecord[], disclaimer}
//   POST {clientToken} -> {ok, result: {ok:true, duplicate, assessment} | {ok:false, message}, disclaimer}
// 404 "unavailable" while AI_ASSESSMENT_ENABLED is off. A household Space is refused inside
// `result` with a message, like any other finished refusal.

/** The disclaimer, in the person's language (the server's is the same sentence in English). */
export const disclaimerText = (): string => getMessages().paid.ai.disclaimer;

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


export function parseAssessmentsResponse(status: number, body: unknown): AssessmentsResult {
  if (status === 200 && isRecord(body) && body.ok === true && Array.isArray(body.assessments)) {
    return {
      ok: true,
      assessments: body.assessments.map(parseAssessment).filter((a): a is Assessment => a !== null),
      disclaimer: disclaimerText(),
    };
  }
  if (status === 200) return { ok: false, reason: "error", message: getMessages().paid.ai.listNotUnderstood };
  return { ok: false, ...failureForStatus(status, "The AI assessment") };
}

/** Reads the `result` of a successful POST envelope. */
export function parseAssessmentCreateResult(body: Record<string, unknown>):
  | { ok: true; value: { assessment: Assessment; duplicate: boolean; disclaimer: string } }
  | { ok: false; message: string } {
  const r = body.result;
  if (isRecord(r) && r.ok === true) {
    const assessment = parseAssessment(r.assessment);
    if (assessment) return { ok: true, value: { assessment, duplicate: r.duplicate === true, disclaimer: disclaimerText() } };
  }
  if (isRecord(r) && r.ok === false && str(r.message)) return { ok: false, message: r.message };
  return { ok: false, message: getMessages().paid.ai.showFailed };
}

const dayMonth = (key: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  return m ? { y: m[1], text: `${Number(m[3])} ${shortMonth(Number(m[2])) ?? m[2]}` } : null;
};

/** "18 Nov – 17 Dec 2026" from the stored date keys; the raw keys when they aren't dates. */
export function assessmentPeriodLabel(a: Pick<Assessment, "periodStart" | "periodEnd">): string {
  const s = dayMonth(a.periodStart);
  const e = dayMonth(a.periodEnd);
  if (!s || !e) return `${a.periodStart} – ${a.periodEnd}`;
  return s.y === e.y ? `${s.text} – ${e.text} ${e.y}` : `${s.text} ${s.y} – ${e.text} ${e.y}`;
}

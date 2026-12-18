import { failureForStatus, type BearerFailure } from "@/api/bearer";

// Response shapes of the web's lender summary routes (web/app/api/mobile/lender-summaries/**):
//   GET  /api/mobile/lender-summaries              -> {ok, summaries: [{id, months, periodStart, periodEnd, createdAt}]}
//   POST /api/mobile/lender-summaries              -> {ok, result: {ok:true, id, deduped} | {ok:false, kind, message}}
//   GET  /api/mobile/lender-summaries/:id/document -> {ok, download: {filename, format, contentType, base64} | null, reason?}
// 404 "unavailable" while LENDER_SUMMARY_ENABLED is off.

export const LENDER_MONTHS = [3, 6, 12] as const;
export type LenderMonths = (typeof LENDER_MONTHS)[number];

export type LenderSummary = {
  id: string;
  months: number;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
};

export type LenderSummariesResult =
  | { ok: true; summaries: LenderSummary[] }
  | ({ ok: false } & BearerFailure);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown): v is string => typeof v === "string" && v.length > 0;

function parseSummary(raw: unknown): LenderSummary | null {
  if (!isRecord(raw) || !str(raw.id) || !str(raw.createdAt)) return null;
  if (typeof raw.months !== "number" || !Number.isInteger(raw.months) || raw.months <= 0) return null;
  if (typeof raw.periodStart !== "string" || !DATE_KEY.test(raw.periodStart)) return null;
  if (typeof raw.periodEnd !== "string" || !DATE_KEY.test(raw.periodEnd)) return null;
  return { id: raw.id, months: raw.months, periodStart: raw.periodStart, periodEnd: raw.periodEnd, createdAt: raw.createdAt };
}

export function parseLenderSummariesResponse(status: number, body: unknown): LenderSummariesResult {
  if (status === 200 && isRecord(body) && body.ok === true && Array.isArray(body.summaries)) {
    return { ok: true, summaries: body.summaries.map(parseSummary).filter((s): s is LenderSummary => s !== null) };
  }
  if (status === 200) return { ok: false, reason: "error", message: "The lender summaries response wasn't understood." };
  return { ok: false, ...failureForStatus(status, "The lender summary") };
}

/** Reads the `result` of a successful POST envelope. */
export function parseLenderCreateResult(body: Record<string, unknown>):
  | { ok: true; value: { id: string; deduped: boolean } }
  | { ok: false; message: string } {
  const r = body.result;
  if (isRecord(r) && r.ok === true && str(r.id)) return { ok: true, value: { id: r.id, deduped: r.deduped === true } };
  if (isRecord(r) && r.ok === false) {
    return { ok: false, message: str(r.message) ? r.message : "The summary couldn't be created. Please try again." };
  }
  return { ok: false, message: "The summary couldn't be created. Please try again." };
}

export type LenderDocumentResult =
  | { ok: true; filename: string; base64: string }
  | { ok: false; message: string };

const DOCUMENT_MESSAGES = {
  unavailable: "Lender summaries aren't available yet.",
  not_found: "That summary couldn't be found.",
  failed: "Couldn't prepare the PDF. Try again.",
} as const;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
/** The server renders a few kilobytes; anything far larger is refused rather than written to disk. */
const MAX_BASE64_LENGTH = 15_000_000;

/** A plain `.pdf` basename: no folders, no odd characters, never empty. */
export function safePdfFilename(name: unknown): string {
  const base = typeof name === "string" ? name.split(/[\\/]/).pop() ?? "" : "";
  const cleaned = base.replace(/\.pdf$/i, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+/, "").slice(0, 100);
  return `${cleaned || "OneLedger-Lender-Summary"}.pdf`;
}

export function parseLenderDocumentResponse(status: number, body: unknown): LenderDocumentResult {
  if (status === 200 && isRecord(body) && body.ok === true) {
    const d = body.download;
    if (
      isRecord(d) && d.format === "pdf" && d.contentType === "application/pdf" && typeof d.base64 === "string" &&
      d.base64.length > 0 && d.base64.length % 4 === 0 && d.base64.length <= MAX_BASE64_LENGTH && BASE64.test(d.base64)
    ) {
      return { ok: true, filename: safePdfFilename(d.filename), base64: d.base64 };
    }
    const reason = body.reason;
    if (reason === "unavailable" || reason === "not_found") return { ok: false, message: DOCUMENT_MESSAGES[reason] };
    return { ok: false, message: DOCUMENT_MESSAGES.failed };
  }
  return { ok: false, message: failureForStatus(status, "That summary").message };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function monthYear(dateKey: string): string {
  const [y, m] = dateKey.split("-");
  return `${MONTHS[Number(m) - 1] ?? m} ${y}`;
}

/** "Jun 2026 – Nov 2026 · 6 months" from the stored date keys (no time zone maths). */
export function lenderPeriodLabel(s: Pick<LenderSummary, "months" | "periodStart" | "periodEnd">): string {
  const start = monthYear(s.periodStart);
  const end = monthYear(s.periodEnd);
  const range = start === end ? start : `${start} – ${end}`;
  return `${range} · ${s.months} ${s.months === 1 ? "month" : "months"}`;
}

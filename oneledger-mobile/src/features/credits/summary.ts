import { failureForStatus } from "@/api/bearer";

import { getMessages } from "@/i18n";

import { CREDIT_ORIGINS, type CreditOrigin } from "../../../../web/shared/credits";
import type { QuoteResult } from "./quote";
import { creditAmount, entryName, originName, quoteLine, serviceName } from "./words";

// GET /api/mobile/credits answers {ok, summary, expiring}: the person's balance, balance by origin,
// credits that will expire, prices and the latest ledger entries (web/lib/credits/server.ts
// getMyCreditSummary, already camelCase). Everything is read field by field; an unreadable answer
// is "can't be shown", never a zero balance.

export type CreditActivity = {
  id: number;
  createdAt: string;
  entryType: string;
  amount: number;
  origin: string | null;
  service: string | null;
  byStaff: boolean;
  note: string | null;
};

export type CreditSummary = {
  enabled: boolean;
  balance: number;
  /** Purchased credits: never expire. */
  purchased: number;
  /** Everything else, by origin (rewards, plan, OneLedger). */
  byOrigin: { origin: CreditOrigin; label: string; credits: number }[];
  expiring: { origin: string; label: string; credits: number; expiresAt: string }[];
  services: { service: string; label: string; creditCost: number | null; enabled: boolean }[];
  activity: CreditActivity[];
};

export type CreditSummaryResult =
  | { ok: true; summary: CreditSummary }
  | { ok: false; message: string; reason: "unavailable" | "failed" };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const text = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

// Labels are read in the current language; screens name things again at render (words.ts).
const originLabel = originName;

export function parseCreditSummary(raw: unknown, expiringRaw: unknown): CreditSummary | null {
  if (!isRecord(raw) || !count(raw.balance) || typeof raw.enabled !== "boolean") return null;
  const by = isRecord(raw.byOrigin) ? raw.byOrigin : {};
  const amountOf = (o: string) => (count(by[o]) && (by[o] as number) > 0 ? (by[o] as number) : 0);
  const services = (Array.isArray(raw.services) ? raw.services : []).flatMap((s) => {
    if (!isRecord(s) || !text(s.service)) return [];
    return [{
      service: s.service as string,
      label: serviceName(s.service as string, text(s.label) ?? (s.service as string)),
      creditCost: count(s.creditCost) ? s.creditCost : null,
      enabled: s.enabled === true,
    }];
  });
  const activity = (Array.isArray(raw.activity) ? raw.activity : []).flatMap((a): CreditActivity[] => {
    if (!isRecord(a) || !count(a.id) || !count(a.amount) || !text(a.createdAt) || !text(a.entryType)) return [];
    return [{
      id: a.id, amount: a.amount, createdAt: a.createdAt as string, entryType: a.entryType as string,
      origin: text(a.origin), service: text(a.service), byStaff: text(a.byStaff) !== null, note: text(a.note),
    }];
  });
  const expiring = (Array.isArray(expiringRaw) ? expiringRaw : []).flatMap((e) => {
    if (!isRecord(e) || !text(e.origin) || !count(e.credits) || !text(e.expiresAt)) return [];
    if (e.origin === "purchased") return [];
    return [{ origin: e.origin as string, label: originLabel(e.origin as string), credits: e.credits as number, expiresAt: e.expiresAt as string }];
  });
  return {
    enabled: raw.enabled,
    balance: raw.balance,
    purchased: amountOf("purchased"),
    byOrigin: CREDIT_ORIGINS.filter((o) => o !== "purchased" && amountOf(o) > 0)
      .map((o) => ({ origin: o, label: originName(o), credits: amountOf(o) })),
    expiring,
    services,
    activity,
  };
}

export function parseCreditSummaryResponse(status: number, body: unknown): CreditSummaryResult {
  if (status === 200 && isRecord(body) && body.ok === true) {
    const summary = parseCreditSummary(body.summary, body.expiring);
    return summary ? { ok: true, summary } : { ok: false, message: getMessages().paid.credits.cantShowLater, reason: "failed" };
  }
  if (status === 404) return { ok: false, message: getMessages().paid.credits.unavailable, reason: "unavailable" };
  return { ok: false, message: failureForStatus(status, "Your credits", body).message, reason: "failed" };
}

/** A plain line for one ledger entry, e.g. "Charged for Standard PDF statement" or "Added · Earned rewards". */
export function activityLabel(a: CreditActivity, services: CreditSummary["services"]): string {
  const w = getMessages().paid.credits;
  const base = entryName(a.entryType);
  const service = a.service ? serviceName(a.service, services.find((s) => s.service === a.service)?.label ?? w.someService) : null;
  let line = service ? `${base} ${service}` : base;
  if (!service && a.origin && (a.entryType === "grant" || a.entryType === "expire")) line += ` · ${originLabel(a.origin)}`;
  if (a.byStaff && a.entryType !== "adjust") line += ` · ${w.byOneLedger}`;
  return line;
}

/** "+10" for credits added, "-5" for credits used. */
export const signedAmount = (n: number): string => (n > 0 ? `+${n}` : String(n));

/**
 * The cost line and block rule for a PDF statement, the web's GenerateStatementFlow rule: show the
 * price only when credits are on for statements; block Generate only when they are on and the
 * person can't pay. No quote (credits off), an error or an older server never blocks a statement,
 * because statements still run free while credits are off.
 */
export function statementCost(result: QuoteResult | null): { line: string | null; blocked: boolean } {
  if (!result || !result.ok || !result.quote || !result.quote.enabled || result.quote.service !== "pdf_statement") {
    return { line: null, blocked: false };
  }
  const q = result.quote;
  return { line: quoteLine(q), blocked: q.funding === "insufficient" || q.funding === "unavailable" };
}

/** "5 credits" / "5\u00a0crédits". */
export const plural = creditAmount;

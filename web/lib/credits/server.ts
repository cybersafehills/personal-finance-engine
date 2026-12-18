import "server-only";

import { supabaseSession } from "../supabase-session-server";
import { type CreditQuote, type CreditService, creditErrorMessage, parseQuote } from "../../shared/credits.ts";

// Server side of OneLedger Credits. Two switches, both off by default:
//   CREDITS_ENABLED (env)          - whether web calls the credit functions at all.
//   credit_controls.enabled (db)   - whether the database will hold or charge anything.
// While either is off, every premium service behaves exactly as before this change: it runs and
// nothing is charged. Charges are always made by the database under the signed-in user's own
// session, so a request can never charge or credit anyone else.

export function isCreditsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.CREDITS_ENABLED === "true";
}

export async function getCreditQuote(workspaceId: string, service: CreditService): Promise<CreditQuote | null> {
  if (!isCreditsEnabled()) return null;
  const session = await supabaseSession();
  const { data, error } = await session.rpc("credit_quote", { p_workspace: workspaceId, p_service: service });
  if (error) return null;
  return parseQuote(data);
}

export type Charged<T> = T | { ok: false; kind: "credits"; message: string };

/**
 * Runs a premium service and charges for it only if it was delivered.
 *   reserve (held, idempotent on `requestKey`) -> run -> commit when `delivered(result)`, else release.
 * A thrown error also releases the hold. A retried request with the same key reuses the same hold,
 * so it is never charged twice. With credits off it just runs.
 */
export async function runWithCredits<T>(opts: {
  workspaceId: string;
  service: CreditService;
  requestKey: string;
  run: () => Promise<T>;
  delivered: (result: T) => boolean;
}): Promise<Charged<T>> {
  if (!isCreditsEnabled()) return opts.run();
  const session = await supabaseSession();
  const quote = await getCreditQuote(opts.workspaceId, opts.service);
  // The database switch is off (or the service is not offered): today's behaviour, no charge.
  if (!quote || !quote.enabled) return opts.run();

  const key = `${opts.service}:${opts.requestKey}`;
  const { data: hold, error } = await session.rpc("credit_reserve", {
    p_workspace: opts.workspaceId,
    p_service: opts.service,
    p_idempotency_key: key,
  });
  if (error || !hold) return { ok: false, kind: "credits", message: creditErrorMessage(error?.message) };
  const reservationId = (hold as { reservation_id?: string }).reservation_id;
  if (!reservationId) return { ok: false, kind: "credits", message: creditErrorMessage(null) };

  let result: T;
  try {
    result = await opts.run();
  } catch (e) {
    await session.rpc("credit_release", { p_reservation: reservationId, p_reason: "service_error" });
    throw e;
  }
  if (opts.delivered(result)) {
    await session.rpc("credit_commit", { p_reservation: reservationId });
  } else {
    await session.rpc("credit_release", { p_reservation: reservationId, p_reason: "not_delivered" });
  }
  return result;
}

export type CreditSummary = {
  enabled: boolean;
  balance: number;
  byOrigin: Record<string, number>;
  nextExpiry: { credits: number; expiresAt: string } | null;
  services: { service: string; label: string; creditCost: number | null; enabled: boolean }[];
  activity: { id: number; createdAt: string; entryType: string; amount: number; origin: string | null; service: string | null; byStaff: string | null; note: string | null }[];
};

export async function getMyCreditSummary(): Promise<CreditSummary | null> {
  if (!isCreditsEnabled()) return null;
  const session = await supabaseSession();
  const { data, error } = await session.rpc("my_credit_summary");
  if (error || !data) return null;
  const d = data as Record<string, unknown>;
  const exp = d.next_expiry as { credits?: number; expires_at?: string } | null;
  return {
    enabled: d.enabled === true,
    balance: Number(d.balance ?? 0),
    byOrigin: (d.by_origin as Record<string, number>) ?? {},
    nextExpiry: exp && exp.expires_at ? { credits: Number(exp.credits ?? 0), expiresAt: exp.expires_at } : null,
    services: ((d.services as Record<string, unknown>[]) ?? []).map((s) => ({
      service: String(s.service), label: String(s.label), creditCost: typeof s.credit_cost === "number" ? s.credit_cost : null, enabled: s.enabled === true,
    })),
    activity: ((d.activity as Record<string, unknown>[]) ?? []).map((a) => ({
      id: Number(a.id), createdAt: String(a.created_at), entryType: String(a.entry_type), amount: Number(a.amount),
      origin: (a.origin as string | null) ?? null, service: (a.service as string | null) ?? null,
      byStaff: (a.by_staff as string | null) ?? null, note: (a.note as string | null) ?? null,
    })),
  };
}

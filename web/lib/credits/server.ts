import "server-only";

import { supabaseServer } from "../supabase-server";
import { supabaseSession } from "../supabase-session-server";
import { type CreditQuote, type CreditService, type ExpiringCredits, groupExpiring, parseQuote } from "../../shared/credits.ts";
import { type Charged, type Outcome, type Rpc, NOT_AVAILABLE, chargeFor, settleOnServer } from "./run.ts";

// Server side of OneLedger Credits. Two switches, both off by default:
//   CREDITS_ENABLED (env)          - whether web calls the credit functions at all.
//   credit_controls.enabled (db)   - whether the database will hold or charge anything.
// While either is off, every premium service behaves exactly as before this change: it runs and
// nothing is charged. Charges are always made by the database under the signed-in user's own
// session, so a request can never charge or credit anyone else. Giving a hold back is the one step
// made with the service role (settleOnServer), for the person that session was verified as.

export function isCreditsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.CREDITS_ENABLED === "true";
}

export async function getCreditQuote(workspaceId: string, service: CreditService, units = 1): Promise<CreditQuote | null> {
  if (!isCreditsEnabled()) return null;
  const session = await supabaseSession();
  const { data, error } = await session.rpc("credit_quote", { p_workspace: workspaceId, p_service: service, p_units: units });
  if (error) return null;
  return parseQuote(data);
}

export type { Charged, Outcome } from "./run.ts";

/** chargeFor (lib/credits/run.ts) bound to the signed-in user's session. With CREDITS_ENABLED off it just runs. */
export async function runWithCredits<T>(opts: {
  workspaceId: string;
  service: CreditService;
  requestKey: string;
  units?: number;
  run: () => Promise<T>;
  outcome: (result: T) => Outcome;
  /** Refuse instead of running free when credits are off (services sold only through credits). */
  required?: boolean;
}): Promise<Charged<T>> {
  if (!isCreditsEnabled()) return opts.required ? { ok: false, kind: "credits", message: NOT_AVAILABLE } : opts.run();
  const session = await supabaseSession();
  const quote = await getCreditQuote(opts.workspaceId, opts.service, opts.units);
  const { data: { user } } = await session.auth.getUser();
  const via = (client: { rpc: typeof session.rpc }): Rpc => async (fn, args) => {
    const { data, error } = await client.rpc(fn, args);
    return { data, error: error ? { message: error.message } : null };
  };
  return chargeFor(settleOnServer(via(session), via(supabaseServer()), user?.id ?? null), quote, opts);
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

/**
 * The signed-in person's unspent credits that will expire, soonest first, read under their own
 * session (RLS: credit_lots_own). Purchased credits never expire and are never listed here.
 */
export async function getMyExpiringCredits(): Promise<ExpiringCredits[] | null> {
  if (!isCreditsEnabled()) return null;
  const session = await supabaseSession();
  const { data, error } = await session.from("credit_lots").select("origin,remaining,expires_at")
    .gt("remaining", 0).not("expires_at", "is", null).gt("expires_at", new Date().toISOString())
    .order("expires_at", { ascending: true }).limit(50);
  if (error) return null;
  return groupExpiring((data ?? []) as { origin: string; remaining: number; expires_at: string }[]);
}

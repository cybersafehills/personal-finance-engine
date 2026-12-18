// The charging state machine for OneLedger Credits, kept free of Next and Supabase imports so it can
// be tested with a fake database. lib/credits/server.ts binds it to the signed-in session.

import { type CreditQuote, type CreditService, creditErrorMessage } from "../../shared/credits.ts";

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
export type CreditRefusal = { ok: false; kind: "credits"; message: string };
export type Charged<T> = T | CreditRefusal;

/** What a service run turned out to be, for billing. */
export type Outcome = "delivered" | "queued" | "duplicate" | "failed";

/** Shown when a service that is only ever sold through credits cannot be charged right now. */
export const NOT_AVAILABLE = "This isn't available yet.";

/**
 * Runs a premium service and charges for it only if it was delivered.
 *   reserve (held, idempotent on `requestKey`) -> run -> commit if delivered, release if it failed.
 * A queued service keeps its hold, marked as awaiting delivery; its worker settles it later.
 * A thrown error also releases the hold. A "duplicate" (the service says this request was already
 * done) never releases a hold that an earlier request with the same key opened: that request owns
 * it and commits it. A fresh hold on a duplicate is released, because nothing new was delivered.
 * With no quote, or the service not offered, it just runs, as before credits, unless `required`:
 * a service that exists only as a paid service (specialized reports, AI assessments) is refused
 * instead, so it is never given away while credits are off.
 */
export async function chargeFor<T>(rpc: Rpc, quote: CreditQuote | null, opts: {
  workspaceId: string;
  service: CreditService;
  requestKey: string;
  run: () => Promise<T>;
  outcome: (result: T) => Outcome;
  log?: (message: string) => void;
  required?: boolean;
}): Promise<Charged<T>> {
  if (!quote || !quote.enabled || quote.funding === "unavailable") {
    if (opts.required) return { ok: false, kind: "credits", message: NOT_AVAILABLE };
    if (!quote || !quote.enabled) return opts.run();
  }
  const log = opts.log ?? ((m: string) => console.error(m));

  const { data, error } = await rpc("credit_reserve", {
    p_workspace: opts.workspaceId,
    p_service: opts.service,
    p_idempotency_key: `${opts.service}:${opts.requestKey}`,
  });
  const hold = (data ?? {}) as { reservation_id?: string; status?: string; replayed?: boolean };
  if (error || !hold.reservation_id) return { ok: false, kind: "credits", message: creditErrorMessage(error?.message) };
  // A key whose earlier attempt was given back (or refunded) cannot be charged again; start over.
  if (hold.replayed && hold.status !== "reserved" && hold.status !== "committed") {
    return { ok: false, kind: "credits", message: "That request has already finished. Please try again." };
  }
  const id = hold.reservation_id;
  const settle = async (fn: "credit_commit" | "credit_release", reason?: string) => {
    const r = await rpc(fn, fn === "credit_release" ? { p_reservation: id, p_reason: reason } : { p_reservation: id });
    if (r.error) log(`credits: ${fn} failed for reservation ${id}: ${r.error.message}`);
  };

  let result: T;
  try {
    result = await opts.run();
  } catch (e) {
    if (!hold.replayed) await settle("credit_release", "service_error");
    throw e;
  }
  const outcome = opts.outcome(result);
  if (outcome === "delivered") await settle("credit_commit");
  else if (outcome === "queued") {
    // Not delivered yet: the worker settles it (credit_settle_delivery) when it knows the outcome.
    const r = await rpc("credit_await_delivery", { p_reservation: id });
    if (r.error) log(`credits: credit_await_delivery failed for reservation ${id}: ${r.error.message}`);
  }
  else if (!hold.replayed) await settle("credit_release", outcome === "duplicate" ? "duplicate" : "not_delivered");
  return result;
}

/**
 * What to do with a queued statement's held charge, given the statement row as stored after a
 * worker attempt: charge once it is ready, give it back if it failed or no longer exists, and wait
 * while it is still being generated.
 */
export function statementChargeOutcome(row: { status: string } | null): "commit" | "release" | "wait" {
  if (!row) return "release";
  if (row.status === "ready") return "commit";
  if (row.status === "generating") return "wait";
  return "release";
}

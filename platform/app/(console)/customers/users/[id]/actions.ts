"use server";

import { requireSession } from "../../../../../lib/console/access";
import { friendlyError } from "../../../../../lib/console/errors";
import { back } from "../../../../../lib/console/flash";

const UUID = /^[0-9a-f-]{36}$/i;
const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").slice(0, max);

/** Only known pages: the return path comes from a form field. */
function returnTo(form: FormData): string {
  const customer = str(form, "customer", 36);
  return str(form, "from", 10) === "approvals" || !UUID.test(customer)
    ? "/administration/approvals"
    : `/customers/users/${customer}`;
}

export async function requestMfaReset(form: FormData) {
  const session = await requireSession();
  const path = returnTo(form);
  const customer = str(form, "customer", 36);
  const ticket = str(form, "ticket", 36);
  if (!UUID.test(customer) || !UUID.test(ticket)) back(path, "err", "Choose this customer's support ticket.");
  const { error } = await session.supabase.rpc("console_mfa_reset_request", {
    p_customer_id: customer, p_ticket_id: ticket, p_reason: str(form, "reason"),
  });
  back(path, error ? "err" : "ok", error ? friendlyError(error.message) : "Request submitted. A second person must approve it.");
}

export async function decideMfaReset(form: FormData) {
  const session = await requireSession();
  const path = returnTo(form);
  const id = str(form, "id", 36);
  const decision = str(form, "decision", 10);
  if (!UUID.test(id) || !["approve", "reject"].includes(decision)) back(path, "err", "Unknown request.");
  const { error } = await session.supabase.rpc("console_mfa_reset_decide", { p_id: id, p_decision: decision });
  back(path, error ? "err" : "ok", error ? friendlyError(error.message)
    : decision === "approve" ? "Approved. Ask the customer to sign in within 72 hours and complete the reset." : "Request rejected.");
}

export async function cancelMfaReset(form: FormData) {
  const session = await requireSession();
  const path = returnTo(form);
  const id = str(form, "id", 36);
  if (!UUID.test(id)) back(path, "err", "Unknown request.");
  const { error } = await session.supabase.rpc("console_mfa_reset_cancel", { p_id: id });
  back(path, error ? "err" : "ok", error ? friendlyError(error.message) : "Request withdrawn.");
}

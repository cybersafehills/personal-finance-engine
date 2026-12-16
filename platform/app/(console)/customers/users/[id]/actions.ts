"use server";

import { redirect } from "next/navigation";
import { requireSession } from "../../../../../lib/console/access";
import { GRANT_PLANS, accessEnd } from "../../../../../lib/console/access-grants";
import { friendlyError } from "../../../../../lib/console/errors";
import { back } from "../../../../../lib/console/flash";

const UUID = /^[0-9a-f-]{36}$/i;
const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").slice(0, max);

const customerPage = (customer: string) => (UUID.test(customer) ? `/customers/users/${customer}` : "/customers/users");

type Session = Awaited<ReturnType<typeof requireSession>>;

// Errors from the reset RPCs: ask for a fresh code when the last one is old,
// and record refusals in the audit trail.
async function refused(session: Session, fn: string, error: { code?: string; message: string }, path: string): Promise<never> {
  if (error.message.includes("mfa_stale")) redirect(`/mfa?reverify=1&next=${encodeURIComponent(path)}`);
  if (error.code === "42501") {
    await session.supabase
      .rpc("console_record_audit", { p_action: "permission.denied", p_target_type: "rpc", p_target_id: fn, p_outcome: "denied" })
      .then(() => undefined, () => undefined);
  }
  back(path, "err", friendlyError(error.message));
}

export async function grantMfaReset(form: FormData) {
  const session = await requireSession();
  const customer = str(form, "customer", 36);
  const path = customerPage(customer);
  const ticket = str(form, "ticket", 36);
  if (!UUID.test(customer) || !UUID.test(ticket)) back(path, "err", "Choose this customer's support ticket.");
  const { data, error } = await session.supabase.rpc("console_mfa_reset_grant", {
    p_customer_id: customer, p_ticket_id: ticket, p_reason: str(form, "reason"),
    p_methods: form.getAll("method").map((m) => String(m).slice(0, 40)),
    p_suspicious: form.get("suspicious") === "on",
  });
  if (error) await refused(session, "console_mfa_reset_grant", error, path);
  back(path, "ok", (data as { status: string }).status === "pending_approval"
    ? "Recorded. This account needs a second approver before the reset can be used."
    : "Reset approved. Ask the customer to sign in within 24 hours and complete it.");
}

export async function approveMfaReset(form: FormData) {
  const session = await requireSession();
  const path = "/administration/approvals";
  const id = str(form, "id", 36);
  if (!UUID.test(id)) back(path, "err", "Unknown request.");
  const { error } = await session.supabase.rpc("console_mfa_reset_approve", { p_id: id });
  if (error) await refused(session, "console_mfa_reset_approve", error, path);
  back(path, "ok", "Reset approved. The customer has 24 hours to complete it.");
}

export async function cancelMfaReset(form: FormData) {
  const session = await requireSession();
  const from = str(form, "from", 40);
  const path = from === "approvals" ? "/administration/approvals" : customerPage(str(form, "customer", 36));
  const id = str(form, "id", 36);
  if (!UUID.test(id)) back(path, "err", "Unknown request.");
  const { error } = await session.supabase.rpc("console_mfa_reset_cancel", { p_id: id });
  if (error) await refused(session, "console_mfa_reset_cancel", error, path);
  back(path, "ok", "Reset withdrawn.");
}

export async function grantAccess(form: FormData) {
  const session = await requireSession();
  const customer = str(form, "customer", 36);
  const path = customerPage(customer);
  const space = str(form, "space", 36);
  const plan = str(form, "plan", 20);
  if (!UUID.test(customer) || !UUID.test(space) || !(plan in GRANT_PLANS)) back(path, "err", "Choose a Space and a plan.");
  const end = accessEnd(str(form, "period", 10), str(form, "end_day", 10), new Date());
  if (!end) return back(path, "err", "Choose how long the access lasts. An end date must be today or later.");
  const { error } = await session.supabase.rpc("console_access_grant", {
    p_customer_id: customer, p_workspace: space, p_plan: plan,
    p_expires_at: end.expiresAt, p_no_expiry: end.noExpiry, p_reason: str(form, "reason"),
  });
  back(path, error ? "err" : "ok", error ? friendlyError(error.message) : "Free access granted. It works straight away.");
}

export async function revokeAccess(form: FormData) {
  const session = await requireSession();
  const path = customerPage(str(form, "customer", 36));
  const id = str(form, "id", 36);
  if (!UUID.test(id)) back(path, "err", "Unknown access record.");
  const { error } = await session.supabase.rpc("console_access_revoke", { p_id: id, p_reason: str(form, "reason") });
  back(path, error ? "err" : "ok", error ? friendlyError(error.message) : "Free access revoked. The customer keeps all their data.");
}

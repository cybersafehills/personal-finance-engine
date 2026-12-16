"use server";

import { requireSession } from "../../../../../lib/console/access";
import { GRANT_PLANS, accessEnd } from "../../../../../lib/console/access-grants";
import { friendlyError } from "../../../../../lib/console/errors";
import { back } from "../../../../../lib/console/flash";

const UUID = /^[0-9a-f-]{36}$/i;
const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").slice(0, max);

const customerPage = (customer: string) => (UUID.test(customer) ? `/customers/users/${customer}` : "/customers/users");

export async function grantMfaReset(form: FormData) {
  const session = await requireSession();
  const customer = str(form, "customer", 36);
  const path = customerPage(customer);
  const ticket = str(form, "ticket", 36);
  if (!UUID.test(customer) || !UUID.test(ticket)) back(path, "err", "Choose this customer's support ticket.");
  const { error } = await session.supabase.rpc("console_mfa_reset_grant", {
    p_customer_id: customer, p_ticket_id: ticket, p_reason: str(form, "reason"),
  });
  back(path, error ? "err" : "ok", error ? friendlyError(error.message) : "Reset approved. Ask the customer to sign in within 72 hours and complete it.");
}

export async function cancelMfaReset(form: FormData) {
  const session = await requireSession();
  const path = customerPage(str(form, "customer", 36));
  const id = str(form, "id", 36);
  if (!UUID.test(id)) back(path, "err", "Unknown request.");
  const { error } = await session.supabase.rpc("console_mfa_reset_cancel", { p_id: id });
  back(path, error ? "err" : "ok", error ? friendlyError(error.message) : "Reset withdrawn.");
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

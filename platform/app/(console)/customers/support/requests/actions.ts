"use server";

import { requireSession } from "../../../../../lib/console/access";
import { friendlyError } from "../../../../../lib/console/errors";
import { back } from "../../../../../lib/console/flash";

const UUID = /^[0-9a-f-]{36}$/i;
const NEXT_STATUS = ["waiting", "in_progress"];
const str = (f: FormData, k: string, max = 4000) => String(f.get(k) ?? "").slice(0, max);

// Every action here is a thin call to a database function that re-checks the
// permission, the ticket state and idempotency. The form mints the token when
// the page renders, so a double click sends one message.

export async function replyToCustomer(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36);
  const token = str(form, "token", 36);
  const next = str(form, "next", 20);
  if (!UUID.test(id) || !UUID.test(token) || !NEXT_STATUS.includes(next)) back("/customers/support/requests", "err", "Unknown request.");
  const { error } = await session.supabase.rpc("console_support_in_app_reply", {
    p_id: id, p_client_token: token, p_body: str(form, "body"), p_next_status: next,
  });
  back(`/customers/support/requests/${id}`, error ? "err" : "ok", error ? friendlyError(error.message) : "Reply sent.");
}

export async function resolveRequest(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36);
  const token = str(form, "token", 36);
  if (!UUID.test(id) || !UUID.test(token)) back("/customers/support/requests", "err", "Unknown request.");
  const { error } = await session.supabase.rpc("console_support_in_app_resolve", {
    p_id: id, p_client_token: token, p_summary: str(form, "summary", 2000),
  });
  back(`/customers/support/requests/${id}`, error ? "err" : "ok", error ? friendlyError(error.message) : "Resolved. The customer can read your summary.");
}

export async function addRequestNote(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36);
  if (!UUID.test(id)) back("/customers/support/requests", "err", "Unknown request.");
  const { error } = await session.supabase.rpc("console_support_add_note", { p_id: id, p_body: str(form, "body", 2000) });
  back(`/customers/support/requests/${id}`, error ? "err" : "ok", error ? friendlyError(error.message) : "Internal note added.");
}

export async function setRequestStatus(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36);
  const status = str(form, "status", 20);
  if (!UUID.test(id) || !["open", "in_progress", "waiting", "escalated", "closed"].includes(status)) back("/customers/support/requests", "err", "Unknown request or status.");
  const { error } = await session.supabase.rpc("console_support_set_status", { p_id: id, p_status: status, p_note: str(form, "note", 500) || null });
  back(`/customers/support/requests/${id}`, error ? "err" : "ok", error ? friendlyError(error.message) : "Status updated.");
}

export async function assignRequest(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36);
  const to = str(form, "assignee", 36);
  if (!UUID.test(id)) back("/customers/support/requests", "err", "Unknown request.");
  const { error } = await session.supabase.rpc("console_support_assign", { p_id: id, p_assignee: UUID.test(to) ? to : null });
  back(`/customers/support/requests/${id}`, error ? "err" : "ok", error ? friendlyError(error.message) : "Assignment updated.");
}

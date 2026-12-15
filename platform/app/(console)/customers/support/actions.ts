"use server";

import { requireSession } from "../../../../lib/console/access";
import { friendlyError } from "../../../../lib/console/errors";
import { back } from "../../../../lib/console/flash";

const CATEGORIES = ["account_access", "subscription_billing", "payment_issue", "transaction_import", "wallet_configuration", "application_malfunction", "security_concern", "feature_assistance"];
const PRIORITIES = ["low", "normal", "high", "urgent"];
const STATUSES = ["open", "in_progress", "waiting", "escalated", "resolved", "closed"];
const UUID = /^[0-9a-f-]{36}$/i;

const str = (f: FormData, k: string, max = 2000) => String(f.get(k) ?? "").slice(0, max);

export async function createTicket(form: FormData) {
  const session = await requireSession();
  const category = str(form, "category", 40);
  const priority = str(form, "priority", 10);
  if (!CATEGORIES.includes(category) || !PRIORITIES.includes(priority)) back("/customers/support", "err", "Choose a category and priority.");
  const customer = str(form, "customer_id", 36).trim();
  const { data, error } = await session.supabase.rpc("console_support_create", {
    p_subject: str(form, "subject", 160),
    p_category: category,
    p_priority: priority,
    p_customer_id: UUID.test(customer) ? customer : null,
    p_body: str(form, "body") || null,
  });
  if (error) back("/customers/support", "err", friendlyError(error.message));
  back(`/customers/support/${data}`, "ok", "Ticket logged.");
}

export async function addNote(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36);
  if (!UUID.test(id)) back("/customers/support", "err", "Unknown ticket.");
  const { error } = await session.supabase.rpc("console_support_add_note", { p_id: id, p_body: str(form, "body") });
  back(`/customers/support/${id}`, error ? "err" : "ok", error ? friendlyError(error.message) : "Note added.");
}

export async function setStatus(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36);
  const status = str(form, "status", 20);
  if (!UUID.test(id) || !STATUSES.includes(status)) back("/customers/support", "err", "Unknown ticket or status.");
  const { error } = await session.supabase.rpc("console_support_set_status", { p_id: id, p_status: status, p_note: str(form, "note", 500) || null });
  back(`/customers/support/${id}`, error ? "err" : "ok", error ? friendlyError(error.message) : `Status set to ${status.replace("_", " ")}.`);
}

export async function assignTicket(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36);
  const to = str(form, "assignee", 36);
  if (!UUID.test(id)) back("/customers/support", "err", "Unknown ticket.");
  const { error } = await session.supabase.rpc("console_support_assign", { p_id: id, p_assignee: UUID.test(to) ? to : null });
  back(`/customers/support/${id}`, error ? "err" : "ok", error ? friendlyError(error.message) : "Assignment updated.");
}

export async function sendReply(form: FormData) {
  const session = await requireSession();
  const ticket = str(form, "ticket", 36);
  const conversation = str(form, "conversation", 36);
  if (!UUID.test(ticket) || !UUID.test(conversation)) back("/customers/support", "err", "Unknown conversation.");
  const template = str(form, "template", 60);
  const { error } = await session.supabase.rpc("console_support_reply", {
    p_conversation_id: conversation,
    p_body: template ? null : str(form, "body", 1000),
    p_client_token: str(form, "token", 80),
    p_template: template || null,
  });
  back(`/customers/support/${ticket}`, error ? "err" : "ok", error ? friendlyError(error.message) : "Reply queued for sending.");
}

export async function blockContact(form: FormData) {
  const session = await requireSession();
  const ticket = str(form, "ticket", 36);
  const contact = str(form, "contact", 36);
  if (!UUID.test(ticket) || !UUID.test(contact)) back("/customers/support", "err", "Unknown contact.");
  const { error } = await session.supabase.rpc("console_support_contact_block", { p_contact_id: contact, p_blocked: form.get("blocked") === "true" });
  back(`/customers/support/${ticket}`, error ? "err" : "ok", error ? friendlyError(error.message) : "Number updated and audited.");
}

const CHANNEL_KEYS = ["whatsapp_inbound", "whatsapp_outbound", "whatsapp_autoreply", "in_app_support", "support_push", "retention_purge"];
export async function setChannel(form: FormData) {
  const session = await requireSession();
  const key = str(form, "key", 40);
  if (!CHANNEL_KEYS.includes(key)) back("/customers/support", "err", "Unknown switch.");
  const { error } = await session.supabase.rpc("console_support_channel_set", { p_key: key, p_enabled: form.get("enabled") === "true" });
  back("/customers/support", error ? "err" : "ok", error ? friendlyError(error.message) : "Switch updated and audited.");
}

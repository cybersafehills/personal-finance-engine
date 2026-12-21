"use server";

import { revalidatePath } from "next/cache";
import { requireSession, type Session } from "../../../../../lib/console/access";
import { friendlyError } from "../../../../../lib/console/errors";
import { back } from "../../../../../lib/console/flash";
import { ADVERTISER_KINDS, EMAIL, LINK_DAYS, emailLink, linkMessage, linkUrl, newLinkToken } from "../../../../../lib/console/partner-links";
import { formatDate } from "../../../../../lib/format";

const UUID = /^[0-9a-f-]{36}$/i;
const HERE = "/platform/partners/enquiries";
const str = (f: FormData, k: string, max = 1000) => String(f.get(k) ?? "").trim().slice(0, max);

export type SendState = { sentTo?: string; error?: string };
export type LinkState = { error?: string; made?: { advertiser: string; token: string; url: string; message: string; email: string; send?: SendState } };

async function send(session: Session, token: string, to: string): Promise<SendState> {
  const { data } = await session.supabase.auth.getSession();
  const error = await emailLink(data.session?.access_token, token, to);
  revalidatePath(HERE);
  return error ? { error } : { sentTo: to };
}

/** Emails a link that is still on screen, first time or again. */
export async function sendLink(_: SendState, form: FormData): Promise<SendState> {
  return send(await requireSession(), str(form, "token", 43), str(form, "email", 254));
}

/** Returned to the page as state, never through the address bar: the link is a secret. */
export async function createLink(_: LinkState, form: FormData): Promise<LinkState> {
  const session = await requireSession();
  const advertiser = str(form, "advertiser", 120), kind = str(form, "kind", 20), days = Number(str(form, "days", 3));
  const enquiry = str(form, "enquiry_id", 36), email = str(form, "email", 254), contact = str(form, "contact", 120);
  if (advertiser.length < 2) return { error: "Enter the advertiser's name." };
  if (!(ADVERTISER_KINDS as readonly string[]).includes(kind)) return { error: "Choose the advertiser type." };
  if (!(LINK_DAYS as readonly number[]).includes(days)) return { error: "Choose how long the link works." };
  const wantsEmail = str(form, "deliver", 10) === "email";
  // Checked before the link is made, so a typo does not leave a stray link behind.
  if (wantsEmail && !EMAIL.test(email)) return { error: "Enter one valid email address to send the link to." };
  const { token, hash } = newLinkToken();
  const { error } = await session.supabase.rpc("console_partner_invite_create", {
    p_advertiser_name: advertiser, p_advertiser_kind: kind, p_token_hash: hash, p_days: days, p_enquiry_id: UUID.test(enquiry) ? enquiry : null,
  });
  if (error) return { error: friendlyError(error.message) };
  revalidatePath(HERE);
  const url = linkUrl(token);
  const message = linkMessage(advertiser, url, formatDate(new Date(Date.now() + days * 86_400_000).toISOString()), contact || undefined);
  return { made: { advertiser, token, url, message, email, send: wantsEmail ? await send(session, token, email) : undefined } };
}

export async function revokeLink(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36);
  if (!UUID.test(id)) back(HERE, "err", "Unknown link.");
  const { error } = await session.supabase.rpc("console_partner_invite_revoke", { p_id: id });
  back(HERE, error ? "err" : "ok", error ? friendlyError(error.message) : "Link withdrawn. It no longer opens.");
}

export async function updateEnquiry(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36), status = str(form, "status", 20);
  if (!UUID.test(id)) back(HERE, "err", "Unknown enquiry.");
  const { error } = await session.supabase.rpc("console_partner_enquiry_update", { p_id: id, p_status: status, p_note: str(form, "note") || null });
  back(HERE, error ? "err" : "ok", error ? friendlyError(error.message) : "Enquiry updated.");
}

export async function deleteEnquiry(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36);
  if (!UUID.test(id)) back(HERE, "err", "Unknown enquiry.");
  const { error } = await session.supabase.rpc("console_partner_enquiry_delete", { p_id: id });
  back(HERE, error ? "err" : "ok", error ? friendlyError(error.message) : "Enquiry deleted, with its contact details.");
}

import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

import { sendPartnerLinkEmail } from "../../../../lib/emails";
import { LINK_TOKEN } from "../../../../lib/partners/link-email";

// The platform console asks this app to email an advertiser's private link,
// because only this app can send mail. Called server to server with the staff
// member's own access token; the database then checks their permission and
// second step, that the link is live, and how often it was sent. Excluded from
// proxy.ts. Never logs the link.

const PROBLEMS = ["invalid_email", "link_unavailable", "too_many_emails"];

export async function POST(request: NextRequest) {
  const reply = (body: Record<string, unknown>, status: number) =>
    NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

  const bearer = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!bearer) return reply({ error: "not_authorized" }, 401);
  const body = await request.json().catch(() => null) as { token?: unknown; to?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token : "";
  const to = typeof body?.to === "string" ? body.to.trim() : "";
  if (!LINK_TOKEN.test(token)) return reply({ error: "link_unavailable" }, 400);

  const staff = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${bearer}` } },
  });
  const p_token_hash = createHash("sha256").update(token).digest("hex");
  const { data, error } = await staff.rpc("console_partner_link_email_begin", { p_token_hash, p_email: to });
  if (error) {
    const known = PROBLEMS.find((p) => error.message.includes(p));
    if (known) return reply({ error: known }, 400);
    if (/mfa_required|not_authorized/.test(error.message) || error.code === "42501" || error.code?.startsWith("PGRST3")) return reply({ error: "not_authorized" }, 403);
    console.error("partner-link email: check failed", error.code);
    return reply({ error: "unavailable" }, 503);
  }

  const link = data as { advertiser: string; contact: string | null; expires_at: string };
  // Our own address, never one from the request, so this cannot send other links.
  const origin = process.env.PARTNER_LINK_ORIGIN || "https://app.oneledger.me";
  const sent = await sendPartnerLinkEmail({
    to, advertiser: link.advertiser, contact: link.contact, expiresAt: link.expires_at, url: `${origin}/advertiser/${token}`,
  });
  if (!sent.ok) return reply({ error: "send_failed" }, 502);

  const { error: noted } = await staff.rpc("console_partner_link_email_sent", { p_token_hash });
  if (noted) console.error("partner-link email: sent but not recorded", noted.code);
  return reply({ ok: true }, 200);
}

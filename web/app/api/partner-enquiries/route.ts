import { NextRequest, NextResponse } from "next/server";

import { sendPartnerTeamNotice } from "../../../lib/emails";
import { enquirySource, parseEnquiry } from "../../../lib/partners/enquiry";
import { allowRequest } from "../../../lib/rate-limit-db";
import { supabaseServer } from "../../../lib/supabase-server";

// Public "advertise with us" enquiries, posted by the OneLedger and
// CyberSafeHills websites (other origins). No auth; excluded from proxy.ts.
// Never logs what someone wrote.

const MAX_BODY = 6000;

const sourceOf = (request: NextRequest) =>
  enquirySource(request.headers.get("origin"), process.env.WAITLIST_ALLOWED_ORIGINS);

function headers(request: NextRequest): Record<string, string> {
  return {
    "cache-control": "no-store",
    vary: "Origin",
    ...(sourceOf(request)
      ? {
        "access-control-allow-origin": request.headers.get("origin")!,
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type",
        "access-control-max-age": "600",
      }
      : {}),
  };
}

export function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: headers(request) });
}

export async function POST(request: NextRequest) {
  const reply = (body: Record<string, unknown>, status: number) =>
    NextResponse.json(body, { status, headers: headers(request) });

  const source = sourceOf(request);
  if (!source) return reply({ error: "forbidden" }, 403);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return reply({ error: "too_large" }, 413);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return reply({ error: "too_large" }, 413);

  const parsed = parseEnquiry(raw);
  if (parsed.kind === "bot") return reply({ ok: true }, 200);
  if (parsed.kind === "invalid") return reply({ error: "invalid", field: parsed.field }, 400);

  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  // Per network, then for everyone: the second keeps a spread-out flood from
  // filling the inbox and our mailbox.
  if (!await allowRequest("partner-enquiry", ip, 5, 3600) || !await allowRequest("partner-enquiry-all", "all", 100, 3600)) {
    return reply({ error: "rate_limited" }, 429);
  }

  const { enquiry } = parsed;
  const { data: ref, error } = await supabaseServer().rpc("partner_enquiry_submit", {
    p_company: enquiry.company,
    p_contact_name: enquiry.contactName,
    p_email: enquiry.email,
    p_phone: enquiry.phone,
    p_website: enquiry.website,
    p_kind: enquiry.kind,
    p_wants_pricing: enquiry.wantsPricing,
    p_message: enquiry.message,
    p_source: source,
  });
  if (error) {
    console.error("partner-enquiry: save failed", error.code);
    return reply({ error: "unavailable" }, 503);
  }
  // The enquiry is saved; the email is only a nudge and never fails the request.
  await sendPartnerTeamNotice({
    subject: `Advertising enquiry ${ref}: ${enquiry.company}`,
    heading: "New advertising enquiry",
    rows: [
      { label: "Company", value: enquiry.company },
      { label: "Contact", value: enquiry.contactName },
      { label: "Pricing catalogue", value: enquiry.wantsPricing ? "Requested" : "Not requested" },
      { label: "From", value: source === "oneledger" ? "OneLedger website" : "CyberSafeHills website" },
    ],
    consolePath: "/platform/partners/enquiries",
  });
  return reply({ ok: true, reference: ref }, 200);
}

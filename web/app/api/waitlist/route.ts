import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { supabaseServer } from "../../../lib/supabase-server";
import { allowedWaitlistOrigin, parseWaitlist } from "../../../lib/waitlist";

// Public pre-launch waitlist, posted by the marketing site (a different
// origin, so the visitor's own address reaches us for rate limiting). No auth;
// excluded from proxy.ts. The answer is the same whether or not the address
// was already listed. Never logs the address.

const MAX_BODY = 2000;

function headers(request: NextRequest): Record<string, string> {
  const origin = allowedWaitlistOrigin(
    request.headers.get("origin"),
    process.env.WAITLIST_ALLOWED_ORIGINS,
  );
  return {
    "cache-control": "no-store",
    vary: "Origin",
    ...(origin
      ? {
        "access-control-allow-origin": origin,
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

  if (!headers(request)["access-control-allow-origin"]) return reply({ error: "forbidden" }, 403);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) {
    return reply({ error: "too_large" }, 413);
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY) return reply({ error: "too_large" }, 413);

  const parsed = parseWaitlist(raw);
  if (parsed.kind === "bot") return reply({ ok: true }, 200);
  if (parsed.kind === "invalid") return reply({ error: "invalid", field: parsed.field }, 400);

  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  // Salted with a server secret so the stored bucket cannot be reversed.
  const clientHash = createHash("sha256")
    .update(`waitlist:${process.env.SUPABASE_SERVICE_ROLE_KEY}:${ip}`)
    .digest("hex");

  const { signup } = parsed;
  const { data, error } = await supabaseServer().rpc("join_waitlist", {
    p_email: signup.email,
    p_heard_from: signup.heardFrom,
    p_main_goal: signup.mainGoal,
    p_phone: signup.phone,
    p_campaign: signup.campaign,
    p_client_hash: clientHash,
  });
  if (error) {
    console.error("waitlist: join failed", error.code);
    return reply({ error: "unavailable" }, 503);
  }
  if (data === "rate_limited") return reply({ error: "rate_limited" }, 429);
  return reply({ ok: true }, 200);
}

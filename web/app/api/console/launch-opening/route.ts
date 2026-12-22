import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { clampBatch } from "../../../../lib/prelaunch-opening";
import { runOpeningNow } from "../../../../lib/prelaunch-opening-run";

// The platform console's Launch page asks this app to count, or email, the
// accounts held during the pre-launch hold, because only this app can send
// mail. Called server to server with the staff member's own access token;
// console_launch_opening_begin checks their permission and second step, that
// the platform has launched (for a real send), and records the send in the
// audit log. Excluded from proxy.ts. Never logs or returns an email address.
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const reply = (body: Record<string, unknown>, status: number) =>
    NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

  const bearer = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!bearer) return reply({ error: "not_authorized" }, 401);
  const body = await request.json().catch(() => null) as { dry_run?: unknown; batch?: unknown } | null;
  const dryRun = body?.dry_run !== false;

  const staff = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${bearer}` } },
  });
  const { error } = await staff.rpc("console_launch_opening_begin", { p_dry_run: dryRun });
  if (error) {
    if (error.message.includes("not_launched")) return reply({ error: "not_launched" }, 409);
    if (/mfa_required|not_authorized/.test(error.message) || error.code === "42501" || error.code?.startsWith("PGRST3")) return reply({ error: "not_authorized" }, 403);
    console.error("launch-opening: check failed", error.code);
    return reply({ error: "unavailable" }, 503);
  }

  try {
    const r = await runOpeningNow({ batch: clampBatch(String(body?.batch ?? "")), dryRun });
    return reply({ ok: r.failed === 0, dryRun: r.dryRun, eligible: r.eligible, sent: r.sent, failed: r.failed, remaining: r.remaining }, 200);
  } catch {
    console.error("launch-opening: run failed");
    return reply({ error: "unavailable" }, 503);
  }
}

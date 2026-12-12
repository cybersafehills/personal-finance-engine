import { NextResponse } from "next/server";
import { supabaseServer } from "../../../../lib/supabase-server";

// Public liveness probe for uptime monitoring. Reveals nothing but ok/not-ok
// per dependency. Checks the two things signup needs: the database (through
// the service role) and Supabase Auth. 503 when either is down so a plain
// `curl --fail` pages someone.
export const dynamic = "force-dynamic";

async function timed<T>(fn: () => Promise<T>, ms = 4000): Promise<T> {
  return await Promise.race([
    fn(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);
}

export async function GET() {
  const checks: Record<string, boolean> = { database: false, auth: false };

  await Promise.all([
    timed(async () => {
      const { error } = await supabaseServer().from("profiles").select("id", { head: true }).limit(1);
      checks.database = !error;
    }).catch(() => {}),
    timed(async () => {
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, {
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "" },
        cache: "no-store",
      });
      checks.auth = res.ok;
    }).catch(() => {}),
  ]);

  const ok = checks.database && checks.auth;
  return NextResponse.json({ ok, checks }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}

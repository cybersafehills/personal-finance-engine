import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "../../../../lib/cron-auth";
import { isPrelaunchHoldActive } from "../../../../lib/prelaunch";
import {
  clampBatch,
  type OpeningUser,
  runOpening,
} from "../../../../lib/prelaunch-opening";
import { siteUrl } from "../../../../lib/site-url";
import { supabaseServer } from "../../../../lib/supabase-server";

// Launch-day activation: emails every account created during the pre-launch
// hold a real "confirm your email" message, so each person can verify and
// enter their ORIGINAL account and workspace. Operator-triggered (or
// scheduled) with the cron secret; safe to run repeatedly - an account that
// was already sent one is skipped, a failed send is recorded and retried on
// the next run. Refuses to send while the hold is still active.
//
//   curl -X POST -H "x-report-cron-secret: $REPORT_CRON_SECRET" \
//     "https://app.oneledger.me/api/cron/prelaunch-opening?dry_run=1"
//   ... then without dry_run, repeated until `remaining` is 0.
//
// Never logs or returns an email address.
export const dynamic = "force-dynamic";

async function handle(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const params = request.nextUrl.searchParams;
  const dryRun = params.get("dry_run") === "1";
  if (!dryRun && isPrelaunchHoldActive()) {
    return NextResponse.json({ error: "hold_active" }, { status: 409 });
  }

  const admin = supabaseServer();
  // Resend is a public Auth endpoint; a non-persisting anon client keeps the
  // service role out of the send path.
  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const redirectTo = new URL("/auth/confirm", siteUrl()).toString();

  const result = await runOpening({
    async listUsers() {
      const users: OpeningUser[] = [];
      for (let page = 1;; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw new Error(`listUsers failed: ${error.code ?? "error"}`);
        users.push(...data.users);
        if (data.users.length < 1000) return users;
      }
    },
    async patchMetadata(userId, patch) {
      // GoTrue merges app_metadata per key; a null value removes the key.
      const { error } = await admin.auth.admin.updateUserById(userId, { app_metadata: patch });
      if (error) throw new Error(`updateUser failed: ${error.code ?? "error"}`);
    },
    async sendConfirmation(email) {
      const { error } = await anon.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: redirectTo },
      });
      return error ? { ok: false, code: error.code ?? "send_failed" } : { ok: true };
    },
    now: () => new Date(),
  }, { batch: clampBatch(params.get("batch")), dryRun });

  console.info(
    `[prelaunch-opening] dryRun=${result.dryRun} eligible=${result.eligible} sent=${result.sent} failed=${result.failed} remaining=${result.remaining}`,
  );
  return NextResponse.json({ ok: result.failed === 0, ...result });
}

export const POST = handle;
export const GET = handle;

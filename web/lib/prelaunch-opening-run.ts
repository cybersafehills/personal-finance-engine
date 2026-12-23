import "server-only";

import { createClient } from "@supabase/supabase-js";
import { type OpeningResult, type OpeningUser, runOpening } from "./prelaunch-opening";
import { siteUrl } from "./site-url";
import { supabaseServer } from "./supabase-server";

// The real dependencies for runOpening (lib/prelaunch-opening.ts), shared by
// the cron route and the platform console's "Send next batch" route. Callers
// check that the platform has launched first. Never logs an email address.
export async function runOpeningNow(opts: { batch: number; dryRun: boolean }): Promise<OpeningResult> {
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
  }, opts);

  console.info(
    `[prelaunch-opening] dryRun=${result.dryRun} eligible=${result.eligible} sent=${result.sent} failed=${result.failed} remaining=${result.remaining}`,
  );
  return result;
}

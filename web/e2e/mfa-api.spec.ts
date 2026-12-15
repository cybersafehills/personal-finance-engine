import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "./fixtures";
import { assertNotProductionSupabaseUrl } from "./production-guard";
import { adminClient } from "./seed";

// The database half of "the code is needed to view data": the real data API
// must refuse a password-only token once a factor is verified. This is the only
// check that the pre-request hook is actually wired into the API.

function totp(secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/=+$/, "")].map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac[mac.length - 1] & 0xf;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("the data API refuses a password-only session once two-step is on", async () => {
  test.setTimeout(90_000);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  assertNotProductionSupabaseUrl(url);
  const email = `mfa-api-${Math.random().toString(36).slice(2, 8)}@oneledger.test`;
  const password = "Mfa-api-e2e-passphrase-1!";
  const admin = adminClient();
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;

  const client = () => createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const enrolling = client();
    await enrolling.auth.signInWithPassword({ email, password });
    // Before a factor exists, a password is enough.
    expect((await enrolling.from("workspaces").select("id")).error).toBeNull();
    const enrolled = await enrolling.auth.mfa.enroll({ factorType: "totp" });
    if (enrolled.error) throw enrolled.error;
    const factorId = enrolled.data.id;
    const secret = enrolled.data.totp.secret;
    const verified = await enrolling.auth.mfa.challengeAndVerify({ factorId, code: totp(secret) });
    if (verified.error) throw verified.error;

    const passwordOnly = client();
    await passwordOnly.auth.signInWithPassword({ email, password });
    const refused = await passwordOnly.from("workspaces").select("id");
    expect(refused.status).toBe(401);
    expect(refused.error?.message).toBe("mfa_required");

    // The path exceptions, against the paths the real API reports.
    expect((await passwordOnly.rpc("console_my_access")).error).toBeNull();
    expect((await passwordOnly.rpc("invite_preview", { p_token_hash: "0".repeat(64) })).error).toBeNull();

    // A code works once, so wait for the next 30-second step.
    await new Promise((resolve) => setTimeout(resolve, 30_500 - (Date.now() % 30_000)));
    const unlocked = await passwordOnly.auth.mfa.challengeAndVerify({ factorId, code: totp(secret) });
    if (unlocked.error) throw unlocked.error;
    const allowed = await passwordOnly.from("workspaces").select("id");
    expect(allowed.error).toBeNull();
    expect(allowed.data?.length).toBeGreaterThan(0);
  } finally {
    await admin.auth.admin.deleteUser(created.data.user.id);
  }
});

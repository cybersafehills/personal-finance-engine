import { supabase } from "@/api/supabase";

// Two-step verification and sessions: the app's version of the web's
// "Sign-in & security" page. Supabase Auth enforces the rules (removing a
// verified authenticator needs a session that already passed it). The setup
// key is only ever handed to the screen: never stored or logged.

export type Authenticator = { id: string; name: string; addedAt: string };

export type SecurityOverview = {
  email: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
  authenticators: Authenticator[];
};

export type Enrollment = { factorId: string; uri: string; secret: string };

export type Result = { ok: true } | { ok: false; message: string };

const DEFAULT_NAME = "Authenticator app";
const NOT_CONNECTED = "The app isn't connected yet.";
const OFFLINE = "Couldn't reach OneLedger. Check your connection and try again.";

/** Throws on any failure: a failed read must never look like "two-step is off". */
export async function loadSecurity(): Promise<SecurityOverview> {
  if (!supabase) throw new Error("not configured");
  const [user, factors] = await Promise.all([supabase.auth.getUser(), supabase.auth.mfa.listFactors()]);
  if (user.error || !user.data.user) throw new Error("user unavailable");
  if (factors.error || !factors.data) throw new Error("factors unavailable");
  return {
    email: user.data.user.email ?? null,
    createdAt: user.data.user.created_at ?? null,
    lastSignInAt: user.data.user.last_sign_in_at ?? null,
    authenticators: factors.data.totp.map((f) => ({ id: f.id, name: f.friendly_name ?? DEFAULT_NAME, addedAt: f.created_at })),
  };
}

export async function startEnrollment(name: string): Promise<({ ok: true } & Enrollment) | { ok: false; message: string }> {
  if (!supabase) return { ok: false, message: NOT_CONNECTED };
  const friendlyName = name.trim() || DEFAULT_NAME;
  try {
    // A setup that was left half-way keeps its name and would block a new one.
    const { data: existing } = await supabase.auth.mfa.listFactors();
    for (const factor of existing?.all ?? []) {
      if (factor.status !== "verified" && factor.friendly_name === friendlyName) {
        await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName, issuer: "OneLedger" });
    if (error || !data) {
      return {
        ok: false,
        message: /friendly name/i.test(error?.message ?? "")
          ? "You already have an authenticator with that name. Choose another name."
          : "Couldn't start the setup. Please try again.",
      };
    }
    return { ok: true, factorId: data.id, uri: data.totp.uri, secret: data.totp.secret };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}

export async function finishEnrollment(factorId: string, code: string): Promise<Result> {
  if (!supabase) return { ok: false, message: NOT_CONNECTED };
  try {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    return error
      ? { ok: false, message: "That code wasn't accepted. Check your phone's time and try the newest code." }
      : { ok: true };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}

export async function removeAuthenticator(factorId: string): Promise<Result> {
  if (!supabase) return { ok: false, message: NOT_CONNECTED };
  try {
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) return { ok: false, message: "Couldn't remove it. Sign out, sign in with your two-step code, then try again." };
  } catch {
    return { ok: false, message: OFFLINE };
  }
  // Brings the session's own record of two-step up to date; the removal is already done.
  try { await supabase.auth.refreshSession(); } catch { /* the next refresh will do it */ }
  return { ok: true };
}

/** Ends every other session. This phone stays signed in. */
export async function signOutOtherDevices(): Promise<Result> {
  if (!supabase) return { ok: false, message: NOT_CONNECTED };
  try {
    const { error } = await supabase.auth.signOut({ scope: "others" });
    return error ? { ok: false, message: "Couldn't sign out your other devices. Please try again." } : { ok: true };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}

import { deviceStore } from "@/lib/device-store";

// The address a code was sent to, kept on the phone: the person leaves the app to read
// the email, and the app may be closed before they come back. Not a secret.
const KEY = "ol.pending-signup.v1";

export async function savePendingSignup(email: string): Promise<void> {
  try {
    await deviceStore.set(KEY, JSON.stringify({ email, at: Date.now() }));
  } catch {
    // Without it the person types their address again.
  }
}

export async function loadPendingSignupDetails(): Promise<{ email: string; at: number } | null> {
  try {
    const raw = await deviceStore.get(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as { email?: unknown; at?: unknown };
    // A day is longer than any code lives.
    if (typeof value.email !== "string" || typeof value.at !== "number" || !Number.isFinite(value.at) || value.at > Date.now() || Date.now() - value.at > 24 * 3600 * 1000) return null;
    return { email: value.email, at: value.at };
  } catch {
    return null;
  }
}

export async function loadPendingSignup(): Promise<string | null> {
  return (await loadPendingSignupDetails())?.email ?? null;
}

export async function clearPendingSignup(): Promise<void> {
  try {
    await deviceStore.remove(KEY);
  } catch {
    // Nothing to clear.
  }
}

import type { Session, SupabaseClient } from "@supabase/supabase-js";

import { createChunkedStorage } from "@/lib/chunked-storage";
import { deviceStore } from "@/lib/device-store";

import { detectFirstRun, finishFirstRun } from "./first-run";
import { CLEAR_LEFTOVER_AFTER_REINSTALL } from "./reinstall-switch";

// The session as this phone keeps it, read without asking the server. The auth client deletes it
// only when the server really refuses it, so "still here" means "still signed in".

/** This launch is the first since the app was installed (again). Read once, before anything is saved. */
const isFirstRun = CLEAR_LEFTOVER_AFTER_REINSTALL && detectFirstRun();

const keychain = createChunkedStorage(deviceStore);

let leftover: Promise<boolean> | null = null;

/** Removes the session of whoever used the app before it was deleted. True when there was one. */
async function removeLeftover(key: string): Promise<boolean> {
  const raw = await keychain.getItem(key);
  let found = false;
  if (raw) {
    try {
      const userId = (JSON.parse(raw) as Partial<Session>).user?.id;
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { hasOfflineKey } = require("@/offline/expo-db") as typeof import("@/offline/expo-db");
      found = !!userId && (await hasOfflineKey(userId));
    } catch {
      // Not proven to be a leftover: keep it.
    }
  }
  if (found) await keychain.removeItem(key);
  finishFirstRun();
  return found;
}

/** Whether this launch removed a leftover session, once the auth client has looked for one. */
export const leftoverRemoved = async (): Promise<boolean> => (await leftover?.catch(() => false)) ?? false;

/** Where the auth client keeps its session. */
export const authStorage: typeof keychain = {
  ...keychain,
  async getItem(key) {
    if (isFirstRun && key.endsWith("-auth-token")) await (leftover ??= removeLeftover(key));
    return keychain.getItem(key);
  },
};

/** How long a launch waits for the server before opening with the session kept on this phone. */
export const OFFLINE_START_WAIT_MS = 4_000;

type AuthClient = Pick<SupabaseClient, "auth">;
const keyOf = (client: AuthClient): string | undefined => client.auth["storageKey"];

export async function readStoredSession(client: AuthClient): Promise<Session | null> {
  try {
    const key = keyOf(client);
    const raw = key ? await authStorage.getItem(key) : null;
    const value = raw ? (JSON.parse(raw) as Partial<Session>) : null;
    return value?.access_token && value.refresh_token && value.user?.id ? (value as Session) : null;
  } catch {
    return null;
  }
}

export async function clearStoredSession(client: AuthClient): Promise<void> {
  const key = keyOf(client);
  if (key) await authStorage.removeItem(key);
}

/**
 * Whether a stored session still owes its second factor, from the session itself: the level it was
 * issued at, and the authenticators on the account. Throws when that can't be told, so the app stays
 * closed. The database checks the level again on every read.
 */
export function storedMfaRequired(session: Session): boolean {
  const payload = (session.access_token.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/");
  // Tokens leave out the "=" padding, which atob may insist on.
  const { aal } = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="))) as { aal?: unknown };
  if (aal !== "aal1" && aal !== "aal2") throw new Error("Could not check sign-in assurance");
  return aal === "aal1" && (session.user.factors ?? []).some((factor) => factor.status === "verified");
}

/**
 * The auth client takes any 4xx answer to a token refresh as a refusal and forgets the session.
 * "Too many requests", a timeout, or a hotel Wi-Fi sign-in page is not the server refusing this
 * person, so those are handed over as "try again later" instead.
 */
export function keepSessionFetch(send: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await send(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("grant_type=refresh_token") || response.status < 400 || response.status >= 500) return response;
    const answered = (response.headers.get("content-type") ?? "").includes("json");
    if (answered && response.status !== 429 && response.status !== 408) return response;
    return new Response("{}", { status: 503, headers: { "content-type": "application/json" } });
  };
}

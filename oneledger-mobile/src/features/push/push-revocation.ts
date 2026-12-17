import { config, isConfigured } from "@/lib/config";
import { deviceStore } from "@/lib/device-store";
import { withTimeout } from "@/lib/with-timeout";

// Push registrations this phone still has to remove from the server.
//
// Someone can sign out with no connection, or the server can end their session first. Either
// way nobody is signed in when the phone gets back online, so the removal cannot rely on a
// session: it presents the token and a secret made at registration (revoke_push_device).
// The list lives in the secure store and survives restarts. Registering again replaces the
// secret on the server, so a late removal never switches off the next person's alerts.

const KEY = "push.revoke";
const MAX = 10;
const TIMEOUT_MS = 8_000;

export type PushRegistration = { token: string; secret: string };

const same = (a: PushRegistration, b: PushRegistration) => a.token === b.token && a.secret === b.secret;

// Registrations being made right now: not to be removed until we know how they ended.
const inFlight = new Set<string>();

let chain: Promise<unknown> = Promise.resolve();
/** List changes run one after another; the network is never waited for in here. */
function change<T>(work: () => Promise<T>): Promise<T> {
  const next = chain.then(work, work);
  chain = next.catch(() => undefined);
  return next;
}

async function read(): Promise<PushRegistration[]> {
  const raw = await deviceStore.get(KEY);
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list)
      ? list.filter((r): r is PushRegistration => typeof r?.token === "string" && typeof r?.secret === "string")
      : [];
  } catch {
    return [];
  }
}

const write = (list: PushRegistration[]) =>
  list.length === 0 ? deviceStore.remove(KEY) : deviceStore.set(KEY, JSON.stringify(list));

const forget = (entry: PushRegistration) =>
  change(async () => write((await read()).filter((r) => !same(r, entry))));

/** Remembers a registration to remove. Never throws. */
export async function queuePushRevocation(entry: PushRegistration): Promise<void> {
  await change(async () => write([...(await read()).filter((r) => !same(r, entry)), entry].slice(-MAX))).catch(() => undefined);
}

/**
 * Runs a registration whose outcome may never reach us. The entry is listed for removal
 * before the request and taken off only once `run` reports success.
 */
export async function withUnconfirmedRegistration(
  entry: PushRegistration,
  run: () => Promise<boolean>,
): Promise<boolean> {
  inFlight.add(entry.secret);
  try {
    await queuePushRevocation(entry);
    const ok = await run();
    if (ok) await forget(entry);
    return ok;
  } finally {
    inFlight.delete(entry.secret);
  }
}

async function revoke(entry: PushRegistration): Promise<boolean> {
  // Deliberately not the Supabase client: this must not carry, or need, anyone's session.
  const response = await withTimeout(
    (signal) =>
      fetch(`${config.supabaseUrl}/rest/v1/rpc/revoke_push_device`, {
        method: "POST",
        headers: { apikey: config.supabaseAnonKey, "Content-Type": "application/json" },
        body: JSON.stringify({ p_token: entry.token, p_secret: entry.secret }),
        signal,
      }),
    TIMEOUT_MS,
  );
  // 400: the server will never accept this entry. Anything else may work later.
  return response.ok || response.status === 400;
}

let running: Promise<void> | null = null;

/** Tries every waiting removal once. Never throws; what fails stays listed. */
export function flushPushRevocations(): Promise<void> {
  running ??= (async () => {
    try {
      if (!isConfigured) return;
      for (const entry of await change(read)) {
        if (inFlight.has(entry.secret)) continue;
        if (await revoke(entry).catch(() => false)) await forget(entry);
      }
    } catch {
      // Secure store unavailable: the next launch tries again.
    } finally {
      running = null;
    }
  })();
  return running;
}

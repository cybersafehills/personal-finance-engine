import * as Crypto from "expo-crypto";
import * as SQLite from "expo-sqlite";

import { deviceStore } from "@/lib/device-store";

import { migrate } from "./migrations";
import { summarizeOutbox, unsentCount } from "./outbox";
import { createSqlDb, type SqlDb } from "./sql";

// The encrypted on-device database, one per signed-in user.
//
//  - Encryption: SQLCipher (expo-sqlite config plugin `useSQLCipher`). If the
//    running binary does not include it (Expo Go, or a build that predates the
//    plugin) we REFUSE to open: financial data is never written unencrypted.
//    The app then runs online-only exactly as before.
//  - Key: 32 random bytes, generated on first use, kept in the Keychain /
//    Keystore (this-device-only, never in backups) and never stored beside the
//    database.
//  - Isolation: the file name is derived from the user id, so one account can
//    never open another's data; there is no shared "cache".

export class OfflineUnavailableError extends Error {
  constructor(readonly reason: "no_encryption" | "key_lost" | "open_failed", message: string) {
    super(message);
  }
}

async function userSlug(userId: string): Promise<string> {
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `ol-offline:${userId}`);
  return digest.slice(0, 24);
}

async function getOrCreateKey(slug: string): Promise<{ key: string; created: boolean }> {
  const name = keyOf(slug);
  const existing = await deviceStore.get(name);
  if (existing) return { key: existing, created: false };
  const bytes = await Crypto.getRandomBytesAsync(32);
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  await deviceStore.set(name, key);
  return { key, created: true };
}

export type OpenedDb = { db: SqlDb; close(): Promise<void>; slug: string };

// One thing at a time per user: a database is never opened while it is being removed.
const queues = new Map<string, Promise<unknown>>();
function inTurn<T>(slug: string, run: () => Promise<T>): Promise<T> {
  const next = (queues.get(slug) ?? Promise.resolve()).then(run, run);
  queues.set(slug, next.catch(() => undefined));
  return next;
}

/** Databases open now. An open file can't be deleted, so removal closes these first. */
const live = new Map<string, Set<OpenedDb>>();

const fileOf = (slug: string) => `ol-${slug}.db`;
const keyOf = (slug: string) => `ol.offline.key.${slug}`;
/** Whether this phone still holds the key to a user's offline database. */
export const hasOfflineKey = async (userId: string): Promise<boolean> => (await deviceStore.get(keyOf(await userSlug(userId)))) !== null;
/** Set while a removal is unfinished: what is left can't be read any more and must go before a new start. */
const wipeOf = (slug: string) => `ol.offline.wipe.${slug}`;

async function deleteFile(slug: string): Promise<void> {
  try {
    await SQLite.deleteDatabaseAsync(fileOf(slug));
  } catch (error) {
    if (!/not found|does not exist/i.test(String(error))) throw error;
  }
  await deviceStore.remove(wipeOf(slug));
}

export async function openUserDatabase(userId: string): Promise<OpenedDb> {
  const slug = await userSlug(userId);
  return inTurn(slug, () => openSlug(slug));
}

async function openSlug(slug: string): Promise<OpenedDb> {
  const file = fileOf(slug);
  if ((await deviceStore.get(wipeOf(slug))) === "1") {
    await deleteFile(slug).catch(() => { throw new OfflineUnavailableError("open_failed", "The last account's local storage could not be removed yet."); });
  }
  const { key, created } = await getOrCreateKey(slug);

  const open = async () => {
    const native = await SQLite.openDatabaseAsync(file);
    // `PRAGMA cipher_version` returns a row only when SQLCipher is linked.
    const cipher = await native.getFirstAsync<{ cipher_version: string }>("PRAGMA cipher_version");
    if (cipher == null) {
      await native.closeAsync();
      throw new OfflineUnavailableError(
        "no_encryption",
        "This build has no database encryption, so offline storage is switched off.",
      );
    }
    try {
      await native.execAsync(`PRAGMA key = "x'${key}'"`);
      // Reading the schema proves the key is right (a wrong key reads as "not a database").
      await native.getAllAsync("SELECT count(*) FROM sqlite_master");
      await native.execAsync("PRAGMA journal_mode = WAL");
    } catch (error) {
      await native.closeAsync().catch(() => undefined);
      throw error;
    }
    return native;
  };

  let native: SQLite.SQLiteDatabase;
  try {
    native = await open();
  } catch (error) {
    if (error instanceof OfflineUnavailableError) throw error;
    // A storage error may be temporary. Never delete unreadable financial data:
    // it may contain unsynced changes that cannot be downloaded from the server.
    throw new OfflineUnavailableError(created ? "open_failed" : "key_lost", "Local storage could not be opened. Existing data has been preserved.");
  }

  const db = createSqlDb({
    exec: (sql) => native.execAsync(sql),
    run: async (sql, params) => void (await native.runAsync(sql, params)),
    all: (sql, params) => native.getAllAsync(sql, params),
  });
  try { await migrate(db); }
  catch (error) { await native.closeAsync().catch(() => undefined); throw error; }
  let closing: Promise<void> | null = null;
  const handle: OpenedDb = {
    db,
    slug,
    close: () => (closing ??= native.closeAsync().finally(() => { live.get(slug)?.delete(handle); })),
  };
  live.set(slug, (live.get(slug) ?? new Set()).add(handle));
  return handle;
}

async function countIn(slug: string): Promise<number> {
  const [open] = live.get(slug) ?? [];
  const handle = open ?? (await openSlug(slug));
  try {
    return unsentCount(await summarizeOutbox(handle.db));
  } finally {
    if (!open) await handle.close();
  }
}

/** Entries saved on this phone that the server does not have. Throws when they can't be counted. */
export async function countUnsent(userId: string): Promise<number> {
  const slug = await userSlug(userId);
  return inTurn(slug, () => countIn(slug));
}

/**
 * Removes a user's local database and its key. Refuses (false) when more than `losing` unsent
 * entries would go with it, so nothing disappears that the person did not agree to lose.
 */
export async function destroyUserDatabase(userId: string, losing: number): Promise<boolean> {
  const slug = await userSlug(userId);
  return inTurn(slug, async () => {
    // Whoever had it open has gone; closing first also means the count below is not cut short.
    await Promise.all([...(live.get(slug) ?? [])].map((handle) => handle.close().catch(() => undefined)));
    if (losing !== Infinity && (await countIn(slug)) > losing) return false;
    await deviceStore.set(wipeOf(slug), "1");
    // Without its key the file is unreadable, even if deleting it has to wait for the next start.
    await deviceStore.remove(keyOf(slug));
    await deleteFile(slug).catch(() => undefined);
    return true;
  });
}

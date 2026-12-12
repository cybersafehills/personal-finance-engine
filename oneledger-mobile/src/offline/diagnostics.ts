import { LOCAL_SCHEMA_VERSION } from "./migrations";
import { getCursor } from "./local-store";
import type { SqlDb } from "./sql";
import { TX_STREAM } from "./sync-engine";

// Read-only facts about this phone's offline storage, for the Sync screen and for
// device testing. Counts and codes only: no amounts, names or payloads.

export type UnavailableReason = "no_encryption" | "key_lost" | "open_failed";

/** Stable short code a tester can read out, plus the sentence the user sees. */
export function describeUnavailable(reason: UnavailableReason | null): { code: string; detail: string } {
  switch (reason) {
    case "no_encryption":
      return { code: "no_encryption", detail: "This build has no encrypted offline storage. Stay connected to save changes." };
    case "key_lost":
      return {
        code: "key_lost",
        detail: "Offline storage couldn't be unlocked. Existing local data has been preserved. Restart the app to try again; stay online meanwhile.",
      };
    default:
      return {
        code: "open_failed",
        detail: "Offline storage couldn't be opened. Existing local data has been preserved. Restart the app to try again; stay online meanwhile.",
      };
  }
}

export type StorageDiagnostics = {
  schemaVersion: number;
  expectedSchemaVersion: number;
  outbox: Record<string, number>;
  transactionsBySyncState: Record<string, number>;
  firstDownloadComplete: boolean;
  lastSyncedAt: string | null;
};

export async function collectStorageDiagnostics(db: SqlDb): Promise<StorageDiagnostics> {
  const version = await db.get<{ user_version: number }>("PRAGMA user_version");
  const outbox = await db.all<{ state: string; n: number }>("SELECT state, COUNT(*) AS n FROM outbox GROUP BY state");
  const txs = await db.all<{ sync_state: string; n: number }>("SELECT sync_state, COUNT(*) AS n FROM transactions GROUP BY sync_state");
  const cursor = await getCursor(db, TX_STREAM);
  return {
    schemaVersion: version?.user_version ?? 0,
    expectedSchemaVersion: LOCAL_SCHEMA_VERSION,
    outbox: Object.fromEntries(outbox.map((r) => [r.state, r.n])),
    transactionsBySyncState: Object.fromEntries(txs.map((r) => [r.sync_state, r.n])),
    firstDownloadComplete: cursor.complete,
    lastSyncedAt: cursor.lastSyncedAt,
  };
}

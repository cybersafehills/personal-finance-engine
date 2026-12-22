import type { ManualAccount } from "@/features/manual/input";

import { applyServerPage, getCursor, listSyncedIds, markPullComplete, removeMissing, upsertAccounts, type ServerTransaction } from "./local-store";
import {
  completeOp,
  holdConflict,
  holdOp,
  markInFlight,
  nextEligible,
  recoverInFlight,
  releaseOp,
  scheduleRetry,
  type OutboxOp,
} from "./outbox";
import { backoffDelayMs, MAX_SERVER_ATTEMPTS, TransportError } from "./retry";
import type { SqlDb } from "./sql";

export const TX_STREAM = "transactions";
/** When the device last checked for records the server no longer has. */
export const PRESENCE_STREAM = "transactions_presence";
export const PRESENCE_INTERVAL_MS = 15 * 60_000;
/** The most ids sync_visible_transaction_ids answers for at once. */
export const PRESENCE_BATCH = 500;
export const PAGE_SIZE = 200;
/** Re-read slightly before the cursor so a row committed late (older updated_at) is not missed. Upserts are idempotent. */
export const CURSOR_OVERLAP_MS = 2 * 60_000;
const MAX_PULL_PAGES = 500;

export interface SyncTransport {
  /** Throws TransportError. `replayed` means the server had already applied this op_id. */
  applyOp(op: OutboxOp): Promise<
    | { status: "applied" | "replayed"; serverUpdatedAt: string | null }
    | { status: "conflict"; server: unknown }
  >;
  fetchChanges(after: { updatedAt: string | null; id: string | null }, limit: number): Promise<ServerTransaction[]>;
  /** Which of these (at most PRESENCE_BATCH) the server still has and this person may see. */
  fetchVisibleIds(ids: string[]): Promise<string[]>;
  fetchAccounts(): Promise<ManualAccount[]>;
}

export type SyncReport = {
  pushed: number;
  replayed: number;
  rejected: number;
  conflicts: number;
  retrying: number;
  pulled: number;
  /** Records taken off this device because the server no longer has them. */
  removed: number;
  stoppedFor: "offline" | "auth" | "error" | "cancelled" | null;
};

export type SyncDeps = {
  db: SqlDb;
  transport: SyncTransport;
  now?: () => number;
  random?: () => number;
  /** Ignore retry timers (used when connectivity has just returned or the user taps Retry). */
  ignoreBackoff?: boolean;
  /** Stops an old account's run before it can start more work under a new session. */
  isActive?: () => boolean;
};

const running = new WeakMap<SqlDb, Promise<SyncReport>>();

/** Single-flight: overlapping triggers (launch + foreground + connectivity) share one run. */
export function runSync(deps: SyncDeps): Promise<SyncReport> {
  let task = running.get(deps.db);
  if (!task) {
    task = syncOnce(deps).finally(() => {
      running.delete(deps.db);
    });
    running.set(deps.db, task);
  }
  return task;
}

async function syncOnce(deps: SyncDeps): Promise<SyncReport> {
  const { db, transport } = deps;
  const now = deps.now ?? Date.now;
  const random = deps.random ?? Math.random;
  const report: SyncReport = { pushed: 0, replayed: 0, rejected: 0, conflicts: 0, retrying: 0, pulled: 0, removed: 0, stoppedFor: null };
  const cancelled = () => {
    if (deps.isActive?.() !== false) return false;
    report.stoppedFor = "cancelled";
    return true;
  };

  if (cancelled()) return report;
  await recoverInFlight(db);

  // ---- Push: oldest first, dependencies respected, stop on offline/auth. ----
  for (;;) {
    if (cancelled()) return report;
    const op = await nextEligible(db, now(), deps.ignoreBackoff === true);
    if (cancelled()) return report;
    if (!op) break;
    await markInFlight(db, op);
    try {
      if (cancelled()) return report;
      const result = await transport.applyOp(op);
      if (cancelled()) return report;
      if (result.status === "conflict") {
        await holdConflict(db, op, result.server);
        report.conflicts += 1;
        continue;
      }
      await completeOp(db, op, result.serverUpdatedAt);
      report.pushed += 1;
      if (result.status === "replayed") report.replayed += 1;
    } catch (error) {
      if (cancelled()) return report;
      const failure = error instanceof TransportError ? error : new TransportError("server", "server_error");
      if (failure.kind === "network") {
        // Not the operation's fault: no attempt is counted. Stop and wait for connectivity.
        await scheduleRetry(db, op, { delayMs: backoffDelayMs(op.attempts, random), nowMs: now(), countAttempt: false, code: failure.code });
        report.retrying += 1;
        report.stoppedFor = "offline";
        return report;
      }
      if (failure.kind === "auth") {
        await releaseOp(db, op);
        report.stoppedFor = "auth";
        return report;
      }
      if (failure.kind === "server") {
        if (op.attempts + 1 >= MAX_SERVER_ATTEMPTS) {
          await holdOp(db, op, "stalled", failure.code);
          report.rejected += 1;
        } else {
          await scheduleRetry(db, op, { delayMs: backoffDelayMs(op.attempts + 1, random), nowMs: now(), countAttempt: true, code: failure.code });
          report.retrying += 1;
        }
        continue;
      }
      // permanent | conflict: keep the record, stop auto-retrying, ask the user.
      await holdOp(db, op, "rejected", failure.code);
      report.rejected += 1;
    }
  }

  // ---- Pull: accounts, then incremental transaction changes. ----
  try {
    if (cancelled()) return report;
    const accounts = await transport.fetchAccounts();
    if (cancelled()) return report;
    await upsertAccounts(db, accounts);

    const cursor = await getCursor(db, TX_STREAM);
    let after = {
      updatedAt: cursor.updatedAt ? new Date(Date.parse(cursor.updatedAt) - CURSOR_OVERLAP_MS).toISOString() : null,
      id: null as string | null,
    };
    for (let page = 0; page < MAX_PULL_PAGES; page++) {
      if (cancelled()) return report;
      const rows = await transport.fetchChanges(after, PAGE_SIZE);
      if (cancelled()) return report;
      const nowIso = new Date(now()).toISOString();
      await applyServerPage(db, TX_STREAM, rows, nowIso, { advanceCursor: true });
      report.pulled += rows.length;
      if (rows.length < PAGE_SIZE) break;
      const last = rows[rows.length - 1];
      after = { updatedAt: last.updated_at, id: last.id };
    }
    if (cancelled()) return report;
    await markPullComplete(db, TX_STREAM, new Date(now()).toISOString());

    // ---- Presence: the change feed cannot report a deleted record. ----
    const checkedAt = Date.parse((await getCursor(db, PRESENCE_STREAM)).lastSyncedAt ?? "");
    const age = now() - checkedAt;
    if (!(age >= 0 && age < PRESENCE_INTERVAL_MS)) {
      const held = await listSyncedIds(db);
      const missing: string[] = [];
      for (let i = 0; i < held.length; i += PRESENCE_BATCH) {
        if (cancelled()) return report;
        const batch = held.slice(i, i + PRESENCE_BATCH);
        const visible = new Set(await transport.fetchVisibleIds(batch));
        missing.push(...batch.filter((id) => !visible.has(id)));
      }
      if (cancelled()) return report;
      // Only after every batch answered: a failed check removes nothing.
      report.removed = await removeMissing(db, missing);
      await markPullComplete(db, PRESENCE_STREAM, new Date(now()).toISOString());
    }
  } catch (error) {
    const failure = error instanceof TransportError ? error : null;
    report.stoppedFor = failure?.kind === "network" ? "offline" : failure?.kind === "auth" ? "auth" : "error";
  }
  return report;
}

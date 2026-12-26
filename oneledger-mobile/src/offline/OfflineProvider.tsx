import * as Crypto from "expo-crypto";
import * as Network from "expo-network";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";

import { refreshAppContent } from "@/features/app-content/refresh";
import { useSession } from "@/features/auth/SessionProvider";
import { syncServiceDirectory } from "@/features/ussd/queries";
import { useLocale } from "@/i18n";
import { config } from "@/lib/config";

import { describeUnavailable, type UnavailableReason } from "./diagnostics";
import { OfflineUnavailableError, openUserDatabase, type OpenedDb } from "./expo-db";
import { EMPTY_SUMMARY, OfflineContext, type OfflineValue } from "./offline-context";
import { getCursor } from "./local-store";
import { retryHeld, summarizeOutbox, type OutboxSummary } from "./outbox";
import { setLocalWriteHandler, setOfflineRuntime } from "./runtime";
import { deriveSyncStatus } from "./status";
import { runSync, TX_STREAM, type SyncReport } from "./sync-engine";
import { supabaseTransport } from "./transport";

// Owns the open local database for the signed-in user and decides WHEN to sync:
// when the app opens or comes back from the background, when a lost connection returns,
// after every local save, when the server announces a change (LiveUpdates), and on a timer
// only while changes are waiting. Moving between screens never syncs. Correctness never
// depends on any of those firing: every operation is durable and idempotent.
//
// A "quiet" sync is a background check nobody asked for: it never shows "Syncing" and a
// failed one raises no alarm.

const WAITING_POLL_MS = 30_000;

export function OfflineProvider({ children }: { children: ReactNode }) {
  const { session, mfaRequired } = useSession();
  // No local database or sync before the two-step code. Nothing is deleted.
  const userId = mfaRequired ? null : session?.user.id ?? null;

  const opened = useRef<OpenedDb | null>(null);
  const syncFlight = useRef<{ handle: OpenedDb; task: Promise<void> } | null>(null);
  const [available, setAvailable] = useState(false);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [summary, setSummary] = useState<OutboxSummary>(EMPTY_SUMMARY);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncFailed, setSyncFailed] = useState(false);
  const [unavailableReason, setUnavailableReason] = useState<UnavailableReason | null>(null);
  // The status words follow the chosen language, so the value is rebuilt when it changes.
  const locale = useLocale();

  const refreshCounts = useCallback(async () => {
    const handle = opened.current;
    if (!handle) return;
    const [counts, cursor] = await Promise.all([summarizeOutbox(handle.db), getCursor(handle.db, TX_STREAM)]);
    if (opened.current !== handle) return;
    setSummary(counts);
    setLastSyncedAt(cursor.lastSyncedAt);
  }, []);

  const syncNow = useCallback(
    (ignoreBackoff = true, quiet = false): Promise<void> => {
      const handle = opened.current;
      if (!handle) return Promise.resolve();
      if (!quiet) setSyncing(true);
      if (syncFlight.current?.handle === handle) return syncFlight.current.task;
      const flight = { handle, task: Promise.resolve() };
      syncFlight.current = flight;
      flight.task = (async () => {
        try {
          const report: SyncReport = await runSync({ db: handle.db, transport: supabaseTransport, ignoreBackoff, isActive: () => opened.current === handle });
          if (opened.current !== handle) return;
          setAuthNeeded(report.stoppedFor === "auth");
          setOnline(report.stoppedFor !== "offline");
          if (!quiet || report.stoppedFor !== "error") setSyncFailed(report.stoppedFor === "error");
          const complete = (await getCursor(handle.db, TX_STREAM)).complete;
          if (opened.current !== handle) return;
          if (userId && complete) setOfflineRuntime({ db: handle.db, userId, bootstrapped: true });
          // Launch, foreground and reconnect also bring the USSD codes and the published app content up to date.
          if (ignoreBackoff && report.stoppedFor !== "offline" && report.stoppedFor !== "auth") {
            void syncServiceDirectory();
            void refreshAppContent();
          }
        } catch {
          if (opened.current === handle && !quiet) setSyncFailed(true);
        } finally {
          if (syncFlight.current === flight) syncFlight.current = null;
          if (opened.current === handle) {
            setSyncing(false);
            await refreshCounts().catch(() => { if (opened.current === handle) setSyncFailed(true); });
          }
        }
      })();
      return flight.task;
    },
    [refreshCounts, userId],
  );

  // Open (and close) the database with the signed-in user. Switching accounts
  // closes the previous user's database before anything else renders.
  useEffect(() => {
    if (!userId || !config.supabaseUrl || config.offlineDisabled) return;
    let cancelled = false;
    (async () => {
      try {
        const handle = await openUserDatabase(userId);
        if (cancelled) {
          await handle.close();
          return;
        }
        opened.current = handle;
        const complete = (await getCursor(handle.db, TX_STREAM)).complete;
        if (cancelled || opened.current !== handle) return;
        setOfflineRuntime({ db: handle.db, userId, bootstrapped: complete });
        setAvailable(true);
        await refreshCounts();
        // The first sync waits for the Space too: see FirstSync.
      } catch (error) {
        // No encryption / unreadable store: stay online-only, never fall back to plaintext.
        if (cancelled) return;
        const why = describeUnavailable(error instanceof OfflineUnavailableError ? error.reason : null);
        setUnavailableReason(why.code as UnavailableReason);
        setOfflineRuntime(null);
        const handle = opened.current;
        opened.current = null;
        await handle?.close().catch(() => undefined);
        setAvailable(false);
      }
    })();
    return () => {
      cancelled = true;
      setOfflineRuntime(null);
      const handle = opened.current;
      opened.current = null;
      setAvailable(false);
      setSummary(EMPTY_SUMMARY);
      setLastSyncedAt(null);
      setAuthNeeded(false);
      setSyncFailed(false);
      setSyncing(false);
      setUnavailableReason(null);
      const flight = syncFlight.current?.handle === handle ? syncFlight.current.task : null;
      void Promise.resolve(flight).catch(() => undefined).then(() => handle?.close()).catch(() => undefined);
    };
  }, [userId, refreshCounts]);

  // Triggers: foreground, connectivity, and a poll while something is waiting.
  useEffect(() => {
    if (!available) return;
    // Control Centre, Face ID and system dialogs only make the app "inactive": not a return to it.
    let away = false;
    const appState = AppState.addEventListener("change", (s) => {
      if (s === "background") away = true;
      else if (s === "active" && away) {
        away = false;
        void syncNow(true);
      }
    });
    // The phone reports every change of signal or network. Only a connection that was lost and came back matters.
    let lost = false;
    const net = Network.addNetworkStateListener((state) => {
      setOnline(state.isConnected !== false);
      if (state.isConnected === false) lost = true;
      else if (state.isConnected && lost) {
        lost = false;
        void syncNow(true);
      }
    });
    void Network.getNetworkStateAsync().then((s) => { if (s.isConnected === false) lost = true; setOnline(s.isConnected !== false); }).catch(() => undefined);
    return () => {
      appState.remove();
      net.remove();
    };
  }, [available, syncNow]);

  useEffect(() => {
    if (!available) return;
    setLocalWriteHandler(() => {
      void refreshCounts().catch(() => setSyncFailed(true));
      void syncNow(false);
    });
    return () => setLocalWriteHandler(null);
  }, [available, refreshCounts, syncNow]);

  const waiting = summary.pending + summary.retrying + summary.inFlight;
  useEffect(() => {
    if (!available || waiting === 0) return;
    const timer = setInterval(() => void syncNow(false, true), WAITING_POLL_MS);
    return () => clearInterval(timer);
  }, [available, waiting, syncNow]);

  const syncOnDemand = useCallback(() => syncNow(true), [syncNow]);
  const syncAfterChange = useCallback(async (quiet = false) => {
    await syncFlight.current?.task.catch(() => undefined);
    await syncNow(true, quiet);
  }, [syncNow]);
  const value = useMemo<OfflineValue>(
    () => ({
      status: deriveSyncStatus({ available, online, syncing, summary, authNeeded, syncFailed, hasSynced: lastSyncedAt !== null,
        unavailableDetail: unavailableReason ? describeUnavailable(unavailableReason).detail : null }),
      summary,
      lastSyncedAt,
      available,
      unavailableReason,
      newId: () => Crypto.randomUUID(),
      notifyLocalWrite: () => {
        void refreshCounts().catch(() => setSyncFailed(true));
        void syncNow(false);
      },
      syncNow: syncOnDemand,
      syncAfterChange,
      retryHeldOps: async () => {
        if (opened.current) await retryHeld(opened.current.db);
        await syncNow(true);
      },
    }),
    [available, online, syncing, summary, authNeeded, syncFailed, unavailableReason, lastSyncedAt, refreshCounts, syncNow, syncOnDemand, syncAfterChange, locale],
  );

  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>;
}

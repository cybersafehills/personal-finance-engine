import { useCallback, useState } from "react";
import { View } from "react-native";

import { Button, Card, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import { HoldToConfirmButton } from "@/components/motion/HoldToConfirmButton";
import { captureSupported, getCaptureHealth } from "@/features/capture/capture";
import { healthDetail } from "@/features/capture/health-display";
import { syncErrorText, syncStatusText } from "@/features/sync/words";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { formatDateTime } from "@/lib/kigali-time";
import { formatRwf } from "@/lib/money";
import { collectStorageDiagnostics } from "@/offline/diagnostics";
import { discardRejected, listOutboxEntries, resolveConflict, type OutboxEntry } from "@/offline/outbox";
import { useOffline } from "@/offline/offline-context";
import { getOfflineRuntime } from "@/offline/runtime";
import { space } from "@/theme/tokens";

// Sync details: what is waiting, what is held, when it last synced, and the
// safe actions (retry; discard a refused entry). Messages are plain language and
// never include request contents.
export default function SyncDetails() {
  const m = useMessages();
  const words = m.connect.sync;
  const { status, summary, lastSyncedAt, syncNow, retryHeldOps, available, unavailableReason } = useOffline();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // `summary` is a dependency so the list reloads whenever the counts change.
  const load = useCallback(async (): Promise<OutboxEntry[]> => {
    const db = getOfflineRuntime()?.db;
    return db && summary ? listOutboxEntries(db) : [];
  }, [summary]);
  const { data, error, loading, refresh } = useQuery(load);
  const entries = data ?? [];
  // Money messages caught on this phone have their own native queue (content never
  // leaves native code); only counts are shown here.
  const loadCapture = useCallback(() => (captureSupported ? getCaptureHealth() : Promise.resolve(null)), []);
  const { data: capture } = useQuery(loadCapture);
  // Counts and codes only; nothing here contains amounts, names or request contents.
  const loadStorage = useCallback(async () => {
    const db = getOfflineRuntime()?.db;
    return db && summary ? collectStorageDiagnostics(db) : null;
  }, [summary]);
  const { data: storage } = useQuery(loadStorage);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await action();
      refresh();
    } catch {
      setProblem(words.actionFailed);
    } finally {
      setBusy(false);
    }
  }

  async function discard(opId: string) {
    const db = getOfflineRuntime()?.db;
    if (db) await run(async () => void (await discardRejected(db, opId)));
  }

  async function resolve(opId: string, choice: "keep_mine" | "use_server") {
    const db = getOfflineRuntime()?.db;
    if (!db) return;
    await run(async () => {
      await resolveConflict(db, opId, choice);
      if (choice === "keep_mine") await syncNow();
    });
  }

  return (
    <Screen>
      <ScreenHeader title={words.title} subtitle={syncStatusText(status.label)} />
      <Card style={{ gap: space[1] }}>
        <Text variant="body">{syncStatusText(status.detail)}</Text>
        <Text variant="caption" color="textMuted">
          {lastSyncedAt ? words.lastSynced(formatDateTime(lastSyncedAt)) : words.neverSynced}
        </Text>
        <Text variant="caption" color="textMuted">
          {words.counts(summary.pending + summary.retrying + summary.inFlight, summary.needsAttention, summary.conflicts)}
        </Text>
      </Card>
      <Card style={{ gap: space[1] }}>
        <Text variant="bodyStrong">{words.storage}</Text>
        <Text variant="caption" color="textMuted">
          {available ? words.storageOn : words.storageOff(unavailableReason ?? words.notOpened)}
        </Text>
        {storage ? (
          <Text variant="caption" color="textMuted">
            {words.database(storage.schemaVersion, storage.expectedSchemaVersion, storage.firstDownloadComplete)}
          </Text>
        ) : null}
      </Card>
      {problem ? <Text color="attention" accessibilityRole="alert">{problem}</Text> : null}

      {available ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
          <Button label={words.syncNow} loading={busy} onPress={() => run(syncNow)} />
          {summary.needsAttention > 0 ? (
            <Button label={words.retryHeld} variant="secondary" loading={busy} onPress={() => run(retryHeldOps)} />
          ) : null}
        </View>
      ) : null}

      {capture && capture.paired ? (
        <Card style={{ gap: space[1] }}>
          <Text variant="bodyStrong">{words.captureTitle}</Text>
          <Text variant="label" color={capture.deadCount > 0 ? "attention" : "textSecondary"}>
            {capture.deadCount > 0
              ? words.captureFailed(capture.deadCount, healthDetail(capture.detail))
              : capture.pendingCount > 0
                ? words.capturePending(capture.pendingCount)
                : words.caughtUp}
          </Text>
        </Card>
      ) : null}

      {error ? <Card><Text accessibilityRole="alert">{words.loadFailed}</Text><Button label={words.reload} onPress={refresh} /></Card> : loading ? <Text>{words.loading}</Text> : entries.length === 0 ? (
        <EmptyState title={available ? words.nothing : words.onlineOnly} description={available ? words.nothingDetail : words.onlineOnlyDetail} />
      ) : (
        entries.map((e) =>
          e.conflict ? (
            <Card key={e.opId} style={{ gap: space[1] }}>
              <Text variant="bodyStrong">{words.categoryFor(e.counterparty)}</Text>
              <Text variant="label" color="attention">
                {words.conflict}
              </Text>
              <Text variant="label">{words.yours(e.conflict.mine.category)}</Text>
              <Text variant="label">{words.theirs(e.conflict.server.category ?? words.uncategorized)}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
                <Button label={words.keepMine} loading={busy} onPress={() => resolve(e.opId, "keep_mine")} />
                <Button label={words.useTheirs} variant="secondary" loading={busy} onPress={() => resolve(e.opId, "use_server")} />
              </View>
            </Card>
          ) : (
          <Card key={e.opId} style={{ gap: space[1] }}>
            <Text variant="bodyStrong">
              {e.opType === "set_category" ? words.categoryFor(e.counterparty) : `${e.direction === "in" ? "+" : "−"}${e.amountRwf !== null ? formatRwf(e.amountRwf) : ""}${e.counterparty ? ` · ${e.counterparty}` : ""}`}
            </Text>
            <Text variant="caption" color={e.state === "rejected" || e.state === "stalled" ? "attention" : "textMuted"}>
              {e.state === "rejected" || e.state === "stalled"
                ? syncErrorText(e.lastError)
                : e.state === "retry"
                  ? words.willRetry
                  : e.state === "in_flight"
                    ? words.sending
                    : words.saved}
            </Text>
            {e.state === "rejected" || e.state === "stalled" ? (
              <HoldToConfirmButton
                label={words.discardEntry}
                disabled={busy}
                confirmation={{ title: words.discardTitle, message: words.discardMessage, confirmLabel: words.discardConfirm, cancelLabel: m.common.cancel }}
                onConfirm={() => discard(e.opId)}
              />
            ) : null}
          </Card>
          ),
        )
      )}
    </Screen>
  );
}

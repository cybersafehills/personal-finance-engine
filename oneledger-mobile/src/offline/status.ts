import { getMessages } from "@/i18n/messages";

import type { OutboxSummary } from "./outbox";

// What the sync indicator says. Pure so every state is tested. Words are looked up when the
// status is worked out, in the chosen language (the sync screen still matches the English).

export type SyncStatusKind = "unavailable" | "offline" | "syncing" | "attention" | "pending" | "synced";

export type SyncStatus = { kind: SyncStatusKind; label: string; detail: string };

export function deriveSyncStatus(input: {
  available: boolean;
  online: boolean;
  syncing: boolean;
  summary: OutboxSummary;
  authNeeded: boolean;
  syncFailed?: boolean;
  hasSynced?: boolean;
  unavailableDetail?: string | null;
}): SyncStatus {
  const { labels, details } = getMessages().connect.sync;
  const { summary } = input;
  const waiting = summary.pending + summary.inFlight + summary.retrying;
  if (!input.available) return { kind: "unavailable", label: labels.onlineOnly, detail: input.unavailableDetail ?? details.noOffline };
  if (summary.conflicts > 0 && !input.authNeeded) {
    return { kind: "attention", label: labels.decision, detail: details.conflicts(summary.conflicts) };
  }
  if (summary.needsAttention > 0 || input.authNeeded) {
    return {
      kind: "attention",
      label: input.authNeeded ? labels.signIn : labels.attention,
      detail: input.authNeeded ? details.signInAgain : details.notSent(summary.needsAttention),
    };
  }
  if (!input.online) {
    return {
      kind: "offline",
      label: waiting > 0 ? labels.offlineSaved(waiting) : labels.offline,
      detail: waiting > 0 ? details.offlineSaved : details.offlineEmpty,
    };
  }
  if (input.syncing) return { kind: "syncing", label: labels.syncing, detail: details.syncing };
  if (input.syncFailed) return { kind: "attention", label: labels.failed, detail: details.failed };
  if (waiting > 0) return { kind: "pending", label: labels.toSync(waiting), detail: details.waiting };
  if (input.hasSynced === false) return { kind: "pending", label: labels.first, detail: details.first };
  return { kind: "synced", label: labels.upToDate, detail: details.upToDate };
}

/** Plain-language reason for a held operation, in the chosen language. Never includes payload contents. */
export function explainError(code: string | null): string {
  const words = getMessages().connect.sync.errors;
  switch (code) {
    case "invalid_time":
      return words.invalidTime;
    case "not_found_or_forbidden":
      return words.forbidden;
    case "entity_exists":
    case "op_id_conflict":
      return words.clash;
    case "invalid_amount":
    case "invalid_fee":
    case "invalid_text":
    case "invalid_transaction_type":
    case "invalid_direction":
    case "invalid_payload":
      return words.invalid;
    case "server_error":
    case "unexpected_response":
      return words.server;
    default:
      return code && code.startsWith("server_") ? words.server : words.other;
  }
}

import { getMessages } from "@/i18n/messages";

// Local balance honesty. Three different things, never blended silently:
//
//   confirmedRwf   the provider's own figure: balance_after on the newest
//                  transaction the server has that carries one.
//   pendingEffect  the effect of changes recorded on this device that the
//                  server has not acknowledged yet (each counted exactly once).
//   estimatedRwf   confirmed + pending: a local ESTIMATE, labelled as such. It
//                  is not what the bank or mobile-money provider holds.
//
// Unsynced manual entries never carry balance_after, so they can only move the
// estimate, not the confirmed figure.

export type BalanceTx = {
  id: string;
  occurred_at: string;
  balance_after_rwf: number | null;
  principal_effect_rwf: number | null;
  fee_effect_rwf: number | null;
  settlement_state: string | null;
  sync_state: string;
  /** Set once the server has this record, even while an edit to it still waits. */
  server_updated_at?: string | null;
  dedupe_state?: string;
};

export type LocalBalance = {
  confirmedRwf: number | null;
  confirmedAsOfIso: string | null;
  pendingEffectRwf: number;
  pendingCount: number;
  estimatedRwf: number | null;
  /** True when the estimate includes changes the server has not confirmed. */
  includesUnsynced: boolean;
};

const UNSYNCED = new Set(["local_only", "pending", "syncing", "conflict", "failed"]);

/**
 * Whether the server already counts this record's money. A category edit marks
 * a downloaded record as waiting again, but its amount is already in the
 * provider's figure: counting it as pending would add it a second time.
 */
export function serverHasRecord(row: Pick<BalanceTx, "sync_state" | "server_updated_at">): boolean {
  return row.sync_state === "synced" || (UNSYNCED.has(row.sync_state) && !!row.server_updated_at);
}

export function computeLocalBalance(rows: BalanceTx[], nowMs: number = Date.now()): LocalBalance {
  let confirmed: BalanceTx | null = null;
  let pendingEffect = 0n;
  let unresolved = false;
  let pendingCount = 0;
  const seen = new Set<string>();

  for (const row of rows) {
    if (seen.has(row.id) || row.dedupe_state === "merged") continue; // a row is never counted twice
    seen.add(row.id);
    const known = serverHasRecord(row);
    if (UNSYNCED.has(row.sync_state) && !known) {
      // Refused (failed) entries are shown but are NOT part of the estimate.
      if (row.sync_state !== "failed" && row.settlement_state === "settled") {
        const occurred = Date.parse(row.occurred_at);
        if (!Number.isFinite(occurred) || occurred > nowMs) unresolved = true;
        if (Number.isSafeInteger(row.principal_effect_rwf) && Number.isSafeInteger(row.fee_effect_rwf)) {
          pendingEffect += BigInt(row.principal_effect_rwf!) + BigInt(row.fee_effect_rwf!);
        } else unresolved = true;
        pendingCount += 1;
      }
    } else if (known && row.settlement_state === "settled" &&
      row.balance_after_rwf !== null && Number.isSafeInteger(row.balance_after_rwf) &&
      Number.isFinite(Date.parse(row.occurred_at)) && Date.parse(row.occurred_at) <= nowMs) {
      if (!confirmed || Date.parse(row.occurred_at) > Date.parse(confirmed.occurred_at)) confirmed = row;
    }
  }

  // Provider timestamps need not establish an order within the same instant.
  // Contradictory observations cannot be resolved by array/query order.
  if (confirmed) {
    const time = Date.parse(confirmed.occurred_at);
    if (rows.some(row => row.id !== confirmed!.id && row.dedupe_state !== "merged" &&
      serverHasRecord(row) && row.settlement_state === "settled" &&
      Date.parse(row.occurred_at) === time && row.balance_after_rwf !== null &&
      Number.isSafeInteger(row.balance_after_rwf) && row.balance_after_rwf !== confirmed!.balance_after_rwf)) {
      confirmed = null;
      unresolved = true;
    }
  }
  const confirmedRwf = confirmed?.balance_after_rwf ?? null;
  // Synced transactions newer than the observation also change the estimate.
  // They must never be silently omitted just because their SMS lacked a balance.
  let laterEffect = 0n;
  const laterSeen = new Set<string>();
  if (confirmed) for (const row of rows) {
    if (laterSeen.has(row.id) || row.dedupe_state === "merged") continue;
    laterSeen.add(row.id);
    if (!serverHasRecord(row)) continue;
    const occurred = Date.parse(row.occurred_at);
    if (!Number.isFinite(occurred) || occurred > nowMs) { unresolved = true; continue; }
    const baselineTime = Date.parse(confirmed.occurred_at);
    if (occurred < baselineTime || row.id === confirmed.id) continue;
    if (occurred === baselineTime) {
      // No sequence number proves whether another effect is in the observation.
      if (row.settlement_state !== "failed" && row.settlement_state !== "reversed" &&
        (row.settlement_state !== "settled" || row.principal_effect_rwf !== 0 || row.fee_effect_rwf !== 0)) unresolved = true;
      continue;
    }
    if (row.settlement_state === "failed" || row.settlement_state === "reversed") continue;
    if (row.settlement_state !== "settled" || !Number.isSafeInteger(row.principal_effect_rwf) || !Number.isSafeInteger(row.fee_effect_rwf)) {
      unresolved = true;
      continue;
    }
    laterEffect += BigInt(row.principal_effect_rwf!) + BigInt(row.fee_effect_rwf!);
  }
  const estimate = confirmedRwf === null ? null : BigInt(confirmedRwf) + laterEffect + pendingEffect;
  const limit = BigInt(Number.MAX_SAFE_INTEGER);
  if (pendingEffect > limit || pendingEffect < -limit) throw new RangeError("unsafe_money");
  return {
    confirmedRwf,
    confirmedAsOfIso: confirmed?.occurred_at ?? null,
    pendingEffectRwf: Number(pendingEffect),
    pendingCount,
    estimatedRwf: unresolved || estimate === null || estimate > limit || estimate < -limit ? null : Number(estimate),
    includesUnsynced: pendingCount > 0,
  };
}

export type Freshness = {
  label: string;
  /** Whether figures may be missing server-side changes or include local ones. */
  caveat: "none" | "includes_unsynced" | "may_be_stale" | "never_synced";
};

/** How to describe the dataset behind any locally computed figure. */
export function describeFreshness(input: {
  lastSyncedAtIso: string | null;
  unsyncedCount: number;
  nowMs: number;
  staleAfterMs?: number;
}): Freshness {
  const words = getMessages().account.freshness;
  const stale = input.staleAfterMs ?? 24 * 60 * 60_000;
  if (!input.lastSyncedAtIso) return { label: words.never, caveat: "never_synced" };
  const age = input.nowMs - Date.parse(input.lastSyncedAtIso);
  if (input.unsyncedCount > 0) {
    return { label: words.includes(input.unsyncedCount), caveat: "includes_unsynced" };
  }
  if (!Number.isFinite(age) || !Number.isFinite(stale) || stale < 0 || age < 0 || age > stale) return { label: words.stale, caveat: "may_be_stale" };
  return { label: words.upToDate, caveat: "none" };
}

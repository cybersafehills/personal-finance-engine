import { supabase } from "@/api/supabase";
import { kigaliDateKey } from "@/lib/kigali-time";
import type { SqlDb } from "@/offline/sql";

import type { ManualTransactionArgs } from "./input";

// Before a typed entry is saved: is the same payment already here from a
// message or a statement? Only a hint, so a failed or slow check never stops
// the save. The database makes the same check after every save
// (flag_similar_transaction) and offers the pair in the Inbox, which also
// covers a message that arrives later.

export type SimilarEntry = { id: string; counterparty: string | null; source: string; occurredAt: string };

const HOUR_MS = 60 * 60_000;
const CHECK_TIMEOUT_MS = 4000;
const MAX_SHOWN = 3;

/** People type rough times ("yesterday", or a day with no time): the same Kigali day, or within 12 hours. */
function closeInTime(a: string, b: string): boolean {
  return Math.abs(Date.parse(a) - Date.parse(b)) <= 12 * HOUR_MS || kigaliDateKey(a) === kigaliDateKey(b);
}

async function candidates(args: ManualTransactionArgs, db: SqlDb | null): Promise<SimilarEntry[]> {
  const at = Date.parse(args.p_occurred_at);
  const from = new Date(at - 24 * HOUR_MS).toISOString();
  const to = new Date(at + 24 * HOUR_MS).toISOString();
  if (db) {
    return db.all<SimilarEntry>(
      `SELECT id, counterparty_name AS counterparty, source, occurred_at AS occurredAt FROM transactions
       WHERE account_id = ? AND direction = ? AND amount_rwf = ? AND source <> 'manual' AND status = 'success'
         AND dedupe_state IN ('unique', 'possible_duplicate') AND occurred_at >= ? AND occurred_at <= ?`,
      [args.p_account_id, args.p_direction, args.p_amount_minor, from, to],
    );
  }
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("transactions")
    .select("id, counterparty_name, source, occurred_at")
    .eq("account_id", args.p_account_id)
    .eq("direction", args.p_direction)
    .eq("amount_rwf", args.p_amount_minor)
    .neq("source", "manual")
    .eq("status", "success")
    .in("dedupe_state", ["unique", "possible_duplicate"])
    .gte("occurred_at", from)
    .lte("occurred_at", to);
  if (error) return [];
  return ((data ?? []) as { id: string; counterparty_name: string | null; source: string; occurred_at: string }[]).map((row) => ({
    id: row.id,
    counterparty: row.counterparty_name,
    source: row.source,
    occurredAt: row.occurred_at,
  }));
}

/** Recorded entries that may be the one being typed, nearest in time first. Never throws. */
export async function findSimilarEntries(args: ManualTransactionArgs, db: SqlDb | null): Promise<SimilarEntry[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const found = await Promise.race([
      candidates(args, db),
      new Promise<SimilarEntry[]>((resolve) => {
        timer = setTimeout(() => resolve([]), CHECK_TIMEOUT_MS);
      }),
    ]);
    const distance = (entry: SimilarEntry) => Math.abs(Date.parse(entry.occurredAt) - Date.parse(args.p_occurred_at));
    return found
      .filter((entry) => closeInTime(entry.occurredAt, args.p_occurred_at))
      .sort((a, b) => distance(a) - distance(b))
      .slice(0, MAX_SHOWN);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

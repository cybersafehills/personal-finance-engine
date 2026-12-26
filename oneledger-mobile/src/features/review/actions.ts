import { planLimitOutcome, planLimitText } from "@/features/plan/limit-message";
import { getMessages } from "@/i18n/messages";
import { supabase } from "@/api/supabase";
import { getLocalTransaction, setCategoryLocally } from "@/offline/local-store";
import { localWritten, readableDb } from "@/offline/runtime";
import { getNewId } from "@/offline/ids";

// Review-queue decisions. These are the same database functions the web's
// server actions call (web/app/transactions/review/actions.ts), run as the
// signed-in user: the database checks workspace membership itself, so the
// app needs no server route and cannot do more than the user already can.
// Both are idempotent enough to retry; a repeat just reports not-found.

/** Thrown when a decision could not be saved. The message is user-safe. */
export class ReviewActionError extends Error {}

type RpcName =
  | "confirm_transaction_category"
  | "dismiss_suggested_category"
  | "dismiss_possible_duplicate"
  | "merge_duplicate_transaction";

async function callRpc(fn: RpcName, args: Record<string, string>) {
  if (!supabase) throw new ReviewActionError(getMessages().common.notConnected);
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    throw new ReviewActionError(
      error.message.includes("not_found_or_forbidden")
        ? getMessages().activity.inbox.cannotChange
        : getMessages().activity.inbox.saveFailedConnection,
    );
  }
}

/**
 * Saves a category on the device and queues it (offline-capable). Returns false
 * when the device copy isn't in use or doesn't hold this row, so callers fall
 * back to the server path exactly as before.
 */
async function queueCategory(transactionId: string, pick: (row: { category: string | null; subcategory: string | null; suggested_category: string | null }) => { category: string; subcategory: string | null } | null): Promise<boolean> {
  const db = readableDb();
  if (!db) return false;
  const row = await getLocalTransaction(db, transactionId);
  if (!row) return false;
  const chosen = pick(row);
  if (!chosen) return false;
  await setCategoryLocally(db, { transactionId, category: chosen.category, subcategory: chosen.subcategory, opId: getNewId(), nowIso: new Date().toISOString() });
  localWritten();
  return true;
}

/** Accept the suggested (or automatic) category as a manual decision. */
export async function confirmCategory(transactionId: string): Promise<void> {
  const queued = await queueCategory(transactionId, (row) => {
    const category = row.suggested_category ?? row.category;
    return category ? { category, subcategory: row.suggested_category ? null : row.subcategory } : null;
  });
  if (queued) return;
  return callRpc("confirm_transaction_category", { p_transaction_id: transactionId });
}

/** "Not a duplicate": the transaction goes back to a normal, unique one. */
export function dismissDuplicate(transactionId: string): Promise<void> {
  return callRpc("dismiss_possible_duplicate", { p_transaction_id: transactionId });
}

/**
 * Keep `canonicalId`, fold `duplicateId` into it. The duplicate row is kept as
 * evidence but leaves every total and list (the database enforces that both
 * are in the same workspace and that the caller may categorise there).
 */
export function mergeDuplicate(duplicateId: string, canonicalId: string): Promise<void> {
  return callRpc("merge_duplicate_transaction", {
    p_duplicate_id: duplicateId,
    p_canonical_id: canonicalId,
  });
}

/** Reject the suggestion; the transaction goes back to Uncategorized. */
export function dismissSuggestion(transactionId: string): Promise<void> {
  return callRpc("dismiss_suggested_category", { p_transaction_id: transactionId });
}

export type CorrectionResult = {
  /** True/false when a rule was requested; null when it was not. */
  ruleSaved: boolean | null;
  /** The rule was refused because the plan is full: what to say. */
  planFull?: string;
  /** True when the change was saved on this device and will sync later. */
  queued?: boolean;
};

/**
 * Set a transaction's category (a manual decision, protected from automatic
 * overwrite). Re-picking the category a row already has keeps its
 * subcategory (pass it in); a different category clears it, like the web.
 *
 * Optionally remember it as a rule for the same counterparty, as the web
 * does: an exact-name rule at priority 10, ahead of the seeded defaults,
 * scoped to the transaction's own workspace. Saving the category is the
 * important part; a rule that fails is reported, not fatal.
 */
export async function correctCategory(
  transactionId: string,
  category: string,
  subcategory: string | null,
  saveAsRule: boolean,
): Promise<CorrectionResult> {
  const name = category.trim();
  if (!name) throw new ReviewActionError(getMessages().activity.inbox.chooseFirst);
  const sub = subcategory?.trim() || null;

  // Offline-capable path: saved on the device now, sent when possible. A
  // "remember as a rule" request is not queued (rules are server-owned); the
  // caller is told so rather than being shown a false success.
  if (await queueCategory(transactionId, () => ({ category: name, subcategory: sub }))) {
    return { ruleSaved: saveAsRule ? false : null, queued: true };
  }
  if (!supabase) throw new ReviewActionError(getMessages().common.notConnected);

  const { data: updated, error } = await supabase.rpc("apply_manual_category_correction", {
    p_transaction_id: transactionId,
    p_category: name,
    p_subcategory: sub,
  });
  if (error || !updated) {
    throw new ReviewActionError(
      error?.message.includes("not_found_or_forbidden")
        ? getMessages().activity.inbox.cannotChange
        : getMessages().activity.inbox.saveFailedConnection,
    );
  }

  const row = updated as { counterparty_name: string | null; workspace_id: string };
  const counterparty = row.counterparty_name?.trim();
  if (!saveAsRule || !counterparty) return { ruleSaved: null };

  const fields = {
    category: name,
    subcategory: sub,
    rule_source: "manual",
    confidence: 1,
    priority: 10,
    is_active: true,
  };
  // Match in code, not with ilike: PostgREST turns `*` into a wildcard in
  // like patterns, and a workspace has few exact rules, so this is cheap and
  // tolerates two rules that differ only by case.
  const existing = await supabase
    .from("categorization_policies")
    .select("id, merchant_pattern")
    .eq("workspace_id", row.workspace_id)
    .eq("match_type", "exact");
  if (existing.error) return { ruleSaved: false };
  const match = (existing.data ?? []).find(
    (p) => (p.merchant_pattern as string).trim().toLowerCase() === counterparty.toLowerCase(),
  );

  const write = match
    ? await supabase
        .from("categorization_policies")
        .update(fields)
        .eq("id", match.id)
        .eq("workspace_id", row.workspace_id)
    : await supabase.from("categorization_policies").insert({
        ...fields,
        workspace_id: row.workspace_id,
        match_type: "exact",
        merchant_pattern: counterparty,
        normalized_merchant_name: counterparty,
      });
  const limit = planLimitOutcome(write.error);
  return { ruleSaved: !write.error, ...(limit ? { planFull: planLimitText(limit.error) } : {}) };
}

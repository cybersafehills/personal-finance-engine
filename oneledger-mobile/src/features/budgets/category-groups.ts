import { completePages } from "../../../../web/shared/financial";
import { supabase } from "@/api/supabase";
import { kigaliDateKey } from "@/lib/kigali-time";

import { ALLOCATION_TYPES, type AllocationType } from "./allocation-editor";
import { budgetSession, type BudgetScope } from "./budget-session";

// Which budget group (Essentials, Wants…) each spending category counts in. A budget only counts
// spending whose category has a group, so a budget made on the phone needs this page as well.
// The same table and the same rules as the web's /budgets/categories
// (web/app/budgets/categories/actions.ts):
//   - a category's first group covers everything already recorded in it;
//   - a later change counts from that day on, so earlier figures stay as they were.
// One addition: a group chosen today is corrected in place, so a wrong tap does not stick to
// everything recorded so far.

/** The web's "always": the first group a category gets reaches back to its first payment. */
const ALWAYS = "1970-01-01";

export type CategoryGroup = {
  /** Exactly as written on the transactions: the budget matches it letter for letter. */
  category: string;
  group: AllocationType | null;
  /** Payments counted under this category, any date. */
  payments: number;
};

export type SaveGroupResult = "saved" | "denied" | "unavailable";

const isGroup = (value: unknown): value is AllocationType =>
  (ALLOCATION_TYPES as readonly unknown[]).includes(value);

/** Only the Space's owner may link categories (the table's own security rule). */
export async function canLinkCategories(workspaceId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("is_workspace_member", { ws_id: workspaceId, min_role: "owner" });
  return !error && data === true;
}

/** Every category in use, on the Space's own list, or already linked. Those without a group first. */
export async function loadCategoryGroups(scope: BudgetScope): Promise<CategoryGroup[]> {
  const client = await budgetSession(scope);
  if (!client) throw new Error("Budget session unavailable");
  const [spent, vocabulary, links] = await Promise.all([
    completePages<{ category: string }>(async (offset, size) => {
      const { data, error } = await client.from("transactions").select("category")
        .eq("workspace_id", scope.workspaceId).eq("direction", "out").eq("settlement_state", "settled")
        .neq("dedupe_state", "merged").not("category", "is", null)
        .order("id").range(offset, offset + size - 1);
      if (error) throw error;
      return data ?? [];
    }),
    completePages<{ label: string }>(async (offset, size) => {
      const { data, error } = await client.from("workspace_categories").select("label")
        .eq("workspace_id", scope.workspaceId).eq("is_archived", false)
        .order("label").range(offset, offset + size - 1);
      if (error) throw error;
      return data ?? [];
    }),
    completePages<{ category: string; allocation_type: string }>(async (offset, size) => {
      const { data, error } = await client.from("budget_category_mappings").select("category, allocation_type")
        .eq("workspace_id", scope.workspaceId).is("effective_until", null)
        .order("id").range(offset, offset + size - 1);
      if (error) throw error;
      return data ?? [];
    }),
  ]);

  const rows = new Map<string, CategoryGroup>();
  const row = (category: string) => {
    let found = rows.get(category);
    if (!found) rows.set(category, found = { category, group: null, payments: 0 });
    return found;
  };
  // An empty category counts as "no category", not as one to link.
  for (const { category } of spent) if (category.trim()) row(category).payments += 1;
  for (const { label } of vocabulary) row(label);
  for (const link of links) if (isGroup(link.allocation_type)) row(link.category).group = link.allocation_type;

  return [...rows.values()].sort((a, b) =>
    Number(a.group !== null) - Number(b.group !== null)
    || b.payments - a.payments
    || a.category.localeCompare(b.category));
}

function dayBefore(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** Links a category to a group. Never throws; "unavailable" means the list must be read again. */
export async function saveCategoryGroup(
  scope: BudgetScope, category: string, group: AllocationType, now = new Date(),
): Promise<SaveGroupResult> {
  try {
    const client = await budgetSession(scope);
    if (!client) return "denied";
    const today = kigaliDateKey(now.toISOString());
    const refused = (error: { code?: string }) => (error.code === "42501" ? "denied" as const : "unavailable" as const);

    const { data: history, error: readError } = await client.from("budget_category_mappings")
      .select("id, allocation_type, effective_until, created_at")
      .eq("workspace_id", scope.workspaceId).eq("category", category);
    if (readError) return refused(readError);
    const open = (history ?? []).find((link) => link.effective_until === null);
    if (open?.allocation_type === group) return "saved";

    // Someone without the right to change it updates no row and gets no error, so ask which changed.
    const change = async (values: { allocation_type?: AllocationType; effective_until?: string }, id: string) =>
      client.from("budget_category_mappings").update(values)
        .eq("id", id).eq("workspace_id", scope.workspaceId).is("effective_until", null).select("id");

    if (open && kigaliDateKey(open.created_at) === today) {
      const { data, error } = await change({ allocation_type: group }, open.id);
      if (error) return refused(error);
      return data?.length ? "saved" : "denied";
    }

    if (open) {
      // Up to yesterday, so that no day belongs to both groups.
      const { data, error } = await change({ effective_until: dayBefore(today) }, open.id);
      if (error) return refused(error);
      if (!data?.length) return "denied";
    }
    const { error } = await client.from("budget_category_mappings").insert({
      workspace_id: scope.workspaceId, category, allocation_type: group,
      effective_from: history?.length ? today : ALWAYS,
    });
    if (!error) return "saved";
    // Leave the old group in place rather than none.
    if (open) {
      await client.from("budget_category_mappings").update({ effective_until: null })
        .eq("id", open.id).eq("workspace_id", scope.workspaceId);
    }
    return refused(error);
  } catch {
    return "unavailable";
  }
}

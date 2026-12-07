import { completePages } from "../../../../web/shared/financial";
import { supabase } from "@/api/supabase";

export type FinancialAccount = {
  id: string;
  name: string;
  provider: string;
  currency: string;
  isMain: boolean;
  archived: boolean;
};

/** Every account in the Space, archived ones included, read under row-level security. */
export async function loadAccounts(workspaceId: string): Promise<FinancialAccount[]> {
  const client = supabase;
  if (!client) throw new Error("not configured");
  const rows = await completePages<{ id: string; name: string; provider: string; currency: string; is_primary: boolean; archived_at: string | null }>(
    async (offset, size) => {
      const { data, error } = await client
        .from("accounts")
        .select("id,name,provider,currency,is_primary,archived_at")
        .eq("workspace_id", workspaceId)
        .order("id")
        .range(offset, offset + size - 1);
      if (error) throw error;
      return data ?? [];
    },
  );
  return rows
    .map((row) => ({ id: row.id, name: row.name, provider: row.provider, currency: row.currency, isMain: row.is_primary, archived: row.archived_at !== null }))
    .sort((a, b) => Number(b.isMain) - Number(a.isMain) || a.name.localeCompare(b.name));
}

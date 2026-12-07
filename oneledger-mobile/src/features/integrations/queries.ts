import { fetchMoreFlags } from "@/api/mobile-api";
import { loadAccounts, type FinancialAccount } from "@/features/accounts/queries";
import type { MoreFlags } from "@/features/more/groups";

export type MobileIntegrations = {
  enabled: boolean;
  flags: MoreFlags;
  /** null means the read failed; never present an unavailable read as zero accounts. */
  accounts: FinancialAccount[] | null;
};

/** Reuse the authenticated, Space-filtered account read and existing capability flags. */
export async function loadIntegrations(workspaceId: string): Promise<MobileIntegrations> {
  const flags = await fetchMoreFlags();
  if (!flags) throw new Error("Couldn’t check integrations. Check your connection and try again.");
  if (flags.integrations !== true) return { enabled: false, flags, accounts: null };
  let accounts: FinancialAccount[] | null;
  try { accounts = (await loadAccounts(workspaceId)).filter(account => !account.archived); }
  catch { accounts = null; }
  return { enabled: true, flags, accounts };
}

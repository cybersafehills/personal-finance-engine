import "server-only";
import { isAssistedPayEnabled } from "../pay/gate";
import { getTrustedRecipients } from "../pay/intents";
import { getActiveWorkspaceId, getTransactions } from "../queries";
import { mergeQuickContacts, type QuickContact } from "./quick-contacts";

/**
 * null = assisted Pay is off here, so Home shows no Quick transfer row. A failed
 * read leaves just the "Record" tile; Home never fails because of this.
 */
export async function getHomeQuickContacts(): Promise<QuickContact[] | null> {
  if (!isAssistedPayEnabled(await getActiveWorkspaceId())) return null;
  const [past, saved] = await Promise.all([
    getTransactions({ limit: 60, direction: "out" }).catch(() => []),
    getTrustedRecipients().catch(() => []),
  ]);
  return mergeQuickContacts(past, saved);
}

import { useEffect, useMemo, useState } from "react";

import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useProfile } from "@/features/profile/ProfileProvider";
import type { TransactionRow } from "@/features/transactions/queries";

import { fetchSenderSlots, type SenderSlot } from "./service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY: ReadonlyMap<string, SenderSlot> = new Map();

type Candidate = Pick<TransactionRow, "id" | "direction" | "sync_state">;

/** Incoming rows the server knows about; anything else can't have a sender. */
export function candidateIds(rows: readonly (Candidate | null | undefined)[]): string[] {
  return rows.flatMap((r) =>
    r && r.direction === "in" && (!r.sync_state || r.sync_state === "synced") && UUID.test(r.id) ? [r.id] : [],
  );
}

/**
 * Sender slots for the rows on screen, loaded apart from the transactions so a
 * slow or failed photo request never holds them back. Pass as `refreshKey` a
 * value that changes whenever the rows are reloaded: permission is checked
 * again each time. If a check fails the rows keep their shape and fall back to
 * initials, because a photo whose access can't be confirmed isn't shown.
 */
export function useSenderSlots(
  rows: readonly (Candidate | null | undefined)[],
  refreshKey: unknown,
): ReadonlyMap<string, SenderSlot> {
  const userId = useProfile()?.profile?.id ?? null;
  const { activeId } = useActiveSpace();
  const idList = candidateIds(rows).join(",");
  const scope = `${userId}:${activeId}`;
  const [state, setState] = useState<{ scope: string; slots: ReadonlyMap<string, SenderSlot> }>({ scope, slots: EMPTY });

  useEffect(() => {
    if (!userId || !idList) return;
    let active = true;
    void fetchSenderSlots(userId, idList.split(","))
      .catch(() => null)
      .then((slots) => {
        if (!active) return;
        setState((previous) => ({
          scope,
          slots:
            slots ??
            new Map(
              [...(previous.scope === scope ? previous.slots : EMPTY).keys()].map((id) => [id, { name: null, photoUri: null }]),
            ),
        }));
      });
    return () => {
      active = false;
    };
  }, [userId, scope, idList, refreshKey]);

  return useMemo(() => (userId && state.scope === scope ? state.slots : EMPTY), [userId, scope, state]);
}

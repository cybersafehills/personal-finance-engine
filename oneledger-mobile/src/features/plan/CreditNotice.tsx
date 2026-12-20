import { useCallback } from "react";
import { Text } from "@/components/ds";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { getLocale, INTL_TAG, useMessages } from "@/i18n";
import type { CreditKind } from "../../../../web/shared/pricing-policy";
import { creditsLeft } from "./credit-balance";
import { loadCredits } from "./queries";

export function CreditNotice({kind}: {kind: CreditKind}) {
  const {activeId}=useActiveSpace();
  const load=useCallback(()=>activeId ? loadCredits(activeId) : Promise.resolve(null),[activeId]);
  const {data}=useQuery(load,{refreshIntervalMs:15000});
  const w=useMessages().paid.allowances;
  // The Space's plan credits plus the person's own; nothing for a kind the effective plan can't do.
  const left=creditsLeft(data);
  return data && left !== null && (data.credits?.[kind]?.limit ?? 0) > 0 ? <Text variant="caption" color="textMuted">{w.notice(left, new Date(data.refresh_at).toLocaleDateString(INTL_TAG[getLocale()]))}</Text> : null;
}

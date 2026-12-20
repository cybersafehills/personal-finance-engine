import { useCallback } from "react";
import { Text } from "@/components/ds";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { CREDIT_LABELS, friendCreditsNote, type CreditKind } from "../../../../web/shared/pricing-policy";
import { loadCredits } from "./queries";

export function CreditNotice({kind}: {kind: CreditKind}) {
  const {activeId}=useActiveSpace();
  const load=useCallback(()=>activeId ? loadCredits(activeId) : Promise.resolve(null),[activeId]);
  const {data}=useQuery(load,{refreshIntervalMs:15000});
  const balance=data?.credits[kind];
  return data?.enforced && balance ? <Text variant="caption" color="textMuted">{CREDIT_LABELS[kind]} · {balance.remaining}/{balance.limit} credits remaining{friendCreditsNote(data)} · resets {new Date(data.refresh_at).toLocaleDateString()}</Text> : null;
}

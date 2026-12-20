import { useCallback } from "react";
import { Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { type CreditKind } from "../../../../web/shared/pricing-policy";
import { localDate } from "./dates";
import { loadCredits } from "./queries";

export function CreditNotice({kind}: {kind: CreditKind}) {
  const m=useMessages().growth.plan;
  const {activeId}=useActiveSpace();
  const load=useCallback(()=>activeId ? loadCredits(activeId) : Promise.resolve(null),[activeId]);
  const {data}=useQuery(load,{refreshIntervalMs:15000});
  const balance=data?.credits[kind];
  return data?.enforced && balance ? <Text variant="caption" color="textMuted">{m.creditNotice(m.credits[kind], balance.remaining, balance.limit, localDate(data.refresh_at))}</Text> : null;
}

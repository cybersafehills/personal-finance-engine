import { useCallback } from "react";

import { PartnerPlacement } from "@/features/partners/PartnerOfferCard";
import { invitePromo } from "@/features/partners/house";
import { useQuery } from "@/hooks/useQuery";

import { loadReferrals } from "./actions";
import { REFERRALS_KEY } from "./InviteRow";

/**
 * The banner between the sections of More, the same in Classic and Minimal. Partner offers rotate here
 * as on other placements, alongside OneLedger's own "Invite friends" banner, which is always there.
 * Invitations are only asked for when the server has referrals on.
 */
export function MorePromo({ referrals }: { referrals: boolean }) {
  return referrals ? <WithInvite /> : <PartnerPlacement id="more" />;
}

function WithInvite() {
  const { data } = useQuery(useCallback(() => loadReferrals(), []), { cacheKey: REFERRALS_KEY });
  return <PartnerPlacement id="more" house={invitePromo(data)} />;
}

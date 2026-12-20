import { useCallback } from "react";

import { PartnerPlacement } from "@/features/partners/PartnerOfferCard";
import { invitePromo } from "@/features/partners/house";
import { useQuery } from "@/hooks/useQuery";

import { loadReferrals } from "./actions";
import { REFERRALS_KEY } from "./InviteRow";

/**
 * The banner between the sections of More. Partner offers rotate here as on other placements; while a
 * referral campaign with a reward is running, OneLedger's own "Invite friends" banner joins them.
 * Invitations are only asked for when the server has referrals on.
 */
export function MorePromo({ referrals }: { referrals: boolean }) {
  return referrals ? <WithInvite /> : <PartnerPlacement id="more" />;
}

function WithInvite() {
  const { data } = useQuery(useCallback(() => loadReferrals(), []), { cacheKey: REFERRALS_KEY });
  return <PartnerPlacement id="more" house={invitePromo(data)} />;
}

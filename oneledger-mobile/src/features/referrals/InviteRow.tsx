import { useCallback } from "react";

import { MenuRow } from "@/features/settings/MenuUI";
import { useQuery } from "@/hooks/useQuery";
import { getMessages } from "@/i18n/messages";
import { useLocale } from "@/i18n";
import { type ReferralSummary } from "../../../../web/shared/referrals";

import { loadReferrals } from "./actions";

/** Named so the row in More and the page behind it share one remembered answer. */
export const REFERRALS_KEY = "referrals";

/** One line on what is worth opening the page for now. */
export function inviteHint(s: ReferralSummary | null, fallback: string): string {
  const m = getMessages().growth.referrals;
  if (s?.invitation?.status === "attributed" && s.invitation.rewards) return m.hintWaiting;
  if (s?.canApply && s.offer?.friendDays) return m.hintAddCode;
  return s?.offer ? m.offerTitle(s.offer) : fallback;
}

/** Invite friends in More. The second line is always there, so the row never changes height when the offer arrives. */
export function InviteRow({ label, hint, onPress }: { label: string; hint: string; onPress(): void }) {
  const { data } = useQuery(useCallback(() => loadReferrals(), []), { cacheKey: REFERRALS_KEY });
  useLocale(); // redraws the hint on a language change
  return <MenuRow role="link" icon="gift" label={label} hint={inviteHint(data, hint)} onPress={onPress} />;
}

import { useCallback } from "react";

import { MenuRow } from "@/features/settings/MenuUI";
import { useQuery } from "@/hooks/useQuery";
import { useLocale } from "@/i18n";
import { offerTitle, type ReferralLanguage, type ReferralSummary } from "../../../../web/shared/referrals";

import { loadReferrals } from "./actions";

/** Named so the row in More and the page behind it share one remembered answer. */
export const REFERRALS_KEY = "referrals";

/** One line on what is worth opening the page for now. */
export function inviteHint(s: ReferralSummary | null, fallback: string, lang: ReferralLanguage = "en"): string {
  if (s?.invitation?.status === "attributed" && s.invitation.rewards) return "Your free days are waiting. See what is left to do.";
  if (s?.canApply && s.offer?.friendDays) return "Invited by a friend? Add their code.";
  return s?.offer ? offerTitle(s.offer, lang) : fallback;
}

/** Invite friends in More. The second line is always there, so the row never changes height when the offer arrives. */
export function InviteRow({ label, hint, onPress }: { label: string; hint: string; onPress(): void }) {
  const { data } = useQuery(useCallback(() => loadReferrals(), []), { cacheKey: REFERRALS_KEY });
  const lang = useLocale() === "fr" ? "fr" : "en";
  return <MenuRow role="link" icon="gift" label={label} hint={inviteHint(data, hint, lang)} onPress={onPress} />;
}

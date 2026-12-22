// Whether setup asks "How should OneLedger look?" (Classic or Minimal, light or dark). It comes
// before the plans, so people picture their app first. When this can't be read, setup goes on
// without it and Home asks later (app-experience/stylePicker).
import { useEffect, useState } from "react";

import { fetchPayConfig } from "@/api/mobile-api";
import { getExperienceSnapshot, loadExperience } from "@/features/app-experience/store";
import { showPayButton } from "@/features/pay/launcher";
import { withTimeout } from "@/lib/with-timeout";

const READ_TIMEOUT_MS = 8_000;

export function useStyleStep(userId: string | null) {
  /** undefined while it is being read. */
  const [offer, setOffer] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    // The saved style is read first: saving a choice needs this person's record loaded.
    void withTimeout(() => Promise.all([fetchPayConfig(), loadExperience(userId)]), READ_TIMEOUT_MS)
      .then(([config]) => {
        if (!active) return;
        setOffer(config.ok && !!config.appExperience && showPayButton(config) && getExperienceSnapshot().account === null);
      })
      .catch(() => { if (active) setOffer(false); });
    return () => { active = false; };
  }, [userId]);
  return { offer, checking: !!userId && offer === undefined };
}

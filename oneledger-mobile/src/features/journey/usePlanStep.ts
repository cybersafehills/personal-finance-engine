// Step 15: whether setup still ends on the plans screen (plan/Paywall). Everyone on the free
// plan who has not seen it gets it once, with "Continue with Free" on it.
import { useEffect, useState } from "react";

import { loadGrowthProfile } from "@/features/growth/profile";
import { loadPlan } from "@/features/plan/queries";
import { useBilling } from "@/features/plan/use-billing";
import { plansVisible } from "@/features/plan/visibility";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { config } from "@/lib/config";
import { withTimeout } from "@/lib/with-timeout";

export function usePlanStep() {
  const { activeId } = useActiveSpace();
  // The store may finish loading after these questions began.
  useBilling();
  const visible = plansVisible();
  /** undefined while it is being read. */
  const [offer, setOffer] = useState<boolean | undefined>(() => (config.growthOnboarding && plansVisible() ? undefined : false));

  useEffect(() => {
    // No plans or prices until they can be bought (see plan/visibility).
    if (!activeId || !config.growthOnboarding || !visible) return;
    let active = true;
    void withTimeout(() => Promise.all([loadGrowthProfile(), loadPlan(activeId)]))
      .then(([growth, current]) => { if (active) setOffer(!growth?.paywallSeen && current.plan === "free"); })
      // Unread means unshown here; nothing is marked, so it can still be offered later.
      .catch(() => { if (active) setOffer(false); });
    return () => { active = false; };
  }, [activeId, visible]);

  const shown = visible ? offer : false;
  return { offer: shown, /** Still waiting on an answer that is coming. */ checking: !!activeId && shown === undefined };
}

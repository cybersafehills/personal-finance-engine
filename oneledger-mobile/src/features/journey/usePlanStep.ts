// Step 15's data: whether to show plans at all, and which one is chosen. The rules are the
// ones that decide today whether Home opens the paywall after setup.
import { useEffect, useRef, useState } from "react";

import { trackGrowth } from "@/features/growth/analytics";
import { loadGrowthProfile, markPaywallSeen, saveGrowthProfile } from "@/features/growth/profile";
import { resolveSelection } from "@/features/growth/recommendation";
import { intervalFor, type Interval, type PlanId } from "@/features/plan/catalog";
import { loadPlan } from "@/features/plan/queries";
import { useBilling } from "@/features/plan/use-billing";
import { plansVisible } from "@/features/plan/visibility";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { withTimeout } from "@/lib/with-timeout";
import type { GrowthProfile } from "../../../../web/shared/growth-profile";

/** undefined while it is being read; null when there is no paywall to show. */
type Offer = { growth: GrowthProfile; reason: string } | null | undefined;

export function usePlanStep() {
  const { activeId } = useActiveSpace();
  // The store may finish loading after these questions began.
  useBilling();
  const visible = plansVisible();
  const [offer, setOffer] = useState<Offer>(() => (plansVisible() ? undefined : null));
  const [plan, setPlan] = useState<PlanId>("personal");
  const [interval, setInterval] = useState<Interval>("yearly");
  const changed = useRef(false);

  useEffect(() => {
    // No plans or prices until they can be bought (see plan/visibility).
    if (!activeId || !visible) return;
    let active = true;
    void withTimeout(() => Promise.all([loadGrowthProfile(), loadPlan(activeId)]))
      .then(([growth, current]) => {
        if (!active) return;
        if (!growth?.selection || growth.paywallSeen || current.plan !== "free") return setOffer(null);
        const chosen = resolveSelection({ explicit: growth.selection, marketing: null, answers: growth.answers });
        setPlan(chosen.plan);
        setInterval(growth.source === "recommended" ? "yearly" : chosen.interval);
        setOffer({ growth, reason: resolveSelection({ explicit: null, marketing: null, answers: growth.answers }).reason });
      })
      // Unread means unshown here; nothing is marked, so Home can still offer it later.
      .catch(() => { if (active) setOffer(null); });
    return () => { active = false; };
  }, [activeId, visible]);

  function choosePlan(id: PlanId) {
    changed.current = true;
    setPlan(id);
    setInterval((current) => intervalFor(id, current));
    trackGrowth("paywall_plan_selected", { plan: id, context: "onboarding" }, `paywall-plan-${Date.now()}`);
  }

  /** Keeps a changed choice and records that plans have been seen. Nothing is charged. */
  async function close() {
    const growth = offer?.growth;
    if (growth && changed.current && (growth.selection?.plan !== plan || growth.selection?.interval !== interval)) {
      await saveGrowthProfile({ ...growth, selection: { plan, interval }, source: "explicit" }).catch(() => {});
    }
    await markPaywallSeen();
    trackGrowth("onboarding_completed", { context: "onboarding" }, "onboarding-completed");
  }

  return {
    offer,
    /** Still waiting on an answer that is coming. */
    checking: !!activeId && offer === undefined,
    plan,
    interval,
    choosePlan,
    chooseInterval: (next: Interval) => { changed.current = true; setInterval(next); },
    viewed: () => trackGrowth("paywall_viewed", { context: "onboarding" }, `paywall-onboarding-${Date.now()}`),
    close,
  };
}

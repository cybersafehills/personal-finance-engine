import { router, usePathname } from "expo-router";
import { useEffect, useState } from "react";
import { config } from "@/lib/config";
import { withTimeout } from "@/lib/with-timeout";
import { loadGrowthProfile } from "@/features/growth/profile";
import { supabase } from "@/api/supabase";
import { loadPlan } from "@/features/plan/queries";
import { plansVisible } from "@/features/plan/visibility";
import { usePromptTurn } from "@/features/prompts/prompt-queue";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";

import { FIRST_BALANCE_ROUTE, takeAfterSetupRoute } from "./after-setup";

/** What the plans page opens when it closes (Paywall's activationRoute), so closing it keeps the next step. */
const ACTIVATION: Record<string, string> = { "/connect": "android_tracking", "/shortcuts": "ios_tracking", [FIRST_BALANCE_ROUTE]: "first_balance" };
/** Home shows for a moment first, so the page is seen to open over it. */
const OPEN_GAP_MS = 250;

/**
 * Opens the screen left over from the account questions, once the app is up. The journey asks
 * about style, plans and wallets before it ends, so there it is only Automatic Tracking.
 */
export function AfterSetupRoute() {
  const { activeId } = useActiveSpace();
  const path = usePathname();
  const [asked] = useState(takeAfterSetupRoute);
  /** undefined while it is being worked out; null when there is nothing to open. */
  const [destination, setDestination] = useState<string | null | undefined>(undefined);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    if (destination !== undefined || (config.growthOnboarding && supabase && !activeId)) return;
    let cancelled = false;
    void (async () => {
      if (plansVisible() && config.growthOnboarding && activeId && supabase) {
        const [profile, plan] = await withTimeout(() => Promise.all([loadGrowthProfile(), loadPlan(activeId)]));
        if (profile?.selection && !profile.paywallSeen && plan.plan === "free") {
          return `/plan-billing?context=onboarding${asked && ACTIVATION[asked] ? `&activation=${ACTIVATION[asked]}` : ""}`;
        }
      }
      return asked;
    })().catch(() => asked).then((to) => { if (!cancelled) setDestination(to); });
    return () => { cancelled = true; };
  }, [activeId, asked, destination]);

  const target = destination?.split("?")[0];
  const turn = usePromptTurn("after-setup", destination === undefined ? "deciding" : !destination ? "idle" : path === target ? "showing" : opened ? "idle" : "waiting", OPEN_GAP_MS);
  useEffect(() => {
    if (!turn || opened || !destination || path === target) return;
    router.push(destination as never);
    // Kept even once this page is behind the new one, so it only ever opens once.
    setTimeout(() => setOpened(true), 0);
  }, [turn, opened, destination, path, target]);
  return null;
}

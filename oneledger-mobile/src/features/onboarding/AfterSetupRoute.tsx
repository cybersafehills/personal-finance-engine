import { router } from "expo-router";
import { useEffect, useState } from "react";
import { config } from "@/lib/config";
import { loadGrowthProfile } from "@/features/growth/profile";
import { supabase } from "@/api/supabase";
import { loadPlan } from "@/features/plan/queries";
import { plansVisible } from "@/features/plan/visibility";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";

import { takeAfterSetupRoute } from "./after-setup";

/** Opens the screen the person chose at the end of the account questions, once the app is up. */
export function AfterSetupRoute() {
  const { activeId } = useActiveSpace();
  const [path] = useState(takeAfterSetupRoute);
  useEffect(() => {
    if (config.growthOnboarding && supabase && !activeId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      let destination = path;
      if (plansVisible() && config.growthOnboarding && activeId && supabase) {
        const [profile, plan] = await Promise.all([loadGrowthProfile(), loadPlan(activeId)]);
        if (profile?.selection && !profile.paywallSeen && plan.plan === "free") {
          const activation = path === "/connect" ? "&activation=android_tracking" : path === "/shortcuts" ? "&activation=ios_tracking" : "";
          destination = `/plan-billing?context=onboarding${activation}`;
        }
      }
      if (!cancelled && destination) timer = setTimeout(() => router.push(destination as never), 250);
    })().catch(() => { if (!cancelled && path) router.push(path as never); });
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [activeId, path]);
  return null;
}

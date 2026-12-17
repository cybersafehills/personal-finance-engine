import { useEffect, useRef, useState } from "react";

import { haptic } from "@/motion/haptics";
import { deviceStore } from "@/lib/device-store";

export const celebratedKey = (goalId: string) => `ol.goal-celebrated.${goalId}`;

/**
 * A burst counter that goes up when a goal becomes reached in front of the
 * user, once ever per goal on this phone. A goal that was already reached when
 * the screen opened is not news.
 */
export function useGoalCelebration(goalId: string, reached: boolean): number {
  const was = useRef(reached);
  const [burst, setBurst] = useState(0);

  useEffect(() => {
    const before = was.current;
    was.current = reached;
    if (!reached || before) return;
    let active = true;
    void (async () => {
      const key = celebratedKey(goalId);
      if (await deviceStore.get(key)) return;
      await deviceStore.set(key, "1");
      if (!active) return;
      haptic("success");
      setBurst((n) => n + 1);
    })().catch(() => {
      // Without a record of it, better quiet than repeated.
    });
    return () => { active = false; };
  }, [goalId, reached]);

  return burst;
}

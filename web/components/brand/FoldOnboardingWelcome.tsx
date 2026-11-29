"use client";

import { useEffect, useRef } from "react";
import { isBrandMotionEnabled } from "../../lib/brand/flags";
import { FoldFigure } from "./FoldFigure";

const playedKey = (userId: string) => `oneledger.fold.welcome.v1.${userId}`;

/**
 * Fold on the first onboarding screen. Whether this screen shows at all is
 * decided by the account's saved onboarding step, so it ends when that does.
 * The only extra record is "the entrance already played here", kept per
 * account in this browser so a reload shows the still without replaying.
 */
export function FoldOnboardingWelcome({ userId }: { userId: string }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isBrandMotionEnabled()) return;
    try {
      if (window.localStorage.getItem(playedKey(userId))) return;
      window.localStorage.setItem(playedKey(userId), "1");
    } catch {
      return; // No storage: stay still rather than risk replaying.
    }
    box.current?.querySelector("img")?.classList.add("fold-enter");
  }, [userId]);

  return (
    <div ref={box} className="mb-2 flex justify-center empty:hidden">
      <FoldFigure pose="welcome" height={140} />
    </div>
  );
}

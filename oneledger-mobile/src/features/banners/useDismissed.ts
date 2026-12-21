import { useCallback, useEffect, useState } from "react";

import { useSession } from "@/features/auth/SessionProvider";
import { deviceStore } from "@/lib/device-store";

const dismissedKey = (userId: string, id: string) => `ol.banner.v1.${userId}.${id}`;

/**
 * Whether this account has closed a temporary banner on this phone. `hidden`
 * stays true until the stored choice is read, so a closed banner never flashes
 * back. If storage fails the banner can still be closed for this session.
 */
export function useDismissed(id: string): { hidden: boolean; dismiss: () => void } {
  const userId = useSession()?.session?.user?.id ?? "signed-out";
  const key = dismissedKey(userId, id);
  const [stored, setStored] = useState<{ key: string; dismissed: boolean } | null>(null);
  useEffect(() => {
    let off = false;
    const read = async () => deviceStore.get(key);
    void read().catch(() => null).then(value => {
      if (!off) setStored({ key, dismissed: value === "dismissed" });
    });
    return () => { off = true; };
  }, [key]);
  const dismiss = useCallback(() => {
    setStored({ key, dismissed: true });
    const write = async () => deviceStore.set(key, "dismissed");
    void write().catch(() => {});
  }, [key]);
  return { hidden: stored?.key !== key || stored.dismissed, dismiss };
}

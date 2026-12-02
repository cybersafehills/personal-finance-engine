import { useCallback, useEffect, useState } from "react";

import { deviceStore } from "@/lib/device-store";

// The welcome pages show once per phone, before the first sign-in.
const KEY = "welcome.seen";

export function useWelcomeSeen() {
  // null while the phone's store is being read.
  const [seen, setSeen] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    deviceStore.get(KEY).then(
      (value) => active && setSeen((now) => now ?? value === "1"),
      // Never keep anyone from signing in because the store couldn't be read.
      () => active && setSeen(true),
    );
    return () => {
      active = false;
    };
  }, []);

  const markSeen = useCallback(() => {
    setSeen(true);
    // If saving fails the welcome simply shows again next launch.
    void Promise.resolve(deviceStore.set(KEY, "1")).catch(() => {});
  }, []);

  return { seen, markSeen };
}

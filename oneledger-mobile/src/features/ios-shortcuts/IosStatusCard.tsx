import { useCallback } from "react";

import { getDeviceStatus, getShortcutDeliveryStatus } from "@/features/pairing/pairing";
import { useQuery } from "@/hooks/useQuery";
import { withTimeout } from "@/lib/with-timeout";

import { loadIosDeviceCredentialId, loadIosSetupDone } from "./store";

// The app cannot see the Shortcut, so every view of it reads the server's record of
// the connection remembered from setup (when it last sent anything). They
// refresh whenever the screen comes back into focus.
export function useTrackingDevice() {
  const load = useCallback(() => withTimeout(async () => {
    const id = await loadIosDeviceCredentialId(true);
    const device = id ? await getDeviceStatus(id) : null;
    // The setup test alone also counts as "heard from", so being on needs the
    // last step confirmed, or a real message.
    let finished = false;
    const delivery = id && device ? await getShortcutDeliveryStatus(id) : null;
    if (id && device) {
      finished = (await loadIosSetupDone()) === id
        || !!delivery?.captureAt;
    }
    return { device, finished, delivery, now: Date.now() };
  }), []);
  // Remembered, so the ring, More and Settings agree and nothing flashes while re-checking.
  return useQuery(load, { refreshIntervalMs: 30_000, cacheKey: "ios-tracking-device" });
}

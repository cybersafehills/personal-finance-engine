import { router } from "expo-router";
import { useCallback } from "react";

import { Button, Card, Text } from "@/components/ds";
import { getDeviceStatus, getShortcutDeliveryStatus } from "@/features/pairing/pairing";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";
import { withTimeout } from "@/lib/with-timeout";

import { loadIosDeviceCredentialId, loadIosSetupDone } from "./store";

// The app cannot see the Shortcut, so both views read the server's record of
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
  return useQuery(load, { refreshIntervalMs: 30_000 });
}

/** Home's invitation to set up tracking; gone once setup is finished. */
export function TrackingHomeCard() {
  const { data, loading, error } = useTrackingDevice();
  if (loading || error || !data || (data.device?.status === "active" && data.finished)) return null;
  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="bodyStrong">Track your mobile money automatically</Text>
      <Text variant="label" color="textSecondary">
        See what you send and receive without adding each transaction yourself.
      </Text>
      <Button label="Set up Automatic Tracking" variant="urgent" fullWidth onPress={() => router.push("/shortcuts")} />
    </Card>
  );
}

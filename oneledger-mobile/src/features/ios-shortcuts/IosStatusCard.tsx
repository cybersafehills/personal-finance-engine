import { router } from "expo-router";
import { useCallback } from "react";

import { Button, Card, Text } from "@/components/ds";
import { getDeviceStatus, getShortcutDeliveryStatus } from "@/features/pairing/pairing";
import { MenuRow } from "@/features/settings/MenuUI";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";

import { iosHealthDisplay, type IosHealthState, iosHealthState } from "./ios-health";
import { loadIosDeviceCredentialId, loadIosSetupDone } from "./store";

// The app cannot see the Shortcut, so both views read the server's record of
// the connection remembered from setup (when it last sent anything). They
// refresh whenever the screen comes back into focus.
function useTrackingDevice() {
  const load = useCallback(async () => {
    const id = await loadIosDeviceCredentialId();
    const device = id ? await getDeviceStatus(id) : null;
    // The setup test alone also counts as "heard from", so being on needs the
    // last step confirmed, or a real message.
    let finished = false;
    if (id && device) {
      finished = (await loadIosSetupDone()) === id
        || !!(await getShortcutDeliveryStatus(id).catch(() => null))?.captureAt;
    }
    return { device, finished, now: Date.now() };
  }, []);
  return useQuery(load);
}

const ROW_VALUE: Partial<Record<IosHealthState, string>> = {
  working: "On",
  waiting: "Waiting",
  quiet: "Check it",
};

/** The Automatic Tracking row in More. */
export function IosStatusCard() {
  const { data, loading, error } = useTrackingDevice();
  const device = data?.device ?? null;
  const value = loading
    ? "Checking…"
    : error
      ? "Check status"
      : device?.status === "active" && !data!.finished
        ? "Finish setup"
        : device
        ? (ROW_VALUE[iosHealthState(device, data!.now)] ?? iosHealthDisplay(device, data!.now).label)
        : "Set up";
  return (
    <MenuRow
      role="link"
      icon="smartphone"
      label="Automatic Tracking"
      value={value}
      hint={error ? "Status unavailable. Tap to check." : undefined}
      onPress={() => router.push("/shortcuts")}
    />
  );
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
      <Button label="Set up Automatic Tracking" fullWidth onPress={() => router.push("/shortcuts")} />
    </Card>
  );
}

import { router } from "expo-router";

import { Button, Card, Text } from "@/components/ds";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";

import { getCaptureHealth } from "./capture";
import { healthDisplay } from "./health-display";

const INVITE = {
  connect: {
    title: "Track your mobile money automatically",
    body: "See what you send and receive without adding each transaction yourself.",
    button: "Set up Automatic Tracking",
  },
  allow_access: {
    title: "Automatic Tracking needs permission",
    body: "Allow notification access so new MoMo messages are added.",
    button: "Finish setup",
  },
  reconnect: {
    title: "Automatic Tracking is off",
    body: "This phone was disconnected from OneLedger.",
    button: "Connect again",
  },
};

/**
 * Home's invitation to set up tracking on Android, from the engine's own health.
 * Gone once there is nothing left for the person to do; delivery trouble is
 * shown on the status screen instead.
 */
export function CaptureHomeCard() {
  const { data, loading, error } = useQuery(getCaptureHealth);
  if (loading || error || !data) return null;
  const { action } = healthDisplay(data.state);
  if (action === "none") return null;
  const invite = INVITE[action];
  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="bodyStrong">{invite.title}</Text>
      <Text variant="label" color="textSecondary">{invite.body}</Text>
      <Button label={invite.button} variant="urgent" fullWidth onPress={() => router.push("/connect")} />
    </Card>
  );
}

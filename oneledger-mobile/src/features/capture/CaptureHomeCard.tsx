import { router } from "expo-router";

import { Button, Card, Text } from "@/components/ds";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { space } from "@/theme/tokens";

import { getCaptureHealth } from "./capture";
import { healthDisplay } from "./health-display";

/**
 * Home's invitation to set up tracking on Android, from the engine's own health.
 * Gone once there is nothing left for the person to do; delivery trouble is
 * shown on the status screen instead.
 */
export function CaptureHomeCard() {
  const m = useMessages();
  const { data, loading, error } = useQuery(getCaptureHealth);
  if (loading || error || !data) return null;
  const { action } = healthDisplay(data.state);
  if (action === "none") return null;
  const invite = m.connect.capture.invite[action];
  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="bodyStrong">{invite.title}</Text>
      <Text variant="label" color="textSecondary">{invite.body}</Text>
      <Button label={invite.button} variant="urgent" fullWidth onPress={() => router.push("/connect")} />
    </Card>
  );
}

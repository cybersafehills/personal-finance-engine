import { useState } from "react";
import { View } from "react-native";

import { Button, Card, Text } from "@/components/ds";
import { DismissButton } from "@/features/banners/DismissButton";
import { useDismissed } from "@/features/banners/useDismissed";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";

import { enablePush, pushOffered, shouldOfferPush } from "./push";

/**
 * Asks once, on Home, whether to turn on phone alerts: the switch itself is deep in
 * Notifications. Closed or answered, it does not come back for this account on this phone.
 * The phone's own permission question comes only after "Turn on".
 */
export function PhoneAlertsCard() {
  return pushOffered ? <Offer /> : null;
}

function Offer() {
  const { hidden, dismiss } = useDismissed("phone-alerts");
  const { data: offer } = useQuery(shouldOfferPush);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const messages = useMessages();
  const t = messages.insights.push;
  // Answering the phone's question brings the app back to the front, which checks again. The
  // card stays through that, and to explain a failure.
  if (hidden || (!offer && !busy && !message)) return null;

  async function turnOn() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await enablePush();
      if (result.ok) dismiss();
      else setMessage(result.message);
    } catch { setMessage(t.updateFailed); }
    finally { setBusy(false); }
  }

  return <Card testID="phone-alerts-card" style={{ gap: 12 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>{t.offerTitle}</Text>
      <DismissButton label={messages.insights.banners.phoneAlerts} onPress={dismiss} style={{ marginVertical: -10, marginRight: -10 }} />
    </View>
    <Text color="textSecondary">{t.offerBody}</Text>
    {message ? <Text color="attention" accessibilityRole="alert">{message}</Text> : null}
    <Button label={t.offerAction} loading={busy} onPress={turnOn} />
  </Card>;
}

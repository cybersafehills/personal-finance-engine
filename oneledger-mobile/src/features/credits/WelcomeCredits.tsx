import { useState } from "react";
import { View } from "react-native";

import { Button, Text } from "@/components/ds";
import { useMessages } from "@/i18n";

import { claimWelcomeCredits, type WelcomeResult } from "./welcome";

// The joining reward. The database decides everything (offer on, confirmed email or phone, once
// per person); this only asks, and says why when nothing was added.
export function WelcomeCredits({ onClaimed }: { onClaimed: () => void }) {
  const w = useMessages().paid.credits.welcome;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<WelcomeResult | null>(null);

  async function claim() {
    setBusy(true);
    const next = await claimWelcomeCredits();
    setBusy(false);
    setResult(next);
    if (next === "granted") onClaimed();
  }

  return (
    <View style={{ gap: 6 }}>
      <Button label={w.claim} variant="secondary" loading={busy} onPress={() => void claim()} fullWidth />
      {result && result !== "granted" ? <Text variant="caption" color="textMuted">{w[result]}</Text> : null}
    </View>
  );
}

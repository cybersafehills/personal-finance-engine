import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { Button, Card, Text } from "@/components/ds";

import type { CreditPackStore } from "./apple-credits";
import { usePacks } from "./AppleCreditsSession";

// "Buy credits" on the Credits screen. iOS only, and hidden entirely unless the server lists active
// packs (credits and App Store purchases on, owner-approved packs in the catalogue) and Apple returns
// a price for them. Purchased credits never expire.

export function BuyCredits({ store, onBought }: { store: CreditPackStore | null; onBought: () => void }) {
  const packs = usePacks(store);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; problem: boolean } | null>(null);

  useEffect(() => { void store?.refresh().catch(() => {}); }, [store]);

  if (Platform.OS !== "ios" || !store || packs.length === 0) return null;

  async function buy(productId: string) {
    if (busy || !store) return;
    setBusy(productId);
    setMessage(null);
    try {
      const r = await store.buy(productId);
      if (r.status === "added") { setMessage({ text: r.message, problem: false }); onBought(); }
      else if (r.status === "pending") { setMessage({ text: r.message, problem: false }); onBought(); }
      else if (r.status === "failed") setMessage({ text: r.message, problem: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card style={{ gap: 10, padding: 16 }} testID="buy-credits">
      <Text variant="bodyStrong">Buy credits</Text>
      {packs.map((p) => (
        <Button
          key={p.productId}
          label={`${p.label} · ${p.displayPrice}`}
          variant="secondary"
          loading={busy === p.productId}
          disabled={busy !== null}
          onPress={() => buy(p.productId)}
        />
      ))}
      {message ? (
        <Text variant="label" color={message.problem ? "attention" : "textSecondary"} accessibilityLiveRegion="polite">{message.text}</Text>
      ) : null}
      <Text variant="caption" color="textMuted">
        Paid through your Apple Account. Purchased credits never expire and are used after your reward credits.
        They can&apos;t be transferred or cashed out.
      </Text>
    </Card>
  );
}

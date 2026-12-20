import { useMessages } from "@/i18n/messages";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import { Button, Card, Text } from "@/components/ds";
import { space } from "@/theme/tokens";

import { getReceiptForTransaction, revealToken } from "./receipts";
import { useQuery } from "@/hooks/useQuery";

const SHOW_SECONDS = 30;

// Electricity facts for a payment, with the token hidden until asked for. The
// token is held in component state only for 30 seconds - never stored.
export function ReceiptCard({ transactionId }: { transactionId: string }) {
  const load = useCallback(() => getReceiptForTransaction(transactionId), [transactionId]);
  const { data: receipt } = useQuery(load);
  const [token, setToken] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = useMessages().activity.receipts;

  useEffect(() => {
    if (!token) return;
    const t = setInterval(() => {
      setLeft((n) => {
        if (n <= 1) {
          setToken(null);
          return 0;
        }
        return n - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [token]);

  if (!receipt) return null;

  async function reveal() {
    setBusy(true);
    setError(null);
    const res = await revealToken(transactionId);
    setBusy(false);
    if (res.ok) {
      setLeft(SHOW_SECONDS);
      setToken(res.token);
    } else {
      setError(res.message);
    }
  }

  return (
    <Card style={{ gap: space[2] }}>
      <Text variant="bodyStrong">{text.title}</Text>
      <Text variant="label" color="textSecondary">
        {text.bought(receipt.kwh)}{receipt.meterLast4 ? text.meterEnding(receipt.meterLast4) : ""}
      </Text>
      {receipt.hasToken ? (
        token ? (
          <View style={{ gap: space[2] }}>
            <Text variant="heading" tabular selectable accessibilityLiveRegion="polite">
              {token}
            </Text>
            <Text variant="caption" color="textMuted">
              {text.hidesIn(left)}
            </Text>
            <Button label={text.hide} variant="secondary" onPress={() => setToken(null)} />
          </View>
        ) : (
          <>
            <Text variant="caption" color="textMuted">
              {text.hiddenWhy}
            </Text>
            <Button label={text.show} variant="secondary" loading={busy} onPress={reveal} />
          </>
        )
      ) : (
        <Text variant="caption" color="textMuted">
          {text.notKept}
        </Text>
      )}
      {error ? (
        <Text variant="caption" color="attention" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </Card>
  );
}

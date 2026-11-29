import * as Crypto from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";

import { preparePaymentRequest } from "@/api/mobile-api";
import { Button, Card, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { requestTokenFromLink } from "@/features/transfer-photos/link";
import { config } from "@/lib/config";
import { space } from "@/theme/tokens";

const TOKEN = /^[0-9a-f]{64}$/;

// Pay someone else's payment request from your own phone. This only prepares a
// draft: the amount and number come from their request, and the next screen is
// the usual payment review, where you dial and authorise it with your provider.
export default function PayRequestLink() {
  const params = useLocalSearchParams<{ token?: string }>();
  const scanned = typeof params.token === "string" && TOKEN.test(params.token) ? params.token : null;
  return <PayRequestForm key={scanned ?? "typed"} scanned={scanned} />;
}

function PayRequestForm({ scanned }: { scanned: string | null }) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One id per request, so a double tap or a retry returns the same payment.
  const keys = useRef(new Map<string, string>());

  async function review() {
    if (busy) return;
    const token = scanned ?? requestTokenFromLink(link, config.apiBaseUrl);
    if (!token) {
      setError("That isn't a OneLedger payment request link.");
      return;
    }
    let key = keys.current.get(token);
    if (!key) {
      key = Crypto.randomUUID();
      keys.current.set(token, key);
    }
    setBusy(true);
    setError(null);
    const result = await preparePaymentRequest(token, key);
    setBusy(false);
    if (result.ok) router.replace({ pathname: "/pay/[id]", params: { id: result.intent.id } });
    else setError(result.message);
  }

  return (
    <Screen>
      <ScreenHeader title="Pay a request" subtitle="Pay someone who sent you a OneLedger request" />
      <Card style={{ gap: space[3] }}>
        {scanned ? (
          <Text color="textSecondary">You scanned a payment request. Review the amount and number before you pay.</Text>
        ) : (
          <TextField
            label="Request link"
            value={link}
            onChangeText={(v) => {
              setLink(v);
              setError(null);
            }}
            placeholder="Paste the link they sent you"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
        )}
        <Button label="Review payment" fullWidth loading={busy} onPress={() => void review()} />
        {error ? (
          <Text variant="label" color="attention" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </Card>
      <Text variant="caption" color="textMuted">
        Nothing is sent until you dial and approve it with your provider.
      </Text>
    </Screen>
  );
}

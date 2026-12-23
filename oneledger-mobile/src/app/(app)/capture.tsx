import { Redirect, router } from "expo-router";
import { useState } from "react";
import { Alert, Platform, View } from "react-native";

import {
  Badge,
  Button,
  Card,
  EmptyState,
  Screen,
  ScreenHeader,
  Text,
} from "@/components/ds";
import {
  captureSupported,
  disconnectDevice,
  getCaptureHealth,
  sendCaptureTest,
  type CaptureHealth,
} from "@/features/capture/capture";
import {
  formatLastSuccess,
  healthDetail,
  healthDisplay,
} from "@/features/capture/health-display";
import { useMessages } from "@/i18n/messages";
import { space } from "@/theme/tokens";
import { useQuery } from "@/hooks/useQuery";
import { withTimeout } from "@/lib/with-timeout";

async function loadHealth() {
  const health = await withTimeout(() => getCaptureHealth());
  if (!health) throw new Error("Tracking status unavailable");
  return { health, checkedAt: Date.now() };
}

// Status of Automatic Tracking on this phone. Read-only view of the native
// engine's health plus the few actions JS is allowed to trigger.
export default function Capture() {
  const m = useMessages();
  const words = m.connect.capture;
  const { data, error, refresh } = useQuery(loadHealth, { refreshIntervalMs: 30_000 });
  const health: CaptureHealth | null = data?.health ?? null;
  const checkedAt = data?.checkedAt ?? 0;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function runTest() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await withTimeout(() => sendCaptureTest());
      setNotice(result ? words.test[result] : words.testNotSent);
    } catch {
      setNotice(words.testNotSentConnection);
    } finally {
      setBusy(false);
      refresh();
    }
  }

  function confirmDisconnect() {
    Alert.alert(
      words.disconnectQuestion,
      words.disconnectBody,
      [
        { text: m.common.cancel, style: "cancel" },
        {
          text: words.disconnect,
          style: "destructive",
          onPress: async () => {
            try {
              await withTimeout(() => disconnectDevice());
              setNotice(null);
              refresh();
            } catch {
              setNotice(words.disconnectFailed);
            }
          },
        },
      ],
    );
  }

  const header = (
    <ScreenHeader
      title={m.connect.tracking.title}
      subtitle={words.subtitle}
    />
  );

  // iPhone has its own page for Automatic Tracking; a link here must reach it.
  if (!captureSupported && Platform.OS === "ios") return <Redirect href="/shortcuts" />;
  if (!captureSupported) {
    return (
      <Screen>
        {header}
        <EmptyState
          variant="setup"
          title={words.notOnDevice}
          description={words.androidOnly}
        />
      </Screen>
    );
  }

  if (error || !health) {
    return <Screen>{header}<Card>
      <Text accessibilityRole={error ? "alert" : undefined}>{error ? words.checkFailed : words.checkingStatus}</Text>
      {error ? <Button label={m.common.tryAgain} onPress={refresh} /> : null}
    </Card></Screen>;
  }

  const display = healthDisplay(health.state);

  const actionLabel = {
    connect: words.setItUp,
    allow_access: m.connect.tracking.fixThis,
    reconnect: m.connect.tracking.connectAgain,
    none: null,
  }[display.action];

  return (
    <Screen
      footer={
        actionLabel ? (
          <Button label={actionLabel} fullWidth onPress={() => router.push("/connect")} />
        ) : undefined
      }
    >
      {header}

      <Card style={{ gap: space[3] }}>
        <Badge variant={display.variant}>{display.label}</Badge>
        <Text color="textSecondary">{healthDetail(health.detail)}</Text>
      </Card>

      {health.paired ? (
        <Card style={{ gap: space[3] }}>
          <Row label={words.lastSent} value={formatLastSuccess(health.lastSuccessAtMs, checkedAt)} />
          <Row label={words.waitingToSend} value={String(health.pendingCount)} />
          <Row label={words.couldNotSend} value={String(health.deadCount)} />
          <Button
            label={words.sendTest}
            variant="secondary"
            fullWidth
            loading={busy}
            onPress={runTest}
          />
          {notice ? (
            <Text variant="label" color="textSecondary" accessibilityRole="alert">
              {notice}
            </Text>
          ) : null}
        </Card>
      ) : null}

      <Text variant="label" color="textMuted">
        {words.onlyMomo}
      </Text>

      {health.paired ? (
        <Button
          label={words.disconnectPhone}
          variant="ghost"
          fullWidth
          onPress={confirmDisconnect}
        />
      ) : null}
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        gap: space[3],
      }}
    >
      <Text variant="label" color="textMuted">
        {label}
      </Text>
      <Text variant="label" tabular>
        {value}
      </Text>
    </View>
  );
}

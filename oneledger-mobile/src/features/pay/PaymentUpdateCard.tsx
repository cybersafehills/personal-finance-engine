import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { fetchPayIntent } from "@/api/mobile-api";
import { Button, Card, Text } from "@/components/ds";
import { DismissButton } from "@/features/banners/DismissButton";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { formatMoney, formatRwf } from "@/lib/money";
import { useTheme } from "@/theme/ThemeProvider";

import { clearPaymentUpdate, settlePaymentUpdate, usePaymentUpdate } from "./payment-update";
import { isStale, payPhase, phaseCopy, POLL_MS } from "./status";
import type { PayIntent } from "./types";

/** Home's note about the payment just handed to the dialer. Opening the dialer is never "sent". */
export function PaymentUpdateCard() {
  const update = usePaymentUpdate();
  if (!update) return null;
  return update.intentId ? <Followed key={update.intentId} id={update.intentId} settled={update.settled === true} /> : <Unfollowed />;
}

function amountOf(intent: PayIntent, hidden: boolean): string {
  if (hidden) return `${intent.currency} ••••••`;
  if (intent.currency === "RWF") return formatRwf(intent.amountMinor);
  return intent.currency === "EUR" || intent.currency === "USD" ? formatMoney(BigInt(Math.round(intent.amountMinor)), intent.currency) : `${intent.amountMinor} ${intent.currency}`;
}

function Followed({ id, settled }: { id: string; settled: boolean }) {
  const m = useMessages().pay;
  const { colors } = useTheme();
  const { amountsHidden, fullPrivacy } = usePrivacy();
  const [now, setNow] = useState(() => Date.now());
  const load = useCallback(async () => {
    const result = await fetchPayIntent(id);
    setNow(Date.now());
    const phase = result.ok ? payPhase(result.intent.state) : null;
    if (phase === "success" || phase === "failure") settlePaymentUpdate(id);
    return result;
  }, [id]);
  const { data } = useQuery(load, settled ? {} : { refreshIntervalMs: POLL_MS });
  const intent = data?.ok ? data.intent : null;
  const phase = intent ? payPhase(intent.state) : "waiting";
  const open = () => router.push({ pathname: "/pay/[id]", params: { id } });

  const recipient = intent ? intent.recipientName ?? (intent.merchantCode ? m.review.merchantName(intent.merchantCode) : null) : null;
  const stale = phase === "waiting" && !!intent && isStale(intent.updatedAt, now);
  const copy = intent && phase ? phaseCopy(phase, intent, amountOf(intent, amountsHidden || fullPrivacy), recipient) : null;
  const title = stale ? m.review.stillWaiting : copy?.title ?? (phase ? m.status.waitingTitle : m.homeUpdate.checkTitle);
  const body = stale ? m.review.stillWaitingBody : copy?.body ?? (phase ? m.status.waitingBody : m.homeUpdate.checkBody);
  const mark = phase === "waiting" && !stale ? <ActivityIndicator color={colors.accent} />
    : <Feather name={phase === "success" ? (intent?.verified ? "check-circle" : "user") : "alert-circle"} size={22} color={phase === "success" ? (intent?.verified ? colors.moneyPositive : colors.textMuted) : colors.attention} />;
  return (
    <Shell mark={mark} title={title} body={body} close={m.homeUpdate.close}>
      <Button label={stale ? m.homeUpdate.answer : m.homeUpdate.view} variant="secondary" size="sm" onPress={open} />
    </Shell>
  );
}

function Unfollowed() {
  const m = useMessages().pay;
  const { colors } = useTheme();
  return <Shell mark={<Feather name="clock" size={22} color={colors.textMuted} />} title={m.homeUpdate.unfollowedTitle} body={m.homeUpdate.unfollowedBody} close={m.homeUpdate.close} />;
}

function Shell({ mark, title, body, close, children }: { mark: React.ReactNode; title: string; body: string; close: string; children?: React.ReactNode }) {
  return (
    <Card testID="payment-update-card" style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {mark}
        <Text variant="bodyStrong" accessibilityRole="header" accessibilityLiveRegion="polite" style={{ flex: 1 }}>{title}</Text>
        <DismissButton label={close} onPress={clearPaymentUpdate} style={{ marginVertical: -10, marginRight: -10 }} />
      </View>
      <Text variant="label" color="textSecondary">{body}</Text>
      {children}
    </Card>
  );
}

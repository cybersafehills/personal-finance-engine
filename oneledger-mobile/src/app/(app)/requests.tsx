import { router } from "expo-router";
import { useCallback } from "react";
import { View } from "react-native";
import { PrivatePressable as Pressable } from "@/features/privacy/PrivatePressable";

import { FoldFigure } from "@/components/brand/FoldFigure";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, Text, SkeletonRows } from "@/components/ds";
import { listRequests } from "@/features/requests/actions";
import { requestAmountText, statusBadge } from "@/features/requests/input";
import { useQuery } from "@/hooks/useQuery";
import { formatDateTime } from "@/lib/kigali-time";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";

// Payment requests: ask someone to pay you with a link. OneLedger does not
// collect or verify the payment - you confirm it yourself when the money arrives.

export default function Requests() {
  const m = useMessages().pay;
  const load = useCallback(() => listRequests(), []);
  const { data, loading, refresh } = useQuery(load);

  return (
    <Screen>
      <ScreenHeader title={m.requests.title} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
        <View style={{ flexGrow: 1 }}><Button label={m.requests.newRequest} onPress={() => router.push("/request-new")} fullWidth /></View>
        <View style={{ flexGrow: 1 }}><Button label={m.requests.payTheirs} variant="secondary" onPress={() => router.push("/request-pay")} fullWidth /></View>
      </View>

      {loading && !data ? (
        <SkeletonRows count={5} label={m.common.loading} />
      ) : data && !data.ok ? (
        <EmptyState title={data.message} action={<Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : data && data.ok ? (
        data.requests.length === 0 ? (
          <EmptyState variant="setup" illustration={<FoldFigure pose="guide" height={112} />} title={m.requests.emptyTitle} description={m.requests.emptyBody} />
        ) : (
          data.requests.map((r) => {
            const b = statusBadge(r.status);
            const amount = requestAmountText(r.amountMinor, r.currency);
            return (
              <Pressable
                key={r.id}
                accessibilityRole="button"
                accessibilityLabel={m.requests.rowLabel(amount, r.recipientDisplay, b.label)}
                onPress={() => router.push({ pathname: "/request/[id]", params: { id: r.id } })}
              >
                <Card style={{ gap: space[1] }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3] }}>
                    <Text variant="bodyStrong">{amount}</Text>
                    <Badge variant={b.variant}>{b.label}</Badge>
                  </View>
                  <Text variant="caption" color="textMuted">
                    {r.reference ? `${r.reference} · ` : ""}{m.requests.created(formatDateTime(r.createdAt))}
                  </Text>
                </Card>
              </Pressable>
            );
          })
        )
      ) : null}
    </Screen>
  );
}

import { useMessages } from "@/i18n/messages";
import { router } from "expo-router";
import { useCallback } from "react";
import { View } from "react-native";
import { PrivatePressable as Pressable } from "@/features/privacy/PrivatePressable";

import { fetchCategories } from "@/api/mobile-api";
import { Badge, Button, Card, EmptyState, ProgressBar, Screen, ScreenHeader, Text, SkeletonRows } from "@/components/ds";
import { barFraction, countLabel, grandTotal, needsReview, shareLabel } from "@/features/categories/display";
import { useQuery } from "@/hooks/useQuery";
import { formatRwf } from "@/lib/money";
import { space } from "@/theme/tokens";

// Where your money has gone, all time, per category. The totals come from the
// web's canonical aggregation (the app only displays them); tapping a category
// opens the Transactions list filtered to it, like the web.
export default function Categories() {
  const msg = useMessages();
  const t = msg.activity.categories;
  const load = useCallback(() => fetchCategories(), []);
  const { data, loading, refresh } = useQuery(load);

  return (
    <Screen>

      <ScreenHeader title={t.title} subtitle={t.subtitle} />
      <Button label={t.rulesButton} variant="secondary" onPress={() => router.push("/categorization-rules")} />

      {loading && !data ? (
        <SkeletonRows count={5} label={msg.common.loading} />
      ) : data && !data.ok ? (
        <EmptyState
          title={data.message}
          action={
            data.reason === "unavailable" ? undefined : (
              <Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />
            )
          }
        />
      ) : data && data.categories.length === 0 ? (
        <EmptyState
          title={t.none}
          description={t.noneDetail}
        />
      ) : data ? (
        <>
          {data.truncated ? (
            <Card>
              <Text variant="label" color="attention" accessibilityRole="alert">
                {t.truncated}
              </Text>
            </Card>
          ) : null}
          {data.categories.map((c) => {
            const grand = grandTotal(data.categories);
            return (
              <Pressable
                key={c.category}
                accessibilityRole="button"
                accessibilityLabel={`${msg.activity.categoryName(c.category)}, ${formatRwf(c.totalRwf)}, ${countLabel(c.transactionCount)}. ${shareLabel(c.totalRwf, grand)}`}
                // navigate, not push: Transactions is a tab, and pushing it from a stacked
                // screen could stack a second copy of the tab shell.
                onPress={() => router.navigate({ pathname: "/transactions", params: { category: c.category } })}
              >
                <Card style={{ gap: space[2] }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[2] }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: space[2], flexShrink: 1 }}>
                      <Text variant="bodyStrong">{msg.activity.categoryName(c.category)}</Text>
                      {needsReview(c.category) ? <Badge variant="attention">{t.needsReview}</Badge> : null}
                    </View>
                    <Text variant="bodyStrong" tabular>
                      {formatRwf(c.totalRwf)}
                    </Text>
                  </View>
                  <ProgressBar
                    fraction={barFraction(c.totalRwf, grand)}
                    tone={needsReview(c.category) ? "attention" : "accent"}
                    label={t.shareOfSpending(msg.activity.categoryName(c.category))}
                  />
                  <Text variant="caption" color="textMuted">
                    {countLabel(c.transactionCount)}
                  </Text>
                </Card>
              </Pressable>
            );
          })}
        </>
      ) : null}
    </Screen>
  );
}

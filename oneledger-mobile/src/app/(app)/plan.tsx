import { Stack } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { Badge, Button, Card, EmptyState, Screen, Text } from "@/components/ds";
import { loadPlan } from "@/features/plan/queries";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { formatFullDateTime } from "@/lib/kigali-time";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { PLAN_COPY, planLabel, PLANS } from "../../../../web/shared/plans";

// A view only: nothing can be bought here, and there is deliberately no link to
// buy anywhere else (app store purchase rules would apply).
export default function PlanAndBilling() {
  const { colors } = useTheme();
  const { activeId, active } = useActiveSpace();
  const load = useCallback(async () => {
    if (!activeId) throw new Error("no space");
    return loadPlan(activeId);
  }, [activeId]);
  const { data, error, refresh } = useQuery(load);

  return (
    <Screen contentStyle={styles.content}>
      <Stack.Screen options={{ title: "Plan & billing", headerTitle: "", headerStyle: { backgroundColor: colors.background } }} />
      <View style={styles.gap}>
        <Text variant="display" accessibilityRole="header">Plan &amp; billing</Text>
        <Text color="textMuted">The plan for {active?.name ?? "this Space"}, and what each plan includes.</Text>
      </View>
      {data && error ? <Text variant="label" color="attention">Couldn&apos;t refresh. Showing the last details.</Text> : null}

      {!data ? (
        error
          ? <EmptyState title={error} action={<Button label="Try again" onPress={refresh} />} />
          : <ActivityIndicator accessibilityLabel="Loading your plan" color={colors.accent} />
      ) : (
        <>
          <Card style={styles.gap}>
            <Text variant="title" accessibilityRole="header">This Space is on the {planLabel(data.plan)} plan{data.onTrial ? " (trial)" : ""}.</Text>
            <Text color="textSecondary">
              {data.onTrial && data.trialEndsAt ? `Your trial runs until ${formatFullDateTime(data.trialEndsAt)}. ` : "There's nothing to buy in the app. "}
              Your own data, exports, deletion and account security are never behind a plan.
            </Text>
          </Card>
          {PLANS.map((plan) => (
            <Card key={plan} style={styles.gap}>
              <View style={styles.titleRow}>
                <Text variant="bodyStrong" accessibilityRole="header">{planLabel(plan)}</Text>
                {plan === data.plan ? <Badge variant="accent">Current</Badge> : null}
              </View>
              <Text variant="label" color="textMuted">{PLAN_COPY[plan].blurb}</Text>
              {PLAN_COPY[plan].includes.map((item) => <Text key={item} variant="label">•  {item}</Text>)}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, gap: space[4] },
  gap: { gap: space[2] },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
});

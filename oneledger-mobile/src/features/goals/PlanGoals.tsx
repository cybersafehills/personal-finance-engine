import { router } from "expo-router";
import { useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Button, Card, ProgressBar, Text } from "@/components/ds";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";

import { formatAmount } from "../../../../web/shared/financial";
import { isReached, percentComplete, sortGoals } from "./display";
import { getGoals } from "./queries";

const SHOWN = 2;

/**
 * Goals on the Plan tab: the first couple of active ones and the way to the rest.
 * Progress is the database's figure; nothing here moves money into a goal.
 */
export function PlanGoals({ workspaceId }: { workspaceId: string }) {
  const { amountsHidden } = usePrivacy();
  const load = useCallback(async () => ({ workspaceId, goals: sortGoals(await getGoals()) }), [workspaceId]);
  const { data, error, refresh } = useQuery(load);
  // Never another Space's goals while this one loads.
  const goals = data?.workspaceId === workspaceId ? data.goals : null;
  const active = goals?.filter((g) => g.status === "active") ?? [];
  const money = (minor: number, currency: string) => (Number.isSafeInteger(minor) ? formatAmount(minor, currency, false) : "Amount unavailable");

  return <View style={styles.section}>
    <View style={styles.heading}>
      <Text variant="heading" accessibilityRole="header">Goals</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="All goals" onPress={() => router.push("/goals")} style={styles.link}>
        <Text variant="label" color="accent">All goals →</Text>
      </Pressable>
    </View>
    <Card style={styles.card}>
      {!goals ? (error
        ? <><Text variant="label" color="textSecondary">Couldn’t load your goals.</Text><Button label="Retry goals" variant="secondary" onPress={refresh} /></>
        : <Text variant="label" color="textMuted">Loading goals…</Text>)
        : !active.length ? <Text variant="label" color="textMuted">No active goals.</Text>
        : active.slice(0, SHOWN).map((goal) => <View key={goal.id} style={styles.goal}>
          <Text variant="bodyStrong">{goal.name}</Text>
          {amountsHidden ? <Text variant="label" color="textMuted">Amounts hidden</Text> : <>
            <ProgressBar fraction={percentComplete(goal) / 100} tone={isReached(goal) ? "positive" : "accent"} label={`${goal.name} progress`} />
            <Text variant="label" color="textSecondary" tabular>{`${money(goal.currentMinor, goal.currency)} of ${money(goal.targetMinor, goal.currency)}`}</Text>
          </>}
        </View>)}
      {active.length > SHOWN ? <Text variant="caption" color="textMuted">{`${active.length - SHOWN} more in All goals`}</Text> : null}
    </Card>
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  link: { minHeight: 44, justifyContent: "center" },
  card: { gap: 14 },
  goal: { gap: 6 },
});

import { router } from "expo-router";
import { useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Button, Card, ProgressBar, Text } from "@/components/ds";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { amountText } from "@/features/bills/server-words";

import { isReached, percentComplete, sortGoals } from "./display";
import { getGoals } from "./queries";

const SHOWN = 2;

/**
 * Goals on the Plan tab: the first couple of active ones and the way to the rest.
 * Progress is the database's figure; nothing here moves money into a goal.
 */
export function PlanGoals({ workspaceId }: { workspaceId: string }) {
  const { amountsHidden } = usePrivacy();
  const m = useMessages();
  const words = m.planning.goals;
  const load = useCallback(async () => ({ workspaceId, goals: sortGoals(await getGoals()) }), [workspaceId]);
  const { data, error, refresh } = useQuery(load);
  // Never another Space's goals while this one loads.
  const goals = data?.workspaceId === workspaceId ? data.goals : null;
  const active = goals?.filter((g) => g.status === "active") ?? [];
  const money = (minor: number, currency: string) => (Number.isSafeInteger(minor) ? amountText(minor, currency) : m.planning.amountUnavailable);

  return <View style={styles.section}>
    <View style={styles.heading}>
      <Text variant="heading" accessibilityRole="header">{words.title}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={words.all} onPress={() => router.push("/goals")} style={styles.link}>
        <Text variant="label" color="accent">{words.allLink}</Text>
      </Pressable>
    </View>
    <Card style={styles.card}>
      {!goals ? (error
        ? <><Text variant="label" color="textSecondary">{words.loadFailed}</Text><Button label={words.retry} variant="secondary" onPress={refresh} /></>
        : <Text variant="label" color="textMuted">{words.loading}</Text>)
        : !active.length ? <Text variant="label" color="textMuted">{words.noActive}</Text>
        : active.slice(0, SHOWN).map((goal) => <View key={goal.id} style={styles.goal}>
          <Text variant="bodyStrong">{goal.name}</Text>
          {amountsHidden ? <Text variant="label" color="textMuted">{m.planning.amountsHidden}</Text> : <>
            <ProgressBar fraction={percentComplete(goal) / 100} tone={isReached(goal) ? "positive" : "accent"} label={words.progressLabel(goal.name)} />
            <Text variant="label" color="textSecondary" tabular>{words.pairOf(money(goal.currentMinor, goal.currency), money(goal.targetMinor, goal.currency))}</Text>
          </>}
        </View>)}
      {active.length > SHOWN ? <Text variant="caption" color="textMuted">{words.more(active.length - SHOWN)}</Text> : null}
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

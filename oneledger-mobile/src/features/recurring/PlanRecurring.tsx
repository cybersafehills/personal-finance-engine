import { router } from "expo-router";
import { useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Button, Card, Text } from "@/components/ds";
import { useMoreFlags } from "@/features/more/flags-cache";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";

import { dueText } from "../../../../web/shared/recurrence";
import { kigaliToday, recurringAmount } from "./display";
import { listRecurring } from "./queries";

const SHOWN = 3;

/**
 * Recurring payments on the Plan tab, under Goals: the next few due and the way to
 * all of them. Hidden unless the server turns the feature on for this Space.
 */
export function PlanRecurring({ workspaceId }: { workspaceId: string }) {
  const on = useMoreFlags()?.recurring === true;
  return on ? <Section workspaceId={workspaceId} /> : null;
}

function Section({ workspaceId }: { workspaceId: string }) {
  const { amountsHidden } = usePrivacy();
  const load = useCallback(async () => ({ workspaceId, list: await listRecurring() }), [workspaceId]);
  const { data, error, refresh } = useQuery(load);
  const list = data?.workspaceId === workspaceId ? data.list : null;
  const active = list?.filter((p) => p.status === "active") ?? [];
  const today = kigaliToday();

  return <View style={styles.section}>
    <View style={styles.heading}>
      <Text variant="heading" accessibilityRole="header">Recurring</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="All recurring payments" onPress={() => router.push("/recurring")} style={styles.link}>
        <Text variant="label" color="accent">All recurring →</Text>
      </Pressable>
    </View>
    <Card style={styles.card}>
      {!list ? (error
        ? <><Text variant="label" color="textSecondary">Couldn’t load your recurring payments.</Text><Button label="Retry recurring" variant="secondary" onPress={refresh} /></>
        : <Text variant="label" color="textMuted">Loading…</Text>)
        : !active.length ? <>
          <Text variant="label" color="textMuted">Rent, fees or salary that come round again? Add them and see what’s due next.</Text>
          <Button label="Add a recurring payment" variant="secondary" onPress={() => router.push("/recurring-edit")} />
        </>
        : active.slice(0, SHOWN).map((p) => <View key={p.id} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{p.name}</Text>
            <Text variant="label" color="textSecondary">{dueText(p.nextDueDate, today, p.direction)}</Text>
          </View>
          <Text variant="label" tabular>{amountsHidden ? "••••" : recurringAmount(p)}</Text>
        </View>)}
      {active.length > SHOWN ? <Text variant="caption" color="textMuted">{`${active.length - SHOWN} more in All recurring`}</Text> : null}
    </Card>
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  link: { minHeight: 44, justifyContent: "center" },
  card: { gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
});

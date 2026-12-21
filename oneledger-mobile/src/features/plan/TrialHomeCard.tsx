import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Button, Card, Text } from "@/components/ds";
import { ProgressBar } from "@/components/ds/ProgressBar";
import { useQuery } from "@/hooks/useQuery";
import { deviceStore } from "@/lib/device-store";
import { useMessages } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { loadPlan } from "./queries";
import { TRIAL_DAYS, trialProgress } from "./trial";
import { dayMonth as formatDayMonth, tierLabel } from "./words";

/** A running trial on Home. Dismissing hides it on this phone for that trial. */
export function TrialHomeCard({ userId, spaceId }: { userId: string; spaceId: string }) {
  const { colors } = useTheme();
  const t = useMessages().paid.trial;
  // The days left are counted from when the plan was read, refreshed every five minutes and on return.
  const load = useCallback(async () => ({ ...(await loadPlan(spaceId)), readAt: Date.now() }), [spaceId]);
  const { data } = useQuery(load, { refreshIntervalMs: 300000 });
  const endsAt = data?.onTrial ? data.trialEndsAt : null;
  const key = endsAt ? `ol.trial-card.v1.${userId}.${spaceId}.${Date.parse(endsAt)}` : null;
  // Hidden until the stored choice is known, so a dismissed card never flashes.
  const [stored, setStored] = useState<{ key: string; dismissed: boolean } | null>(null);
  useEffect(() => {
    if (!key) return;
    let off = false;
    void deviceStore.get(key).catch(() => null).then(value => { if (!off) setStored({ key, dismissed: value === "dismissed" }); });
    return () => { off = true; };
  }, [key]);
  if (!data || !endsAt || !key || stored?.key !== key || stored.dismissed) return null;
  const { daysLeft, daysUsed } = trialProgress(endsAt, data.readAt);
  if (daysLeft === 0) return null;
  const title = data.storedPlan === "free" ? t.homeTitle : t.homeTitlePlan(tierLabel(data.storedPlan));
  const dismiss = () => {
    setStored({ key, dismissed: true });
    void deviceStore.set(key, "dismissed").catch(() => {});
  };
  return <Card style={styles.card}>
    <View style={styles.head}>
      <View style={styles.grow}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" color="textSecondary">{t.daysRemaining(daysLeft)}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t.dismiss} onPress={dismiss} style={styles.dismiss}><Feather name="x" size={20} color={colors.textMuted}/></Pressable>
    </View>
    {daysUsed === null ? null : <ProgressBar fraction={daysUsed / TRIAL_DAYS} label={t.daysUsedLabel}/>}
    <Text variant="caption" color="textSecondary">{daysUsed === null ? "" : t.daysUsed(daysUsed, TRIAL_DAYS)}{t.ends(formatDayMonth(endsAt))}</Text>
    <Button label={t.manage} variant="secondary" size="sm" onPress={() => router.push("/plan-billing")}/>
  </Card>;
}
const styles = StyleSheet.create({
  card: { padding: 16, gap: 8 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  grow: { flex: 1, gap: 2 },
  dismiss: { width: 44, height: 44, marginTop: -10, marginRight: -10, alignItems: "center", justifyContent: "center" },
});

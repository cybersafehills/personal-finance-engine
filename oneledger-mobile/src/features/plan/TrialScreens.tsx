import Feather from "@expo/vector-icons/Feather";
import { Platform, ScrollView, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { formatDayMonth } from "@/lib/kigali-time";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { formatRwf, INTERVALS, PLANS, priceRwf, type PlanSelection } from "./catalog";
import { PlanArt } from "./PlanArt";
import { PLAN_ROOM } from "./rooms";
import { TRIAL_DAYS, trialSchedule } from "./trial";

function Action({ label, busy, onPress }: { label: string; busy?: boolean; onPress(): void }) {
  const styles = useStyles();
  return <PressableScale accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={onPress} style={() => styles.cta}>
    <Text variant="bodyStrong" color="onSolid">{label}</Text>
  </PressableScale>;
}

/** What happens, and when money moves, before anyone starts a trial. */
export function TrialTimeline({ selection, now, tileSize, busy, error, onStart }: {
  selection: PlanSelection; now: number; tileSize: number; busy: boolean; error: string | null; onStart(): void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const plan = PLANS.find(p => p.id === selection.plan)!;
  const { label, unit } = INTERVALS[selection.interval];
  const price = formatRwf(priceRwf(selection.plan, selection.interval)!);
  const { room, ink } = PLAN_ROOM[selection.plan];
  const { remindOn, firstPaymentOn } = trialSchedule(now);
  const steps = [
    { icon: "unlock", when: "Today", what: `${plan.name} opens in full. You pay nothing.` },
    { icon: "bell", when: formatDayMonth(remindOn), what: "We remind you that your trial is ending." },
    { icon: "credit-card", when: formatDayMonth(firstPaymentOn), what: `First payment of ${price}, then every ${unit} until you cancel.` },
  ] as const;
  return <>
    <ScrollView testID="trial-timeline" style={styles.scroll} contentContainerStyle={styles.body}>
      <PlanArt plan={selection.plan} size={tileSize}/>
      <View style={styles.heading}>
        <Text variant="title" accessibilityRole="header" style={styles.center}>How your free trial works</Text>
        <Text color="textSecondary" style={styles.center}>OneLedger {plan.name} · {label}</Text>
      </View>
      <View style={styles.steps}>{steps.map(step => <View key={step.icon} accessible style={styles.step}>
        <View style={[styles.icon, { backgroundColor: colors[room] }]}><Feather name={step.icon} size={16} color={colors[ink]}/></View>
        <View style={styles.grow}><Text variant="bodyStrong">{step.when}</Text><Text variant="caption" color="textSecondary">{step.what}</Text></View>
      </View>)}</View>
      <Text variant="caption" color="textSecondary" style={styles.center}>To pay nothing, cancel in your {Platform.OS === "android" ? "Google Play" : "App Store"} subscriptions at least 24 hours before {formatDayMonth(firstPaymentOn)}.</Text>
    </ScrollView>
    <View style={styles.footer}>
      {error ? <Text variant="caption" color="danger" accessibilityRole="alert" style={styles.center}>{error}</Text> : null}
      <Action label={`Start my ${TRIAL_DAYS}-day free trial`} busy={busy} onPress={onStart}/>
      <Text variant="caption" style={styles.center}>No payment today · Then {price}/{unit} · Renews until you cancel</Text>
    </View>
  </>;
}

/** Shown only after billing confirms that a trial started. */
export function TrialStarted({ selection, endsAt, tileSize, onDone }: {
  selection: PlanSelection; endsAt: string; tileSize: number; onDone(): void;
}) {
  const styles = useStyles();
  const plan = PLANS.find(p => p.id === selection.plan)!;
  const { unit } = INTERVALS[selection.interval];
  return <>
    <ScrollView testID="trial-started" style={styles.scroll} contentContainerStyle={[styles.body, styles.middle]}>
      <PlanArt plan={selection.plan} size={Math.round(tileSize * 1.3)}/>
      <View style={styles.heading}>
        <Text variant="title" accessibilityRole="header" style={styles.center}>Your {plan.name} trial has started</Text>
        <Text color="textSecondary" style={styles.center}>Free until {formatDayMonth(endsAt)}. Then {formatRwf(priceRwf(selection.plan, selection.interval)!)} every {unit} until you cancel.</Text>
      </View>
    </ScrollView>
    <View style={styles.footer}><Action label="Explore OneLedger" onPress={onDone}/></View>
  </>;
}
const useStyles = makeStyles(c => StyleSheet.create({
  scroll: { flex: 1 }, body: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 16, gap: 16 },
  middle: { flexGrow: 1, justifyContent: "center" },
  heading: { gap: 4 }, center: { textAlign: "center" }, grow: { flex: 1 },
  steps: { gap: 8 },
  step: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 18, backgroundColor: c.surface },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  footer: { flexShrink: 0, paddingHorizontal: 20, paddingVertical: 8, gap: 8 },
  cta: { minHeight: 52, borderRadius: 28, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, backgroundColor: c.heroStart },
}));

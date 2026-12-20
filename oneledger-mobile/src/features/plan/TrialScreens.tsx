import Feather from "@expo/vector-icons/Feather";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { useMessages } from "@/i18n/messages";
import { formatDayMonth } from "@/lib/kigali-time";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import type { StoreOffer } from "./billing";
import { INTERVALS, PLANS, type PlanSelection } from "./catalog";
import { PlanArt } from "./PlanArt";
import { PLAN_ROOM } from "./rooms";
import { firstPaymentDate } from "./trial";

function Action({ label, busy, onPress }: { label: string; busy?: boolean; onPress(): void }) {
  const styles = useStyles();
  return <PressableScale accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={onPress} style={() => styles.cta}>
    <Text variant="bodyStrong" color="onSolid">{label}</Text>
  </PressableScale>;
}

/** What happens, and when money moves, before anyone starts a trial. */
export function TrialTimeline({ selection, offer, now, tileSize, busy, error, onStart, onTerms, onPrivacy }: {
  selection: PlanSelection; offer: StoreOffer; now: number; tileSize: number; busy: boolean; error: string | null; onStart(): void; onTerms(): void; onPrivacy(): void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const all = useMessages();
  const m = all.growth.plan;
  const plan = PLANS.find(p => p.id === selection.plan)!;
  const label = all.plans.intervals[selection.interval] ?? INTERVALS[selection.interval].label;
  const unit = all.plans.units[selection.interval] ?? INTERVALS[selection.interval].unit;
  const { price } = offer;
  const days = offer.trialDays ?? 0;
  const { room, ink } = PLAN_ROOM[selection.plan];
  const firstPaymentOn = firstPaymentDate(now, days);
  const steps = [
    { icon: "unlock", when: m.today, what: m.opensInFull(plan.name) },
    { icon: "clock", when: m.duringTrial, what: m.homeShowsDays },
    { icon: "credit-card", when: formatDayMonth(firstPaymentOn), what: m.firstPayment(price, unit) },
  ] as const;
  return <>
    <ScrollView testID="trial-timeline" style={styles.scroll} contentContainerStyle={styles.body}>
      <PlanArt plan={selection.plan} size={tileSize}/>
      <View style={styles.heading}>
        <Text variant="title" accessibilityRole="header" style={styles.center}>{m.howTrialWorks}</Text>
        <Text color="textSecondary" style={styles.center}>{m.planAndPeriod(plan.name, label)}</Text>
      </View>
      <View style={styles.steps}>{steps.map(step => <View key={step.icon} accessible style={styles.step}>
        <View style={[styles.icon, { backgroundColor: colors[room] }]}><Feather name={step.icon} size={16} color={colors[ink]}/></View>
        <View style={styles.grow}><Text variant="bodyStrong">{step.when}</Text><Text variant="caption" color="textSecondary">{step.what}</Text></View>
      </View>)}</View>
      <Text variant="caption" color="textSecondary" style={styles.center}>{m.cancelBefore(formatDayMonth(firstPaymentOn))}</Text>
    </ScrollView>
    <View style={styles.footer}>
      {error ? <Text variant="caption" color="danger" accessibilityRole="alert" style={styles.center}>{error}</Text> : null}
      <Action label={m.startTrial(days)} busy={busy} onPress={onStart}/>
      <Text variant="caption" style={styles.center}>{m.noPaymentToday(price, unit)}</Text>
      <View style={styles.links}>
        <Pressable accessibilityRole="link" accessibilityLabel={m.termsOfUse} onPress={onTerms} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>{m.terms}</Text></Pressable>
        <Pressable accessibilityRole="link" accessibilityLabel={m.privacyNotice} onPress={onPrivacy} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>{m.privacy}</Text></Pressable>
      </View>
    </View>
  </>;
}

/** Shown only after billing confirms that a trial started. */
export function TrialStarted({ selection, price, endsAt, tileSize, onDone }: {
  selection: PlanSelection; price: string | null; endsAt: string; tileSize: number; onDone(): void;
}) {
  const styles = useStyles();
  const all = useMessages();
  const m = all.growth.plan;
  const plan = PLANS.find(p => p.id === selection.plan)!;
  const unit = all.plans.units[selection.interval] ?? INTERVALS[selection.interval].unit;
  return <>
    <ScrollView testID="trial-started" style={styles.scroll} contentContainerStyle={[styles.body, styles.middle]}>
      <PlanArt plan={selection.plan} size={Math.round(tileSize * 1.3)}/>
      <View style={styles.heading}>
        <Text variant="title" accessibilityRole="header" style={styles.center}>{m.trialStarted(plan.name)}</Text>
        <Text color="textSecondary" style={styles.center}>{m.freeUntil(formatDayMonth(endsAt), price, unit)}</Text>
      </View>
    </ScrollView>
    <View style={styles.footer}><Action label={m.explore} onPress={onDone}/></View>
  </>;
}
const useStyles = makeStyles(c => StyleSheet.create({
  scroll: { flex: 1 }, body: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 16, gap: 16 },
  middle: { flexGrow: 1, justifyContent: "center" },
  heading: { gap: 4 }, center: { textAlign: "center" }, grow: { flex: 1 },
  steps: { gap: 8 },
  step: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 18, backgroundColor: c.surface },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  links: { flexDirection: "row", justifyContent: "center", gap: 8 },
  link: { minHeight: 44, minWidth: 56, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  underline: { textDecorationLine: "underline" },
  footer: { flexShrink: 0, paddingHorizontal: 20, paddingVertical: 8, gap: 8 },
  cta: { minHeight: 52, borderRadius: 28, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, backgroundColor: c.heroStart },
}));

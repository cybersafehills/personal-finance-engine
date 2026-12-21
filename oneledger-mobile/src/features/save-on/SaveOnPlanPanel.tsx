import { router } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";

import { fetchSaveOnPlan, nextSaveOnPart, stopSaveOn } from "@/api/mobile-api";
import { Button, Card, Text } from "@/components/ds";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { makeStyles } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import { bearerText } from "@/features/bills/server-words";

import { rwf } from "./format";

/**
 * The parts of a Save On plan, shown on the payment screen of any one part. Every part
 * is an ordinary payment the person sends and confirms themselves; the next part opens
 * only once the previous one is settled (the server enforces it, this only reflects it).
 * `refreshKey` changes when the payment's own state does, so the panel re-reads the plan.
 */
export function SaveOnPlanPanel({
  planId,
  currentIntentId,
  refreshKey,
  compact = false,
}: {
  planId: string;
  currentIntentId: string;
  refreshKey: string;
  /** Minimal: one line, a bar per transfer, only the next action. */
  compact?: boolean;
}) {
  const styles = useStyles();
  const planning = useMessages().planning;
  const words = planning.saveOn;
  const load = useCallback(() => fetchSaveOnPlan(planId), [planId, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, refresh } = useQuery(load);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // A plan that can't be read is simply not shown: the payment itself still works.
  if (!data || !data.ok) return null;
  const { plan } = data;
  const t = words.plan;
  const total = plan.plannedPartsMinor.length;
  const next = plan.next;

  async function onNext() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const res = await nextSaveOnPart(planId);
    setBusy(false);
    if (!res.ok) {
      setProblem(bearerText(res.message, "saveOn"));
      refresh();
      return;
    }
    router.replace({ pathname: "/pay/[id]", params: { id: res.intent.id } });
  }

  async function onStop() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const res = await stopSaveOn(planId);
    setBusy(false);
    if (!res.ok) setProblem(bearerText(res.message, "saveOn"));
    refresh();
  }

  const statusLine = next.status === "waiting" ? { text: t.waiting(next.index - 1), color: "textSecondary" as const }
    : next.status === "blocked" ? { text: t.blocked, color: "attention" as const }
    : next.status === "complete" ? { text: t.complete, color: "textSecondary" as const }
    : next.status === "stopped" ? { text: t.stopped, color: "textSecondary" as const }
    : null;
  const hereIndex = plan.parts.find((p) => p.intentId === currentIntentId)?.index ?? null;

  // Minimal: which transfer this is, a bar per transfer, and only what to do next.
  if (compact) {
    return (
      <View style={styles.compact} accessible={false}>
        <View style={styles.compactHead}>
          <Text variant="bodyStrong" tabular>{hereIndex ? planning.saveOnMinimal.transferOf(hereIndex, total) : t.title(total)}</Text>
          <Text variant="caption" color="textMuted">{words.name}</Text>
        </View>
        <View style={styles.bars} accessibilityLabel={planning.saveOnMinimal.prepared(plan.parts.length, total)}>
          {plan.plannedPartsMinor.map((amount, i) => {
            const prepared = plan.parts.find((p) => p.index === i + 1);
            const here = prepared?.intentId === currentIntentId;
            return (
              <View key={i} style={styles.barCell}>
                <View style={[styles.bar, !!prepared && styles.barDone, here && styles.barHere]} />
                <Text variant="caption" color={here ? "textPrimary" : "textMuted"} tabular>{rwf(amount)}</Text>
              </View>
            );
          })}
        </View>
        {statusLine ? <Text variant="caption" color={statusLine.color}>{statusLine.text}</Text> : null}
        {next.status === "ready" ? <Button label={t.prepareNext(next.index)} fullWidth loading={busy} onPress={onNext} /> : null}
        {next.status !== "stopped" && next.status !== "complete" ? (
          <Button label={t.stop} variant="ghost" size="sm" disabled={busy} onPress={onStop} />
        ) : null}
        {problem ? <Text variant="caption" color="attention" accessibilityRole="alert">{problem}</Text> : null}
      </View>
    );
  }

  return (
    <Card style={{ gap: space[2] }} accessibilityLabel={t.title(total)}>
      <Text variant="caption" color="accent">
        {words.name.toUpperCase()}
      </Text>
      <Text variant="bodyStrong">{t.title(total)}</Text>
      <Text variant="label" color="textSecondary">
        {plan.kind === "capacity" ? t.subtitleCapacity : t.subtitleSaving}
      </Text>

      {/* Numbers, never ticks: a part you confirmed yourself is not proof the money arrived. */}
      <View style={{ gap: space[2] }}>
        {plan.plannedPartsMinor.map((amount, i) => {
          const prepared = plan.parts.find((p) => p.index === i + 1);
          const here = prepared?.intentId === currentIntentId;
          return (
            <View key={i} style={[styles.step, here && styles.stepHere]}>
              <View style={[styles.number, !!prepared && styles.numberPrepared]}>
                <Text variant="caption" color={prepared ? "onSolid" : "textSecondary"}>{String(i + 1)}</Text>
              </View>
              <Text variant={here ? "bodyStrong" : "label"} tabular style={styles.stepText}>
                {words.partRow(i + 1, rwf(amount))}
                {here ? `  ·  ${t.thisPayment}` : ""}
              </Text>
            </View>
          );
        })}
      </View>

      {plan.remainingMinor !== "0" && next.status !== "stopped" ? (
        <Text variant="caption" color="textMuted">
          {t.remaining(rwf(plan.remainingMinor))}
        </Text>
      ) : null}
      {next.status === "waiting" ? (
        <Text variant="label" color="textSecondary">
          {t.waiting(next.index - 1)}
        </Text>
      ) : null}
      {next.status === "blocked" ? (
        <Text variant="label" color="attention">
          {t.blocked}
        </Text>
      ) : null}
      {next.status === "complete" ? (
        <Text variant="label" color="textSecondary">
          {t.complete}
        </Text>
      ) : null}
      {next.status === "stopped" ? (
        <Text variant="label" color="textSecondary">
          {t.stopped}
        </Text>
      ) : null}

      {next.status === "ready" ? (
        <Button label={t.prepareNext(next.index)} fullWidth loading={busy} onPress={onNext} />
      ) : null}
      {next.status !== "stopped" && next.status !== "complete" ? (
        <Button label={t.stop} variant="secondary" fullWidth disabled={busy} onPress={onStop} />
      ) : null}
      {problem ? (
        <Text variant="caption" color="attention" accessibilityRole="alert">
          {problem}
        </Text>
      ) : null}
      <Text variant="caption" color="textMuted">
        {t.feesNote}
      </Text>
    </Card>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  step: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[2], borderRadius: radii.control, borderWidth: 1, borderColor: c.borderSubtle },
  stepHere: { borderColor: c.accent, backgroundColor: c.accentBg },
  stepText: { flex: 1 },
  number: { minWidth: 28, minHeight: 28, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.borderStrong },
  compact: { gap: space[2], paddingVertical: space[2] },
  compactHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  bars: { flexDirection: "row", gap: space[2] },
  barCell: { flex: 1, gap: 4 },
  bar: { height: 4, borderRadius: 2, backgroundColor: c.borderSubtle },
  barDone: { backgroundColor: c.borderStrong },
  barHere: { backgroundColor: c.textPrimary },
  numberPrepared: { backgroundColor: c.accentSolid, borderColor: c.accentSolid },
}));

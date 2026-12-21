import { useMessages } from "@/i18n/messages";
import { useMemo, useState } from "react";
import { View } from "react-native";

import { Button, Card, FilterBar, Text, TextField } from "@/components/ds";
import { trendWindow } from "@/features/home/trend-range";
import { kigaliDateKey } from "@/lib/kigali-time";
import { space } from "@/theme/tokens";

import { insightPeriods, type PeriodId } from "./period";

// The period choice shared by Insights, All wallets together and Business cash flow: the ready-made
// periods plus the person's own dates (whole Kigali days, up to 400).

export type ChosenPeriod = { from: string; to: string; custom: boolean };
type Choice = PeriodId | "custom";

export function usePeriodChoice() {
  const [openedAt] = useState(() => new Date());
  const periods = useMemo(() => insightPeriods(openedAt), [openedAt]);
  const [selected, setSelected] = useState<Choice>("this_month");
  // The dates in use. Until the first Apply, the last ready-made period stays on screen.
  const [applied, setApplied] = useState<ChosenPeriod | null>(null);
  const [last, setLast] = useState<PeriodId>("this_month");
  const preset = periods.find((p) => p.id === last) ?? periods[0];
  const period: ChosenPeriod = selected === "custom" && applied
    ? applied
    : { from: preset.from, to: preset.to, custom: false };
  return {
    periods,
    selected,
    period,
    openedAt,
    select(id: Choice) {
      setSelected(id);
      if (id !== "custom") setLast(id);
    },
    apply: setApplied,
  };
}

export function PeriodPicker({ choice }: { choice: ReturnType<typeof usePeriodChoice> }) {
  const { periods, selected, openedAt, select, apply } = choice;
  const [from, setFrom] = useState(() => kigaliDateKey(new Date(openedAt.getTime() - 30 * 86_400_000).toISOString()));
  const [to, setTo] = useState(() => kigaliDateKey(openedAt.toISOString()));
  const [error, setError] = useState<string | null>(null);
  const t = useMessages().insights.period;
  const presetLabel: Record<PeriodId, string> = { this_month: t.thisMonth, last_month: t.lastMonth, last_30_days: t.last30 };

  function submit() {
    try {
      const window = trendWindow({ kind: "custom", from: from.trim(), to: to.trim() }, new Date());
      apply({ from: window.from, to: window.to, custom: true });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.checkDates);
    }
  }

  return (
    <>
      <FilterBar
        label={t.label}
        allLabel={null}
        showLabel={false}
        options={[...periods.map((p) => ({ value: p.id, label: presetLabel[p.id] })), { value: "custom", label: t.custom }]}
        value={selected}
        onChange={(v) => v && select(v as Choice)}
      />
      {selected === "custom" ? (
        <Card style={{ gap: space[3] }}>
          <View style={{ flexDirection: "row", gap: space[3] }}>
            <View style={{ flex: 1 }}><TextField label={t.fromDate} placeholder={t.datePlaceholder} value={from} onChangeText={setFrom} autoCapitalize="none" /></View>
            <View style={{ flex: 1 }}><TextField label={t.toDate} placeholder={t.datePlaceholder} value={to} onChangeText={setTo} autoCapitalize="none" /></View>
          </View>
          {error ? <Text variant="label" color="attention" accessibilityLiveRegion="polite">{error}</Text> : null}
          <Button label={t.show} variant="secondary" onPress={submit} />
        </Card>
      ) : null}
    </>
  );
}

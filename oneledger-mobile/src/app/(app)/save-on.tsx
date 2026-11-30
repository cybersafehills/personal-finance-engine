import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Pressable, View } from "react-native";

import { fetchSaveOnPrefs, saveSaveOnPrefs } from "@/api/mobile-api";
import { Button, Card, Chip, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import { SAVE_ON } from "@/features/save-on/messages";
import { SaveOnSavingsCard } from "@/features/save-on/SaveOnSavingsCard";
import { rwf } from "@/features/save-on/format";
import type { SaveOnLevels, SaveOnPrefs, SaveOnThreshold } from "@/features/save-on/types";
import { useQuery } from "@/hooks/useQuery";
import { useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

const S = SAVE_ON.settings;
const ORDER: SaveOnThreshold[] = ["any", "balanced", "bigger"];

function describe(value: SaveOnThreshold, levels: SaveOnLevels) {
  const l = S.levels[value];
  return {
    title: "tag" in l ? `${l.name} (${l.tag})` : l.name,
    hint: "hint" in l ? l.hint : levels[value] ? S.atLeast(rwf(levels[value]!), value === "bigger") : S.noFigure,
  };
}

export default function SaveOn() {
  const { colors } = useTheme();
  const load = useCallback(() => fetchSaveOnPrefs(), []);
  const { data, loading, refresh } = useQuery(load);
  const [local, setLocal] = useState<SaveOnPrefs | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [example, setExample] = useState(false);
  const prefs = local ?? (data?.ok ? data.preferences : null);
  const levels: SaveOnLevels = data?.ok ? data.levels : {};

  async function save(next: SaveOnPrefs) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    const before = prefs;
    setLocal(next);
    setStatus(null);
    try {
      const res = await saveSaveOnPrefs(next);
      if (res.ok) { setLocal(res.preferences); setStatus(S.saved); }
      else { setLocal(before); setStatus(res.message); }
    } catch {
      setLocal(before);
      setStatus("Couldn't save your choice. Try again.");
    } finally { saving.current = false; setBusy(false); }
  }

  return (
    <Screen contentStyle={{ gap: space[5] }}>
      <ScreenHeader title="Save On" />
      <Card style={{ backgroundColor: colors.accentBg, padding: space[5], gap: space[3] }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
          <Feather name="zap" size={22} color={colors.accent} />
          <Text variant="bodyStrong" color="accent">SMALLER FEES. SAME PAYMENT.</Text>
        </View>
        <Text variant="display">Send smarter.{"\n"}Keep more.</Text>
        <Text style={{ fontSize: 17, lineHeight: 25 }} color="textSecondary">Save On checks whether sending in parts could lower your transfer fees. You choose before paying.</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
          <View style={{ flex: 1, padding: space[3], borderRadius: 12, backgroundColor: colors.surface }}><Text variant="caption" color="textMuted">One payment</Text><Text variant="heading">Full amount</Text></View>
          <Feather name="arrow-right" size={20} color={colors.accent} />
          <View style={{ flex: 1, padding: space[3], borderRadius: 12, backgroundColor: colors.surface }}><Text variant="caption" color="moneyPositive">When it costs less</Text><Text variant="heading" color="moneyPositive">Smaller parts</Text></View>
        </View>
      </Card>

      {!prefs ? loading ? <Text>Loading your choice…</Text> : <EmptyState title={data && !data.ok ? data.message : S.loadFailed} action={<Button label="Try again" onPress={refresh} />} /> : (
        <Card style={{ gap: space[4] }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
            <View style={{ flex: 1, gap: space[1] }}>
              <Text variant="heading">Find lower fees</Text>
              <Text color="textSecondary">For MTN to MTN transfers</Text>
            </View>
            <Text variant="bodyStrong" color={prefs.feeSavingEnabled ? "moneyPositive" : "textMuted"}>{prefs.feeSavingEnabled ? "On" : "Off"}</Text>
          </View>
          <View style={{ flexDirection: "row", gap: space[3], opacity: busy ? 0.5 : 1 }} pointerEvents={busy ? "none" : "auto"}>
            <Chip label={S.on} selected={prefs.feeSavingEnabled} onPress={() => void save({ ...prefs, feeSavingEnabled: true })} />
            <Chip label={S.off} selected={!prefs.feeSavingEnabled} onPress={() => void save({ ...prefs, feeSavingEnabled: false })} />
          </View>
          {prefs.feeSavingEnabled ? <View style={{ gap: space[2] }}>
            <Text variant="bodyStrong">When should we suggest a split?</Text>
            {ORDER.map((value) => {
              const c = describe(value, levels);
              const selected = prefs.threshold === value;
              return <Pressable key={value} accessibilityRole="button" accessibilityLabel={selected ? `${c.title}, selected` : c.title} accessibilityState={{ selected, disabled: busy }} disabled={busy} onPress={() => void save({ ...prefs, threshold: value })}
                style={{ minHeight: 76, padding: space[4], borderRadius: 14, borderWidth: selected ? 2 : 1, borderColor: selected ? colors.accent : colors.borderSubtle, backgroundColor: selected ? colors.accentBg : colors.surface, gap: space[1] }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}><Text variant="heading" color={selected ? "accent" : "textPrimary"} style={{ flex: 1 }}>{c.title}</Text><Feather name={selected ? "check-circle" : "circle"} size={20} color={selected ? colors.accent : colors.textMuted} /></View>
                <Text color="textSecondary">{c.hint}</Text>
              </Pressable>;
            })}
          </View> : <Text color="textSecondary">Turn on suggestions to see a cheaper option while preparing a payment.</Text>}
          {status ? <Text color="textSecondary" accessibilityLiveRegion="polite">{status}</Text> : null}
          <Button label="Try a payment" size="lg" fullWidth disabled={busy} onPress={() => router.push({ pathname: "/pay-new", params: { type: "pay_person" } })} />
        </Card>
      )}

      <View style={{ gap: space[3] }}>
        <Text variant="heading">How Save On works</Text>
        {[
          ["edit-3", "1. Enter your payment", "Choose who to pay and how much."],
          ["git-branch", "2. Compare your options", "See the total fees and any saving before choosing a split."],
          ["check-circle", "3. Send each part", "Approve each transfer on your phone, then confirm it before continuing."],
        ].map(([icon, title, body]) => <View key={title} style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
          <View style={{ padding: space[3], backgroundColor: colors.accentBg, borderRadius: 14 }}><Feather name={icon as "edit-3"} size={22} color={colors.accent} /></View>
          <View style={{ flex: 1, gap: space[1] }}><Text variant="heading">{title}</Text><Text color="textSecondary">{body}</Text></View>
        </View>)}
      </View>

      <Card style={{ backgroundColor: colors.moneyPositiveBg, gap: space[3] }}>
        <Text variant="heading" color="moneyPositive">See the difference</Text>
        <Text color="textSecondary">Some amounts are cheaper as two transfers. Tap to explore an example.</Text>
        <Button label={example ? "Hide example" : "Show example"} variant="secondary" onPress={() => setExample((v) => !v)} />
        {example ? <View style={{ gap: space[3] }}>
          <Text variant="heading">Example · 180,000 RWF</Text>
          <View style={{ gap: space[2], backgroundColor: colors.surface, borderRadius: 12, padding: space[4] }}>
            <Text color="textMuted">One transfer · 1,500 RWF fee</Text>
            <Text variant="heading">150,000 + 30,000 RWF</Text>
            <Text color="moneyPositive">Two transfers · 500 RWF total fees</Text>
            <Text variant="title" color="moneyPositive">Keep 1,000 RWF</Text>
          </View>
          <Text variant="caption" color="textMuted">Illustration using MTN fees. Your payment’s offer uses the latest available fees.</Text>
          <Button label="Try this amount" onPress={() => router.push({ pathname: "/pay-new", params: { type: "pay_person", amount: "180000" } })} />
        </View> : null}
      </Card>

      <SaveOnSavingsCard />
      <Card style={{ gap: space[3] }}>
        <Text variant="heading">When it helps</Text>
        <Text color="textSecondary">MTN to MTN: we suggest parts only when they lower your fees by the amount you chose.</Text>
        <View style={{ height: 1, backgroundColor: colors.borderSubtle }} />
        <Text color="textSecondary">eKash: larger payments may need several transfers. You’ll see the parts before you continue.</Text>
        <Text variant="caption" color="textMuted">You approve every transfer in your provider’s menu. Fees are estimates until your provider confirms them.</Text>
      </Card>
    </Screen>
  );
}

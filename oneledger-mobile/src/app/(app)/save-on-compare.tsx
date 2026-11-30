import { Redirect } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { Button, Card, Chip, Screen, ScreenHeader, Text } from "@/components/ds";
import { SaveOnSheet } from "@/features/save-on/SaveOnSheet";
import type { SaveOnOffer } from "@/features/save-on/types";
import { space } from "@/theme/tokens";

// Development preview only: the two Save On pop-up designs, on sample figures, so one can
// be chosen on a real phone. It reads nothing, creates nothing and dials nothing.

type Design = "bars" | "numbers";
const DESIGNS: { id: Design; name: string }[] = [
  { id: "bars", name: "A: Bars" },
  { id: "numbers", name: "B: Numbers" },
];

const sample = (total: string, parts: [string, string][], single: string, planned: string, saving: string): SaveOnOffer => ({
  kind: "fee_saving",
  networkSlug: null,
  totalMinor: total,
  parts: parts.map(([amountMinor, feeMinor], i) => ({ index: i + 1, amountMinor, feeMinor })),
  singleFeeMinor: single,
  plannedFeeMinor: planned,
  savingsMinor: saving,
  feeBasis: "verified_tariff",
  capacityMinor: null,
  source: { label: "Sample figures from MTN's published fee bands", url: null, asOf: "2026-11-24" },
});

// The two amounts worth judging: a small saving and a large one.
const SAMPLES = [
  { label: "Small saving: 20,000 RWF", offer: sample("20000", [["10000", "100"], ["10000", "100"]], "250", "200", "50") },
  { label: "Large saving: 180,000 RWF", offer: sample("180000", [["150000", "250"], ["30000", "250"]], "1500", "500", "1000") },
];

export default function SaveOnCompare() {
  const [amount, setAmount] = useState(0);
  const [design, setDesign] = useState<Design>("bars");
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (!__DEV__) return <Redirect href="/settings" />;

  const show = (next: Design) => {
    setDesign(next);
    setNote(null);
    setOpen(true);
  };
  const nothingSent = () => setNote("Preview only: nothing was sent.");

  return (
    <Screen>
      <ScreenHeader title="Compare Save On" subtitle="Sample figures. Nothing is sent or saved." />
      <Card style={{ gap: space[3], paddingVertical: space[4] }}>
        <Text variant="heading">1. Choose an amount</Text>
        <View style={{ gap: space[2], alignItems: "flex-start" }}>
          {SAMPLES.map((s, i) => <Chip key={s.label} label={s.label} selected={amount === i} onPress={() => setAmount(i)} />)}
        </View>
        <Text variant="heading">2. Open a design</Text>
        {DESIGNS.map((d) => <Button key={d.id} label={`Open ${d.name}`} variant={d.id === "bars" ? "secondary" : "primary"} fullWidth onPress={() => show(d.id)} />)}
        <Text variant="caption" color="textMuted">Inside the pop-up you can switch between A and B without closing it.</Text>
      </Card>

      <SaveOnSheet
        variant={design}
        offer={SAMPLES[amount].offer}
        visible={open}
        busy={false}
        problem={note}
        onAccept={nothingSent}
        onSendOne={nothingSent}
        onClose={() => setOpen(false)}
        onLearnMore={() => setOpen(false)}
        header={
          <View style={{ gap: space[1] }}>
            <View style={{ flexDirection: "row", gap: space[2] }}>
              {DESIGNS.map((d) => <Chip key={d.id} label={d.name} selected={design === d.id} onPress={() => { setDesign(d.id); setNote(null); }} />)}
            </View>
            <Text variant="caption" color="textMuted">Preview with sample figures</Text>
          </View>
        }
      />
    </Screen>
  );
}

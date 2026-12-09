import { useEffect, useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

import { Button, Card, Screen, ScreenHeader, Text } from "@/components/ds";
import { AnimatedAmount } from "@/components/motion/AnimatedAmount";
import { DynamicSheet } from "@/components/motion/DynamicSheet";
import { ElasticCardStack } from "@/components/motion/ElasticCardStack";
import { HapticDial } from "@/components/motion/HapticDial";
import { HoldToConfirmButton } from "@/components/motion/HoldToConfirmButton";
import { ParticleBurst } from "@/components/motion/ParticleBurst";
import { ScratchReveal } from "@/components/motion/ScratchReveal";
import { ZoomSource, zoomSupported } from "@/components/motion/SharedElementZoom";
import { TiltShineCard } from "@/components/motion/TiltShineCard";
import { TabIndicator } from "@/components/shell/TabIndicator";
import { haptic, type HapticKind } from "@/motion/haptics";
import { setMotionPreference, useMotionPreferences, useMotionReduced } from "@/motion/preferences";
import { duration, spring } from "@/motion/tokens";
import { formatMoney } from "@/lib/money";
import { useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

// Development only (see app/(app)/motion-lab.tsx). Every value here is made up.

const HAPTICS: HapticKind[] = ["selection", "light", "medium", "strong", "success", "warning", "error", "confirm", "boundary"];
const row = { flexDirection: "row", flexWrap: "wrap", gap: space[2] } as const;

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <Card style={{ gap: space[3] }}><Text variant="heading" accessibilityRole="header">{title}</Text>{hint ? <Text variant="caption" color="textMuted">{`Try: ${hint}`}</Text> : null}{children}</Card>;
}

export function MotionLab() {
  const { colors, scheme, setPreference } = useTheme();
  const reduced = useMotionReduced();
  const prefs = useMotionPreferences();
  const [tab, setTab] = useState(0);
  const [minor, setMinor] = useState(BigInt(1250000));
  const [sheet, setSheet] = useState<"closed" | "short" | "long" | "locked">("closed");
  const [dial, setDial] = useState(40);
  const [burst, setBurst] = useState(0);
  const [confirmed, setConfirmed] = useState(0);
  const [round, setRound] = useState(0);
  const tile = { padding: space[6], borderRadius: radii.card, backgroundColor: colors.accentSolid, gap: space[1] };
  const amount = formatMoney(minor, "RWF");

  return (
    <Screen>
      <ScreenHeader title="Motion Lab" subtitle="Development only. Sample data." />
      <Section title="Environment">
        <Text variant="label">{`Platform ${Platform.OS} ${Platform.Version ?? ""} · reduced motion ${reduced ? "on" : "off"} · native zoom ${zoomSupported() ? "yes" : "no"}`}</Text>
        <View style={row}>
          <Button size="sm" variant="secondary" label={prefs.reduceMotion ? "Allow motion" : "Simulate reduced motion"} onPress={() => setMotionPreference("reduceMotion", !prefs.reduceMotion)} />
          <Button size="sm" variant="secondary" label={scheme === "dark" ? "Light theme" : "Dark theme"} onPress={() => setPreference(scheme === "dark" ? "light" : "dark")} />
        </View>
        <Text variant="caption" color="textMuted">{Object.entries(duration).map(([k, v]) => `${k} ${v}ms`).join(" · ")}</Text>
      </Section>

      <Section title="Springs" hint="nothing to do; each dot shows how that spring settles.">
        {Object.entries(spring).map(([name, config]) => <SpringPreview key={name} name={name} config={config} />)}
      </Section>

      <Section title="1. Liquid tab indicator" hint="tap the tabs in the sample bar; the pill stretches to the new tab.">
        <View style={{ height: 46, width: 320, alignSelf: "center" }}><TabIndicator selected={tab} home={tab} dockWidth={320} tightWidth={320} /></View>
        <View style={row}>{[0, 1, 2, 3].map((i) => <Button key={i} size="sm" variant="secondary" label={`Tab ${i + 1}`} onPress={() => setTab(i)} />)}</View>
      </Section>

      <Section title="2. Hold to confirm" hint="press and hold the button until the fill completes. Let go early to see the other way to confirm.">
        <HoldToConfirmButton label="Remove sample" confirmation={{ title: "Remove sample?", message: "Nothing real is removed.", confirmLabel: "Remove", cancelLabel: "Keep" }} onConfirm={() => setConfirmed((n) => n + 1)} />
        <Text variant="label">{`Confirmed ${confirmed} times`}</Text>
        <HoldToConfirmButton label="Disabled example" disabled confirmation={{ title: "", message: "", confirmLabel: "", cancelLabel: "" }} onConfirm={() => {}} />
        <HoldToConfirmButton label="Loading example" loading confirmation={{ title: "", message: "", confirmLabel: "", cancelLabel: "" }} onConfirm={() => {}} />
      </Section>

      <Section title="3. Scratch to reveal" hint="drag a finger across the cover. Or tap Reveal without scratching.">
        <ScratchReveal key={round}><Text variant="title">Seven days of tracking</Text></ScratchReveal>
        <Button size="sm" variant="ghost" label="Reset cover" onPress={() => setRound((n) => n + 1)} />
      </Section>

      <Section title="4. Tilt and shine" hint="touch the card and move your finger; it tilts a few degrees with a shine.">
        <TiltShineCard style={tile}><Text variant="heading" color="onSolid">Sample membership</Text><Text variant="label" color="onSolid">Touch and move</Text></TiltShineCard>
      </Section>

      <Section title="5. Elastic card stack" hint="tap the stack to open it, tap a card to choose it.">
        <ElasticCardStack noun="samples" items={["Everyday", "Savings", "A wallet with a very long name that has to wrap onto a second line"].map((name) => ({
          id: name, label: name, content: <View style={tile}><Text variant="heading" color="onSolid">{name}</Text></View>,
        }))} />
      </Section>

      <Section title="6. Number ticker" hint="tap Add or Subtract; only the digits that change roll.">
        <AnimatedAmount value={amount} variant="display"><Text variant="display" tabular>{amount}</Text></AnimatedAmount>
        <View style={row}>
          <Button size="sm" variant="secondary" label="Add" onPress={() => setMinor((v) => v + BigInt(38700))} />
          <Button size="sm" variant="secondary" label="Subtract" onPress={() => setMinor((v) => v - BigInt(990000))} />
          <Button size="sm" variant="ghost" label="Zero" onPress={() => setMinor(BigInt(0))} />
        </View>
        <Text variant="caption" color="textMuted">{[formatMoney(BigInt(-5), "EUR"), formatMoney(BigInt("900719925474099312"), "USD")].join(" · ")}</Text>
      </Section>

      <Section title="7. Dynamic sheet" hint="open a sheet, then drag its handle up, down, or away. Tap the dimmed area to close.">
        <View style={row}>
          {(["short", "long", "locked"] as const).map((kind) => <Button key={kind} size="sm" variant="secondary" label={`${kind} sheet`} onPress={() => setSheet(kind)} />)}
        </View>
        <DynamicSheet visible={sheet !== "closed"} expandable={sheet === "long"} locked={sheet === "locked"} onClose={() => setSheet("closed")}>
          <Text variant="heading">Sample sheet</Text>
          {sheet === "long" ? Array.from({ length: 40 }, (_, i) => <Text key={i}>{`Row ${i + 1}`}</Text>) : <Text>{sheet === "locked" ? "Pretending to save. Only the button below closes this." : "Sized by its content."}</Text>}
          <Button label="Close sample" variant="ghost" onPress={() => setSheet("closed")} />
        </DynamicSheet>
      </Section>

      <Section title="8. Haptic dial" hint="drag the slider or ring, or use − and +. Each step taps (real phone only). Tap a name below to feel that haptic.">
        <HapticDial label="Sample share" value={dial} step={5} format={(v) => `${v}%`} onChange={setDial} />
        <View style={{ alignItems: "center" }}><HapticDial label="Rotary sample" shape="rotary" value={dial} step={5} format={(v) => `${v}%`} onChange={setDial} /></View>
        <View style={row}>{HAPTICS.map((kind) => <Button key={kind} size="sm" variant="ghost" label={kind} onPress={() => haptic(kind)} />)}</View>
      </Section>

      <Section title="9. Particle burst" hint="tap Celebrate.">
        <View style={{ height: 160, alignItems: "center", justifyContent: "center" }}>
          <ParticleBurst burst={burst} />
          <Button label="Celebrate" onPress={() => setBurst((n) => n + 1)} />
        </View>
      </Section>

      <Section title="10. Shared element zoom" hint="tap the card; it zooms into a second screen on iOS 18+, and opens normally elsewhere.">
        <ZoomSource href="/motion-lab-zoom" label="Open zoom sample">
          <View style={tile}><Text variant="heading" color="onSolid">Open me</Text></View>
        </ZoomSource>
      </Section>
    </Screen>
  );
}

function SpringPreview({ name, config }: { name: string; config: { mass: number; stiffness: number; damping: number } }) {
  const { colors } = useTheme();
  const reduced = useMotionReduced();
  const x = useSharedValue(0);
  const [far, setFar] = useState(false);
  useEffect(() => { x.set(reduced ? (far ? 160 : 0) : withSpring(far ? 160 : 0, config)); }, [far, reduced, config, x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return (
    <View style={{ gap: space[1] }}>
      <Button size="sm" variant="ghost" label={name} onPress={() => setFar((v) => !v)} />
      <Animated.View style={[{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.accent }, style]} />
    </View>
  );
}

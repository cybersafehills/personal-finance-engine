// The example: one mobile money message and the record it becomes. Invented, and labelled
// as an example; nothing is read from the phone and nothing is saved.
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { Text } from "@/components/ds";
import { useMotionReduced } from "@/motion/preferences";
import { journey as c } from "@/theme/journey-art";
import { fonts } from "@/theme/typography";

import { useMessages } from "@/i18n";

import { useJourneyInk } from "./look";

export function DemoRecord() {
  const { ink } = useJourneyInk();
  const sky = { color: ink };
  const m = useMessages().demo;
  const [read, setRead] = useState(false);
  const still = useMotionReduced();
  return (
    <View style={styles.demo}>
      <Pressable accessibilityRole="button" accessibilityLabel={m.readLabel} accessibilityHint={m.readHint} onPress={() => setRead(true)} style={styles.message}>
        <Text style={styles.from}>{m.from}</Text>
        <Text style={styles.body}>{m.body}</Text>
      </Pressable>
      <View style={styles.record} accessibilityLiveRegion="polite">
        {read ? (
          <Animated.View entering={still ? undefined : FadeInDown.duration(450)}>
            <View style={styles.line}>
              <View style={styles.shop}>
                <Text style={[sky, styles.name]}>Simba Supermarket</Text>
                <Text style={[sky, styles.small]}>{m.category}</Text>
              </View>
              <Text style={[sky, styles.amount]}>{m.amount}</Text>
            </View>
            <View style={styles.meter}><View style={styles.used} /></View>
            <Text style={[sky, styles.small]}>{m.budget}</Text>
          </Animated.View>
        ) : <Text style={[sky, styles.small]}>{m.waiting}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  demo: { marginTop: 18, gap: 20 },
  message: { width: "92%", backgroundColor: c.paper, borderRadius: 20, borderBottomLeftRadius: 5, paddingHorizontal: 16, paddingVertical: 13, gap: 3 },
  from: { color: c.paperInk, fontFamily: fonts.bold, fontSize: 12 },
  body: { color: c.paperInk, fontSize: 14, lineHeight: 20 },
  record: { minHeight: 100 },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", gap: 12 },
  shop: { flexShrink: 1 },
  name: { fontFamily: fonts.bold, fontSize: 17 },
  small: { fontSize: 13 },
  amount: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 32, fontVariant: ["tabular-nums"] },
  meter: { height: 9, borderRadius: 9, marginTop: 14, marginBottom: 7, overflow: "hidden", backgroundColor: "rgba(128,128,100,0.35)" },
  used: { width: "62%", height: 9, backgroundColor: c.amber },
});

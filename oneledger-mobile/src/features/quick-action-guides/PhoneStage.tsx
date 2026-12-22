import { StyleSheet, View } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";

import type { QuickActionWords } from "@/i18n/areas/quickActions";
import { curve, duration } from "@/motion/tokens";
import { PHONE_ART as c } from "@/theme/tokens";

import { SCREEN, type Scene, type Touch } from "./scenes";

const EASE = cubicBezier(...curve.enter);
const BEZEL = 7;
const FINGER = 30;
/** Drawn a little smaller than its grid, so a step and its controls fit on one screen. */
const SCALE = 0.88;
const BODY = { width: SCREEN.width + BEZEL * 2, height: SCREEN.height + BEZEL * 2 };

/** How long a finger takes to arrive and act, once per step. */
const TOUCH_MS = 1700;

// The finger arrives, then taps, holds or drags. It stays where it acted so the spot is clear.
const MOVES = {
  tap: {
    "0%": { opacity: 0, transform: [{ scale: 1.6 }] },
    "45%": { opacity: 1, transform: [{ scale: 1 }] },
    "62%": { opacity: 1, transform: [{ scale: 0.72 }] },
    "100%": { opacity: 1, transform: [{ scale: 1 }] },
  },
  hold: {
    "0%": { opacity: 0, transform: [{ scale: 1.6 }] },
    "30%": { opacity: 1, transform: [{ scale: 1 }] },
    "45%": { opacity: 1, transform: [{ scale: 0.72 }] },
    "100%": { opacity: 1, transform: [{ scale: 0.72 }] },
  },
  down: {
    "0%": { opacity: 0, transform: [{ translateY: 0 }] },
    "25%": { opacity: 1, transform: [{ translateY: 0 }] },
    "80%": { opacity: 1, transform: [{ translateY: 150 }] },
    "100%": { opacity: 0, transform: [{ translateY: 150 }] },
  },
};
const HALO = { "0%": { opacity: 0, transform: [{ scale: 0.7 }] }, "45%": { opacity: 0.8, transform: [{ scale: 0.8 }] }, "100%": { opacity: 0.35, transform: [{ scale: 1.7 }] } };
const APPEAR = { from: { opacity: 0, transform: [{ scale: 0.97 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } };

function Finger({ touch, still }: { touch: Touch; still: boolean }) {
  const run = { animationDuration: TOUCH_MS, animationTimingFunction: EASE, animationFillMode: "both" as const };
  return (
    <View style={[styles.touch, { left: touch.x - FINGER / 2, top: touch.y - FINGER / 2 }]}>
      {touch.kind === "hold" ? <Animated.View style={[styles.halo, still ? null : { animationName: HALO, ...run }]} /> : null}
      <Animated.View style={[styles.finger, still ? null : { animationName: MOVES[touch.kind], ...run }]} />
    </View>
  );
}

/** A drawn iPhone showing one step. A picture only: the step's words carry the meaning. */
export function PhoneStage({ scene, words, still, playKey }: { scene: Scene; words: QuickActionWords; /** Reduce Motion: no fades, and the finger is simply there. */ still: boolean; /** Changes when a step should act itself out again. */ playKey: string }) {
  return (
    <View testID="phone-stage" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.space}>
      <View style={styles.body}>
      <View style={[styles.sideButton, scene.sideButton && styles.sideButtonPressed]} />
      <View style={styles.power} />
      <View style={styles.screen}>
        <Animated.View key={playKey} style={[styles.layer, still ? null : { animationName: APPEAR, animationDuration: duration.moderate, animationTimingFunction: EASE }]}>
          {scene.draw(words)}
          {scene.touch ? <Finger touch={scene.touch} still={still} /> : null}
        </Animated.View>
        <View style={styles.island} />
      </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  space: { width: BODY.width * SCALE, height: BODY.height * SCALE, alignSelf: "center" },
  body: { ...BODY, transform: [{ scale: SCALE }], transformOrigin: "top left", borderRadius: 45, padding: BEZEL, backgroundColor: c.frame, boxShadow: `inset 0 0 0 1.5px ${c.frameEdge}, 0 10px 24px rgba(0, 0, 0, 0.2)` },
  screen: { width: SCREEN.width, height: SCREEN.height, borderRadius: 38, overflow: "hidden", backgroundColor: c.ink },
  layer: { ...StyleSheet.absoluteFill },
  island: { position: "absolute", top: 8, left: (SCREEN.width - 62) / 2, width: 62, height: 17, borderRadius: 9, backgroundColor: c.black },
  sideButton: { position: "absolute", left: -3, top: 90, width: 4, height: 24, borderRadius: 2, backgroundColor: c.frameEdge },
  sideButtonPressed: { backgroundColor: c.lime, boxShadow: `0 0 0 6px ${c.limeGlow}` },
  power: { position: "absolute", right: -3, top: 134, width: 4, height: 58, borderRadius: 2, backgroundColor: c.frameEdge },
  touch: { position: "absolute", width: FINGER, height: FINGER },
  finger: { width: FINGER, height: FINGER, borderRadius: FINGER / 2, backgroundColor: c.finger, borderWidth: 2, borderColor: c.paper, boxShadow: "0 2px 9px rgba(0, 0, 0, 0.45)" },
  halo: { position: "absolute", width: FINGER, height: FINGER, borderRadius: FINGER / 2, borderWidth: 2, borderColor: c.paper },
});

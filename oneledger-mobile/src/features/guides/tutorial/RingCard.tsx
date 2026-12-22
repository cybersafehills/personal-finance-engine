import { StyleSheet, View } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";

import { Button, Text } from "@/components/ds";
import { HEADER_CONTROL } from "@/components/shell/HeaderButton";
import { DismissButton } from "@/features/banners/DismissButton";
import { useMotionReduced } from "@/motion/preferences";
import { curve, duration } from "@/motion/tokens";
import { makeStyles } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

const POINTER = 14;
/** Room for the pointer, which the scrolling page would otherwise cut off. */
const ABOVE = 11;
/** The ring's middle, from the left of the header row: its padding, the picture, a gap, half the ring. */
const RING_CENTRE = space[4] + HEADER_CONTROL + space[2] + HEADER_CONTROL / 2;
const ARRIVE = { from: { opacity: 0, transform: [{ translateY: -8 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };

/**
 * A small bubble at the top of Home whose pointer touches the ring in the header. It takes its own
 * place above the wallet card and never covers it: a title, one line and one button.
 */
export function RingCard({ title, body, action, closeLabel, onClose, gutter, top = 0 }: { title: string; body: string; action: { label: string; onPress(): void }; closeLabel: string; onClose(): void; /** The page's own side padding, which the pointer has to allow for. */ gutter: number; /** And its top padding, taken back so the pointer still reaches the ring. */ top?: number }) {
  const styles = useStyles();
  const reduced = useMotionReduced();
  return (
    <Animated.View testID="ring-card" style={[styles.card, { marginTop: ABOVE - top }, reduced ? null : { animationName: ARRIVE, animationDuration: duration.moderate, animationTimingFunction: cubicBezier(...curve.enter) }]}>
      <View pointerEvents="none" style={[styles.pointer, { left: RING_CENTRE - gutter - POINTER / 2 - 1 }]} />
      <View style={styles.row}>
        <Text variant="bodyStrong" accessibilityRole="header" style={styles.title}>{title}</Text>
        <DismissButton label={closeLabel} onPress={onClose} style={styles.close} />
      </View>
      <View style={[styles.row, styles.wrap]}>
        <Text variant="label" color="textSecondary" style={styles.body}>{body}</Text>
        <Button label={action.label} size="sm" onPress={action.onPress} />
      </View>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  card: { paddingVertical: 10, paddingHorizontal: 14, gap: 4, borderRadius: radii.card, borderCurve: "continuous", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.brandAmber },
  pointer: { position: "absolute", top: -POINTER / 2 - 1, width: POINTER, height: POINTER, transform: [{ rotate: "45deg" }], backgroundColor: colors.surface, borderTopWidth: 1, borderLeftWidth: 1, borderColor: colors.brandAmber },
  row: { flexDirection: "row", alignItems: "center", columnGap: space[2] },
  wrap: { flexWrap: "wrap", rowGap: space[2] },
  title: { flex: 1 },
  /** With large text the button goes under the words. */
  body: { flexGrow: 1, flexShrink: 1, flexBasis: 170 },
  close: { marginVertical: -10, marginRight: -12 },
}));

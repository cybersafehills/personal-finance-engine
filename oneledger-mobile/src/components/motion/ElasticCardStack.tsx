import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { LinearTransition, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

import { Button } from "@/components/ds/Button";
import { PressableScale } from "@/components/ds/PressableScale";
import { haptic } from "@/motion/haptics";
import { useMotionReduced } from "@/motion/preferences";
import { spring } from "@/motion/tokens";
import { makeStyles } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";

const PEEK = 12;
const BEHIND = 2;

export type StackItem = { id: string; label: string; content: ReactNode };

/**
 * Related cards, collapsed to the chosen one with the others peeking behind.
 * Expanded it is an ordinary list in the data's own order: choosing a card
 * never reorders anything. Everything works with taps; there is no hidden swipe.
 */
export function ElasticCardStack({ items, selectedId, onSelect, noun: nounProp }: {
  items: readonly StackItem[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  noun?: string;
}) {
  const reduced = useMotionReduced();
  const t = useMessages().insights.ds;
  const noun = nounProp ?? t.cards;
  const [expanded, setExpanded] = useState(false);
  const [ownId, setOwnId] = useState<string | null>(null);
  const chosen = items.find((i) => i.id === (selectedId ?? ownId)) ?? items[0];
  const behind = Math.min(BEHIND, items.length - 1);

  if (!chosen) return null;
  const pick = (id: string) => {
    haptic("selection");
    setOwnId(id);
    onSelect?.(id);
    setExpanded(false);
  };
  const layout = reduced ? undefined : LinearTransition.springify().mass(spring.card.mass).stiffness(spring.card.stiffness).damping(spring.card.damping);

  return (
    <View style={styles.stack}>
      {items.length === 1 ? <View>{chosen.content}</View> : expanded ? (
        items.map((item) => (
          <Animated.View key={item.id} layout={layout}>
            <PressableScale accessibilityRole="radio" accessibilityLabel={item.label} accessibilityState={{ checked: item.id === chosen.id }} onPress={() => pick(item.id)}>
              {item.content}
            </PressableScale>
          </Animated.View>
        ))
      ) : (
        <View style={{ paddingBottom: behind * PEEK }}>
          {Array.from({ length: behind }, (_, i) => behind - i).map((depth) => (
            <Layer key={depth} depth={depth} behind={behind} reduced={reduced} />
          ))}
          <PressableScale accessibilityRole="button" accessibilityLabel={chosen.label} accessibilityHint={t.showsAll(items.length, noun)} onPress={() => setExpanded(true)}>
            {chosen.content}
          </PressableScale>
        </View>
      )}
      {items.length > 1 ? (
        <Button label={expanded ? t.collapse(noun) : t.showAll(items.length, noun)} variant="ghost" size="sm" accessibilityState={{ expanded }} onPress={() => setExpanded((v) => !v)} />
      ) : null}
    </View>
  );
}

/** A plain shadow of a card: it carries no content, so nothing hidden can be read or tapped. */
function Layer({ depth, behind, reduced }: { depth: number; behind: number; reduced: boolean }) {
  const offset = useSharedValue(reduced ? depth * PEEK : 0);
  useEffect(() => { offset.set(reduced ? depth * PEEK : withSpring(depth * PEEK, spring.card)); }, [depth, offset, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }, { scaleX: 1 - depth * 0.05 }] }));
  return <Animated.View testID="stack-layer" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.layer, { bottom: behind * PEEK, opacity: 1 - depth * 0.3 }, style]}><LayerFace /></Animated.View>;
}

function LayerFace() {
  const face = useLayerStyles();
  return <View style={face.face} />;
}

const useLayerStyles = makeStyles((c) => StyleSheet.create({
  face: { flex: 1, borderRadius: radii.card, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.surface },
}));

const styles = StyleSheet.create({
  stack: { gap: space[2], alignSelf: "stretch" },
  layer: { position: "absolute", left: 0, right: 0, top: 0 },
});

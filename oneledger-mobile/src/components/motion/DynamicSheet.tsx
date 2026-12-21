import { useContext, useEffect, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useMotionReduced } from "@/motion/preferences";
import { gesture, spring } from "@/motion/tokens";
import { useDrag } from "@/motion/useDrag";
import { makeStyles } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";

/** What letting go of the drag handle means. */
export function sheetRelease(dy: number, vy: number, expandable: boolean, expanded: boolean): "dismiss" | "expand" | "collapse" | "stay" {
  const down = dy > gesture.sheetDismissDistance || vy > gesture.sheetDismissVelocity;
  const up = dy < -gesture.sheetDismissDistance / 2 || vy < -gesture.sheetDismissVelocity;
  if (down) return expanded ? "collapse" : "dismiss";
  if (up && expandable && !expanded) return "expand";
  return "stay";
}

/**
 * A bottom sheet sized by its content. Drag the handle down, tap the backdrop
 * or press Back to close; `locked` refuses all three while something is in
 * flight. Only the handle drags, so scrolling inside is never fought over.
 */
export function DynamicSheet({ visible, onClose, locked = false, expandable = false, maxHeightRatio = 0.85, maxWidth = 520, contentStyle, children }: {
  visible: boolean;
  onClose: () => void;
  locked?: boolean;
  expandable?: boolean;
  maxHeightRatio?: number;
  maxWidth?: number;
  contentStyle?: React.ComponentProps<typeof ScrollView>["contentContainerStyle"];
  children: ReactNode;
}) {
  const styles = useStyles();
  const t = useMessages().insights.ds;
  const reduced = useMotionReduced();
  const insets = useContext(SafeAreaInsetsContext);
  const { height } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  const drag = useSharedValue(0);

  // Every opening starts at its content size.
  const [wasVisible, setWasVisible] = useState(visible);
  if (wasVisible !== visible) {
    setWasVisible(visible);
    if (visible) setExpanded(false);
  }
  useEffect(() => { if (visible) drag.set(0); }, [visible, drag]);

  const close = () => { if (!locked) onClose(); };
  const settle = () => drag.set(reduced ? 0 : withSpring(0, spring.sheet));
  const handle = useDrag({
    claim: (dx, dy) => Math.abs(dy) > gesture.dragSlop && Math.abs(dy) > Math.abs(dx),
    // A locked sheet gives a little and no more.
    onMove: ({ dy }) => { if (!reduced) drag.set(dy > 0 ? (locked ? Math.min(dy, 12) : dy) : 0); },
    onEnd: ({ dy, vy }) => {
      const result = sheetRelease(dy, vy, expandable, expanded);
      if (result === "expand") setExpanded(true);
      else if (result === "collapse") setExpanded(false);
      if (result === "dismiss" && !locked) onClose();
      else settle();
    },
    onCancel: settle,
  });

  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: drag.get() }] }));

  return (
    <Modal visible={visible} transparent animationType={reduced ? "none" : "slide"} onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.scrim}>
        {/* Sighted shortcut only; screen readers use the sheet's own close button or Back. */}
        <Pressable testID="sheet-backdrop" accessible={false} importantForAccessibility="no" onPress={close} style={StyleSheet.absoluteFill} />
        <Animated.View
          accessibilityViewIsModal
          onAccessibilityEscape={close}
          style={[styles.sheet, { maxWidth, maxHeight: height * (expanded ? 0.94 : maxHeightRatio) }, expanded && { height: height * 0.94 }, moved]}
        >
          <View {...handle} style={styles.handleArea} testID="sheet-handle">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={expandable ? (expanded ? t.sheetSmaller : t.sheetLarger) : t.closeSheet}
              disabled={!expandable && locked}
              onPress={() => (expandable ? setExpanded((v) => !v) : close())}
              style={styles.handleTarget}
            >
              <View style={styles.handle} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: space[6] + (insets?.bottom ?? 0) }, contentStyle]}>
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { width: "100%", alignSelf: "center", backgroundColor: c.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  handleArea: { alignItems: "center" },
  handleTarget: { minWidth: 88, minHeight: 28, alignItems: "center", justifyContent: "center" },
  handle: { width: 40, height: 5, borderRadius: radii.pill, backgroundColor: c.borderStrong },
  content: { paddingHorizontal: space[5], paddingTop: space[1], gap: space[3] },
}));

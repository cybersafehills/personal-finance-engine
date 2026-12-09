import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Alert, Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { Text } from "@/components/ds/Text";
import { haptic } from "@/motion/haptics";
import { useMotionReduced } from "@/motion/preferences";
import { duration, gesture } from "@/motion/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { BUTTON_HEIGHT, radii, space } from "@/theme/tokens";

export type HoldConfirmation = {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
};

/**
 * A destructive action that must be held. It states intention only: the server
 * still authorises whatever `onConfirm` asks for.
 *
 * Anyone who cannot hold (screen reader, switch access, tremor) gets the same
 * decision as an ordinary dialog: screen readers open it by activating the
 * button; everyone else after a short tap reveals "Confirm without holding".
 */
export function HoldToConfirmButton({
  label, onConfirm, confirmation, disabled = false, loading = false, holdMs = gesture.holdToConfirm,
}: {
  label: string;
  onConfirm: () => void | Promise<void>;
  confirmation: HoldConfirmation;
  disabled?: boolean;
  loading?: boolean;
  holdMs?: number;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const reduced = useMotionReduced();
  const progress = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef(false);
  const screenReader = useRef(false);
  const [holding, setHolding] = useState(false);
  const [offerDialog, setOfferDialog] = useState(false);
  const inactive = disabled || loading;

  useEffect(() => {
    // react-native-web always answers "yes" here, and has no Alert to show.
    if (Platform.OS === "web") return;
    let active = true;
    void Promise.resolve(AccessibilityInfo.isScreenReaderEnabled()).then((on) => { if (active) screenReader.current = !!on; }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("screenReaderChanged", (on) => { screenReader.current = on; });
    return () => { active = false; subscription?.remove(); };
  }, []);

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    cancelAnimation(progress);
    progress.set(withTiming(0, { duration: reduced ? duration.instant : duration.fast }));
    setHolding(false);
  }, [progress, reduced]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // Disabled or busy part-way through a hold: abandon it.
  useEffect(() => { if (inactive && timer.current) stop(); }, [inactive, stop]);

  const confirm = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try { await onConfirm(); }
    finally { running.current = false; }
  }, [onConfirm]);

  // Latest props for the timer and the dialog, which outlive the render that made them.
  const latest = useRef({ confirm, inactive });
  useEffect(() => { latest.current = { confirm, inactive }; });

  const start = () => {
    if (inactive || running.current || timer.current || screenReader.current) return;
    setHolding(true);
    setOfferDialog(false);
    haptic("light");
    // Linear on purpose: the fill is the share of the hold that has passed.
    progress.set(withTiming(1, { duration: holdMs, easing: Easing.linear }));
    timer.current = setTimeout(() => {
      timer.current = null;
      stop();
      if (latest.current.inactive) return;
      haptic("confirm");
      void latest.current.confirm();
    }, holdMs);
  };

  const release = () => {
    if (!timer.current) return;
    stop();
    setOfferDialog(true);
  };

  const askedAt = useRef(0);
  const ask = () => {
    // One activation can arrive as both a press and an accessibility tap.
    if (inactive || Date.now() - askedAt.current < 500) return;
    askedAt.current = Date.now();
    Alert.alert(confirmation.title, confirmation.message, [
      { text: confirmation.cancelLabel, style: "cancel" },
      { text: confirmation.confirmLabel, style: "destructive", onPress: () => { if (!latest.current.inactive) void latest.current.confirm(); } },
    ]);
  };

  const fill = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));

  return (
    <View style={styles.wrapper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Asks you to confirm"
        accessibilityState={{ disabled: inactive, busy: loading }}
        disabled={inactive}
        onPressIn={start}
        onPressOut={release}
        onPress={() => { if (screenReader.current) ask(); }}
        onAccessibilityTap={ask}
        style={[styles.button, inactive && styles.inactive]}
      >
        <Animated.View testID="hold-progress" pointerEvents="none" style={[styles.fill, fill]} />
        {loading ? <ActivityIndicator size="small" color={colors.danger} /> : (
          <Text variant="bodyStrong" color="danger" style={styles.label}>{holding ? "Keep holding…" : `Hold to ${label.charAt(0).toLowerCase()}${label.slice(1)}`}</Text>
        )}
      </Pressable>
      {offerDialog && !inactive ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Confirm without holding" onPress={ask} style={styles.alternative}>
          <Text variant="label" color="textSecondary" accessibilityLiveRegion="polite">Released early, nothing changed. Confirm without holding</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  wrapper: { alignSelf: "stretch", gap: space[1] },
  button: {
    minHeight: BUTTON_HEIGHT.md, borderRadius: radii.pill, borderWidth: 1, borderColor: c.danger,
    backgroundColor: c.surface, overflow: "hidden", alignItems: "center", justifyContent: "center",
    paddingHorizontal: space[5], paddingVertical: space[2],
  },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: c.needsMapBg },
  label: { textAlign: "center" },
  alternative: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: space[3] },
  inactive: { opacity: 0.5 },
}));

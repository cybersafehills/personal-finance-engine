import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";

import { useOffline } from "./offline-context";
import { makeStyles } from "@/theme/ThemeProvider";

/** Work in progress shows only once it has lasted this long. */
export const CHIP_DELAY_MS = 1500;

/**
 * A small, quiet indicator in the header. Hidden when everything is synced (the
 * normal state), so offline use feels ordinary rather than like an error. A sync that
 * finishes quickly never shows at all; one that needs the person shows at once.
 * Opens the sync details screen.
 */
export function SyncStatusChip() {
  const styles = useStyles();
  const { status } = useOffline();
  const attention = status.kind === "attention";
  const working = status.kind !== "synced" && !attention;
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(() => setLasting(true), CHIP_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setLasting(false);
    };
  }, [working]);
  if (!attention && !(working && lasting)) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${status.label}. ${status.detail} Open sync details`}
      onPress={() => router.push("/sync")}
      style={styles.hit}
    >
      <View style={[styles.chip, attention && styles.chipAttention]}>
        <View style={[styles.dot, attention ? styles.dotAttention : status.kind === "offline" ? styles.dotOffline : styles.dotActive]} />
        <Text variant="caption" color={attention ? "attention" : "textSecondary"} numberOfLines={1}>
          {status.label}
        </Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  hit: { minHeight: MIN_TOUCH_TARGET, justifyContent: "center" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: space[2],
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  chipAttention: { backgroundColor: colors.attentionBg, borderColor: colors.attention },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotActive: { backgroundColor: colors.accentSolid },
  dotOffline: { backgroundColor: colors.textMuted },
  dotAttention: { backgroundColor: colors.attention },
}));

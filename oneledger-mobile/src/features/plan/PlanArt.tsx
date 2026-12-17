import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { useFoldEnabled } from "@/components/brand/flags";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { PLANS, type PlanId } from "./catalog";
import { ART } from "./PlanCardCarousel";

/** One plan's mascot box, outside the carousel. */
export function PlanArt({ plan, size }: { plan: PlanId; size: number }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const enabled = useFoldEnabled();
  const [failed, setFailed] = useState(false);
  const art = ART[PLANS.findIndex(p => p.id === plan)];
  return <View style={[styles.tile, { width: size, height: size, borderRadius: size * 0.16 }]}>
    {enabled && !failed
      ? <Image source={art.source} resizeMode="cover" accessible={false} accessibilityIgnoresInvertColors onError={() => setFailed(true)}
          style={{ width: size * 4 / 3, height: size, marginLeft: -(size / 3) * art.focus }} />
      : <View style={styles.fallback}><Feather name="book-open" size={30} color={colors.insightInk}/></View>}
  </View>;
}
const useStyles = makeStyles(c => StyleSheet.create({
  tile: { alignSelf: "center", overflow: "hidden", backgroundColor: c.insightBg, borderCurve: "continuous" },
  fallback: { flex: 1, alignItems: "center", justifyContent: "center" },
}));
